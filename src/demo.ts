export type Caregiver = { id: string; name: string; email: string; active: boolean }
export type DemoPatient = { id: string; name: string; age: number; city: string; caregiverId: string }

export const demoCaregiverId = 'ananya'

export const demoCaregivers: Caregiver[] = [
  { id: demoCaregiverId, name: 'Ananya Rao', email: 'ananya@example.com', active: true },
  { id: 'rohan', name: 'Rohan Mehta', email: 'rohan@example.com', active: true },
  { id: 'meera', name: 'Meera Iyer', email: 'meera@example.com', active: false },
]

export const demoPatients: DemoPatient[] = [
  { id: 'lakshmi', name: 'Lakshmi Rao', age: 74, city: 'Bengaluru', caregiverId: demoCaregiverId },
  { id: 'savitri', name: 'Savitri Devi', age: 81, city: 'Mysuru', caregiverId: demoCaregiverId },
  { id: 'arun', name: 'Arun Mehta', age: 76, city: 'Pune', caregiverId: 'rohan' },
  { id: 'kamala', name: 'Kamala Iyer', age: 79, city: 'Chennai', caregiverId: '' },
]
