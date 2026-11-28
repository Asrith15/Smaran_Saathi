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
