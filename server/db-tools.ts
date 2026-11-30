import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import type { PoolClient } from 'pg'
import { database } from './database.ts'

const migrations = new URL('./migrations/', import.meta.url)

// Use the same transaction lock for both commands to prevent overlapping schema and seed writes.
async function transact(work: (client: PoolClient) => Promise<void>) {
  const client = await database.connect()
  let discard = false

  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [739520842])
    await work(client)
    await client.query('COMMIT')
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      discard = true
    }
    throw error
  } finally {
    client.release(discard)
  }
}

async function migrate() {
  const names = (await readdir(migrations)).filter(name => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort()
  if (!names.length) throw new Error('No migration files found.')
  const files = await Promise.all(names.map(async name => {
    const sql = (await readFile(new URL(name, migrations), 'utf8')).replace(/\r\n/g, '\n')
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') }
  }))
  const appliedNow: string[] = []

  await transact(async client => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `)
    const { rows: applied } = await client.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"',
    )
    for (const [index, migration] of applied.entries()) {
      const file = files[index]
      if (!file || migration.name !== file.name || migration.checksum !== file.checksum) {
        throw new Error(`Applied migration ${migration.name} was changed, removed, or reordered. Restore it and append a new migration.`)
      }
    }
    for (const file of files.slice(applied.length)) {
      try {
        await client.query(file.sql)
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [file.name, file.checksum])
        appliedNow.push(file.name)
      } catch (error) {
        throw new Error(`${file.name}: ${error instanceof Error ? error.message : 'Migration failed'}`)
      }
    }
  })

  console.log(appliedNow.length ? `Applied migrations: ${appliedNow.join(', ')}` : 'Database is up to date.')
}

async function seed() {
  const sql = await readFile(new URL('./seed-demo.sql', import.meta.url), 'utf8')
  await transact(async client => {
    if (!(await client.query("SELECT to_regclass('schema_migrations') AS ledger")).rows[0].ledger) {
      throw new Error('Run npm run db:migrate before seeding.')
    }
    await client.query(sql)
  })
  console.log('Demo seed complete. Existing records were preserved.')
}

const command = process.argv[2]
try {
  if (command === 'migrate') await migrate()
  else if (command === 'seed') await seed()
  else throw new Error('Use npm run db:migrate or npm run db:seed.')
} catch (error) {
  console.error(`Database ${command ?? 'command'} failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
  process.exitCode = 1
} finally {
  await database.end()
}
