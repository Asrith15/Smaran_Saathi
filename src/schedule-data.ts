import { demoPatientId, defaultPreferences, type DemoPatient } from './demo'

export const categories = ['Meals', 'Hydration', 'Activities', 'Appointments', 'Family', 'Rest', 'Medication Schedule', 'Custom'] as const
export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

type Category = typeof categories[number]
type Day = typeof days[number]
export type Recurrence = { kind: 'daily' } | { kind: 'weekly'; days: Day[] } | { kind: 'once'; date: string }

export type ScheduleEntry = {
  id: string
  title: string
  description: string
  category: Category
  time: string
  recurrence: Recurrence
  enabled: boolean
  voice: boolean
  visual: boolean
}

export type ScheduleKind = 'routines' | 'reminders'
export type PatientSchedule = Record<ScheduleKind, ScheduleEntry[]>
export const emptySchedule: PatientSchedule = { routines: [], reminders: [] }

function dailyEntry(id: string, time: string, title: string, category: Category): ScheduleEntry {
  return { id, title, time, category, description: '', recurrence: { kind: 'daily' }, enabled: true, voice: false, visual: true }
}

export const demoSchedules: Record<string, PatientSchedule> = {
  [demoPatientId]: {
    routines: [
      dailyEntry('wake', '07:00', 'Wake up & freshen up', 'Custom'),
      dailyEntry('morning-tea', '07:30', 'Morning tea', 'Meals'),
      dailyEntry('breakfast', '08:30', 'Breakfast', 'Meals'),
      dailyEntry('garden', '10:00', 'Gardening', 'Activities'),
      dailyEntry('lunch', '12:30', 'Lunch', 'Meals'),
      dailyEntry('rest', '14:00', 'Rest', 'Rest'),
      dailyEntry('family-tea', '16:00', 'Tea & family time', 'Family'),
      dailyEntry('walk', '18:00', 'Evening walk', 'Activities'),
      dailyEntry('dinner', '19:30', 'Dinner', 'Meals'),
      dailyEntry('bedtime', '21:00', 'Relax & bedtime routine', 'Rest'),
    ],
    reminders: [
      { ...dailyEntry('breakfast-reminder', '08:30', 'Breakfast', 'Meals'), description: 'Good morning, Meena Paati! It’s time for breakfast.' },
      { ...dailyEntry('water-reminder', '11:00', 'A glass of water', 'Hydration'), description: 'Shall we have a glass of water together?' },
    ],
  },
}

export function scheduleTimezone(patient?: DemoPatient) {
  return patient?.profile?.timezone || defaultPreferences.timezone
}

export function todayIn(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' }).formatToParts(now)
  const part = (type: string) => parts.find(value => value.type === type)?.value
  return { date: [part('year'), part('month'), part('day')].join('-'), weekday: part('weekday') }
}

export function occursToday(entry: ScheduleEntry, today: ReturnType<typeof todayIn>) {
  if (!entry.enabled) return false
  const recurrence = entry.recurrence
  if (recurrence.kind === 'weekly') return recurrence.days.some(day => day === today.weekday)
  if (recurrence.kind === 'once') return recurrence.date === today.date
  return true
}

export function formatTime(time: string) {
  const [hours, minutes] = time.split(':')
  const hour = Number(hours)
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`
}
