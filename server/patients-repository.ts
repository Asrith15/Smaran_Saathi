import { database } from './database.ts'
import { ApiError } from './api-validation.ts'

type PatientSummary = {
  id: string
  name: string
  preferred_name: string | null
  age: number | null
  preferred_language: string
  timezone: string
}

export async function listAssignedPatients(caregiverId: string): Promise<PatientSummary[]> {
  const { rows } = await database.query<PatientSummary>(`
    SELECT p.id, p.name, p.preferred_name,
      COALESCE(EXTRACT(YEAR FROM age(CURRENT_DATE, p.date_of_birth))::smallint, p.age) AS age,
      p.preferred_language, p.timezone
    FROM patients p
    JOIN caregiver_patient_assignments a ON a.patient_id = p.id
    WHERE a.caregiver_id = $1
    ORDER BY p.name, p.id
  `, [caregiverId])
  return rows
}

const profileFields = `
  id, name, COALESCE(EXTRACT(YEAR FROM age(CURRENT_DATE, date_of_birth))::smallint, age) AS age,
  COALESCE(city, '') AS city, to_char(date_of_birth, 'YYYY-MM-DD') AS "dateOfBirth", phone, email, address,
  emergency_contacts AS "emergencyContacts", image_version AS "imageVersion",
  image_version IS NOT NULL AS "hasPhoto", profile_version AS version,
  jsonb_build_object(
    'preferredName', COALESCE(preferred_name, ''), 'gender', COALESCE(gender, ''),
    'primaryLanguage', preferred_language, 'additionalLanguages', additional_languages,
    'timezone', timezone, 'notes', COALESCE(caregiver_notes, ''),
    'speakingStyle', COALESCE(speaking_style, ''), 'pace', COALESCE(speaking_pace, 'Normal'),
    'responseLength', COALESCE(response_length, 'Short'), 'addressStyle', COALESCE(address_style, ''),
    'favoriteTopics', COALESCE(favorite_topics, ''), 'avoidTopics', COALESCE(avoid_topics, ''),
    'textSize', text_size, 'voiceSpeed', voice_speed, 'simpleInterface', simple_interface,
    'reducedAnimation', reduced_animation, 'highContrast', high_contrast
  ) AS profile`

export async function listPatients(caregiverId: string) {
  const { rows } = await database.query(`
    SELECT ${profileFields}
    FROM patients WHERE EXISTS (
      SELECT 1 FROM caregiver_patient_assignments WHERE patient_id=patients.id AND caregiver_id=$1
    ) ORDER BY name,id
  `, [caregiverId])
  return rows
}

export async function getPatient(id: string, caregiverId: string) {
  return (await database.query(`
    SELECT ${profileFields} FROM patients WHERE id=$1 AND EXISTS (
      SELECT 1 FROM caregiver_patient_assignments WHERE patient_id=$1 AND caregiver_id=$2
    )
  `, [id, caregiverId])).rows[0]
}

export async function createPatient(caregiverId: string, patient: { name: string; age: number | null; city: string }) {
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const { rows: [created] } = await client.query(`
      INSERT INTO patients (name, age, city) VALUES ($1, $2, $3)
      RETURNING ${profileFields}
    `, [patient.name, patient.age, patient.city || null])
    await client.query(
      'INSERT INTO caregiver_patient_assignments (caregiver_id, patient_id) VALUES ($1, $2)',
      [caregiverId, created.id],
    )
    await client.query('COMMIT')
    return created
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function updatePatient(id: string, fields: unknown[], image?: {
  image_bytes: Buffer | null; image_type: string | null; image_version: string | null
}, expectedVersion?: number) {
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const imageFields = image ? ', image_bytes=$28, image_type=$29, image_version=$30' : ''
    const { rows } = await client.query(`
      UPDATE patients SET name=$2,
        age=CASE WHEN $8::date IS NULL THEN $3 ELSE EXTRACT(YEAR FROM age(CURRENT_DATE, $8::date))::smallint END,
        city=$4, phone=$5, email=$6, address=$7, date_of_birth=$8, emergency_contacts=$9::jsonb,
        preferred_name=$10, gender=$11, timezone=$12, preferred_language=$13, additional_languages=$14,
        caregiver_notes=$15, speaking_style=$16, speaking_pace=$17, response_length=$18,
        address_style=$19, favorite_topics=$20, avoid_topics=$21, text_size=$22, voice_speed=$23,
        simple_interface=$24, reduced_animation=$25, high_contrast=$26${imageFields},
        profile_version=profile_version+1, updated_at=now()
      WHERE id=$1 AND ($27::integer IS NULL OR profile_version=$27)
      RETURNING ${profileFields}
    `, image
      ? [id, ...fields, expectedVersion ?? null, image.image_bytes, image.image_type, image.image_version]
      : [id, ...fields, expectedVersion ?? null])
    if (!rows[0]) {
      const { rowCount } = await client.query('SELECT 1 FROM patients WHERE id=$1', [id])
      if (rowCount) throw new ApiError(409, 'This profile changed elsewhere. Reload it before saving again.')
    }
    await client.query('COMMIT')
    return rows[0]
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
