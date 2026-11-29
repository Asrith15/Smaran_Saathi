import { Router } from 'express'
import { ApiError, bool, integer, object, text, uuid } from './api-validation.ts'
import { emailAddress, hashStaffPassword, requireStaff } from './auth.ts'
import { database } from './database.ts'

export const adminApi = Router()
adminApi.use(requireStaff('admin'))

adminApi.get('/caregivers', async (_req, res) => {
  const { rows } = await database.query(`
    SELECT id, name, email, active, phone, address, image_version AS "imageVersion", profile_version AS version
    FROM users WHERE role='caregiver' ORDER BY name, id
  `)
  res.json({ data: rows })
})

adminApi.post('/caregivers', async (req, res) => {
  const body = object(req.body)
  const name = text(body, 'name', 100, true)
  const email = emailAddress(body)
  const password = await hashStaffPassword(body.password)
  const { rows: [created] } = await database.query(`
    INSERT INTO users (name,email,password_hash,role)
    VALUES ($1,$2,$3,'caregiver') RETURNING id,name,email,active,profile_version AS version
  `, [name, email, password])
  res.status(201).json({ data: created })
})

adminApi.put('/caregivers/:id', async (req, res) => {
  const id = uuid(req.params.id)
  const body = object(req.body)
  const name = text(body, 'name', 100, true)
  const email = emailAddress(body)
  const active = bool(body, 'active')
  const version = body.version == null ? null : integer(body, 'version', 1, Number.MAX_SAFE_INTEGER)
  const password = body.password == null || body.password === '' ? null : await hashStaffPassword(body.password)
  const client = await database.connect()
  let updated
  try {
    await client.query('BEGIN')
    const result = await client.query(`
      UPDATE users SET name=$2,email=$3,active=$4,password_hash=coalesce($5,password_hash),
        profile_version=profile_version+1
      WHERE id=$1 AND role='caregiver' AND ($6::integer IS NULL OR profile_version=$6)
      RETURNING id,name,email,active,phone,address,image_version AS "imageVersion",profile_version AS version
    `, [id, name, email, active, password, version])
    updated = result.rows[0]
    if (!updated) {
      const { rowCount } = await client.query("SELECT 1 FROM users WHERE id=$1 AND role='caregiver'", [id])
      if (rowCount) throw new ApiError(409, 'This caregiver profile changed elsewhere. Reload it before saving again.')
      throw new ApiError(404, 'Caregiver not found.')
    }
    if (!active || password) {
      await client.query('DELETE FROM staff_sessions WHERE user_id=$1', [id])
      await client.query('DELETE FROM caregiver_passkeys WHERE user_id=$1', [id])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
  res.json({ data: updated })
})

adminApi.get('/patients', async (_req, res) => {
  const { rows } = await database.query(`
    SELECT p.id,p.name,p.age,coalesce(p.city,'') AS city,
      coalesce((SELECT json_agg(a.caregiver_id ORDER BY a.caregiver_id)
        FROM caregiver_patient_assignments a WHERE a.patient_id=p.id),'[]') AS "caregiverIds"
    FROM patients p ORDER BY p.name,p.id
  `)
  res.json({ data: rows })
})

adminApi.put('/patients/:id/assignment', async (req, res) => {
  const id = uuid(req.params.id)
  const body = object(req.body)
  const caregiver = body.caregiverId === null ? null : uuid(body.caregiverId, 'caregiver ID')
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    if (!(await client.query('SELECT 1 FROM patients WHERE id=$1 FOR UPDATE', [id])).rowCount) {
      throw new ApiError(404, 'Patient not found.')
    }
    if (caregiver && !(await client.query(
      "SELECT 1 FROM users WHERE id=$1 AND role='caregiver' AND active FOR UPDATE", [caregiver],
    )).rowCount) throw new ApiError(409, 'Choose an active caregiver.')
    await client.query('DELETE FROM caregiver_patient_assignments WHERE patient_id=$1 AND caregiver_id IS DISTINCT FROM $2', [id, caregiver])
    if (caregiver) await client.query(`
      INSERT INTO caregiver_patient_assignments (patient_id,caregiver_id) VALUES ($1,$2) ON CONFLICT DO NOTHING
    `, [id, caregiver])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
  res.json({ data: { patientId: id, caregiverId: caregiver } })
})
