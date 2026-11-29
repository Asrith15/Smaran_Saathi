import { database } from './database.ts'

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
    SELECT p.id, p.name, p.preferred_name, p.age, p.preferred_language, p.timezone
    FROM patients p
    JOIN caregiver_patient_assignments a ON a.patient_id = p.id
    WHERE a.caregiver_id = $1
    ORDER BY p.name, p.id
  `, [caregiverId])
  return rows
}

const profileFields = `
  id, name, age, COALESCE(city, '') AS city,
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

export async function updatePatient(id: string, fields: unknown[]) {
  const { rows } = await database.query(`
    UPDATE patients SET name=$2, age=$3, city=$4, preferred_name=$5, gender=$6, timezone=$7,
      preferred_language=$8, additional_languages=$9, caregiver_notes=$10, speaking_style=$11,
      speaking_pace=$12, response_length=$13, address_style=$14, favorite_topics=$15, avoid_topics=$16,
      text_size=$17, voice_speed=$18, simple_interface=$19, reduced_animation=$20, high_contrast=$21
    WHERE id=$1 RETURNING ${profileFields}
  `, [id, ...fields])
  return rows[0]
}
