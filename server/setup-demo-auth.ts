import { hash } from 'bcryptjs'
import { database } from './database.ts'

try {
  if (process.env.NODE_ENV === 'production' || process.env.AUTH_ALLOW_DEMO_SETUP !== 'true') {
    throw new Error('Demo account setup requires AUTH_ALLOW_DEMO_SETUP=true in a development environment.')
  }
  const caregiverPassword = process.env.AUTH_DEMO_CAREGIVER_PASSWORD
  if (!caregiverPassword || Buffer.byteLength(caregiverPassword) > 72) {
    throw new Error('The demo caregiver password must be configured and no longer than 72 UTF-8 bytes.')
  }
  const caregiver = await hash(caregiverPassword, 12)
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query(`
      UPDATE users SET password_hash=$1
      WHERE id='10000000-0000-4000-8000-000000000002' AND role='caregiver'
        AND password_hash IS NULL
    `, [caregiver])
    const { rows: [check] } = await client.query(`
      SELECT count(*)::int AS total FROM users WHERE password_hash IS NOT NULL AND
        id='10000000-0000-4000-8000-000000000002' AND role='caregiver'
    `)
    if (check.total !== 1) throw new Error('Run the database migrations and demo seed first.')
    await client.query('COMMIT')
    console.log(`Configured ${result.rowCount} demo caregiver account(s). Existing passwords were preserved.`)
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
