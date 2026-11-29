const caregiverPages = ['profile', 'family', 'routines', 'reminders', 'activities', 'stories', 'settings']
const patientPages = ['home', 'family', 'today', 'activities', 'stories', 'companion']
const activityIds = ['pictures', 'story', 'objects', 'recall']

export function agentDestination(role: 'caregiver' | 'patient', event: { kind: string; target: string } | undefined) {
  if (!event || typeof event.target !== 'string') return undefined
  const { kind, target } = event
  if (kind === 'page' && role === 'caregiver' && caregiverPages.includes(target)) return `/caregiver/${target}`
  if (kind === 'page' && role === 'patient' && patientPages.includes(target)) return target === 'home' ? '/patient' : `/patient/${target}`
  if (role === 'patient' && kind === 'activity' && activityIds.includes(target)) return `/patient/activities/${target}`
  if (role === 'patient' && kind === 'story' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)) return `/patient/stories/${target}`
}
