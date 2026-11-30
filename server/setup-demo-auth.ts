import { hash } from 'bcryptjs'
import { database } from './database.ts'

try {
  if (process.env.NODE_ENV === 'production' || process.env.AUTH_ALLOW_DEMO_SETUP !== 'true') {
    throw new Error('Demo account setup requires AUTH_ALLOW_DEMO_SETUP=true in a development environment.')
  }
  const adminPassword = process.env.AUTH_DEMO_ADMIN_PASSWORD
  const caregiverPassword = process.env.AUTH_DEMO_CAREGIVER_PASSWORD
  if (!adminPassword || !caregiverPassword || Buffer.byteLength(adminPassword) > 72 || Buffer.byteLength(caregiverPassword) > 72) {
    throw new Error('Demo passwords must be configured and no longer than 72 UTF-8 bytes.')
  }
  const [admin, caregiver] = await Promise.all([hash(adminPassword, 12), hash(caregiverPassword, 12)])
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query(`
      UPDATE users SET password_hash = CASE role WHEN 'admin' THEN $1 ELSE $2 END
      WHERE ((id='10000000-0000-4000-8000-000000000001' AND role='admin')
        OR (id='10000000-0000-4000-8000-000000000002' AND role='caregiver'))
        AND password_hash IS NULL
    `, [admin, caregiver])
    const { rows: [check] } = await client.query(`
      SELECT count(*)::int AS total FROM users WHERE password_hash IS NOT NULL AND
        ((id='10000000-0000-4000-8000-000000000001' AND role='admin')
        OR (id='10000000-0000-4000-8000-000000000002' AND role='caregiver'))
    `)
    if (check.total !== 2) throw new Error('Run the database migrations and demo seed first.')
    await client.query('COMMIT')
    console.log(`Configured ${result.rowCount} demo account(s). Existing passwords were preserved.`)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
} catch (error) {
  console.error(`Demo setup failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
  process.exitCode = 1
} finally {
  await database.end()
}
