const caregiverPages = ['profile', 'family', 'routines', 'reminders', 'activities', 'stories', 'settings']
const patientPages = ['home', 'family', 'today', 'activities', 'stories', 'companion']
const activityIds = ['pictures', 'story', 'objects', 'recall']

export function agentDestination(role: 'caregiver' | 'patient', event: { kind: string; target: string } | undefined, patientId?: string) {
  if (!event || typeof event.target !== 'string') return undefined
  const { kind, target } = event
  if (kind === 'photo' && role === 'caregiver' && patientId &&
    /^(?:photos:new|(?:family|photos):[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(target)) {
    return '/caregiver/family?' + new URLSearchParams({ patient: patientId, photo: target })
  }
  if (kind === 'page' && role === 'caregiver' && caregiverPages.includes(target)) return `/caregiver/${target}`
  if (kind === 'page' && role === 'patient' && patientPages.includes(target)) return target === 'home' ? '/patient' : `/patient/${target}`
  if (role === 'patient' && kind === 'activity' && activityIds.includes(target)) return `/patient/activities/${target}`
  if (kind === 'familyPerson' && role === 'patient' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)) {
    return '/patient/family?person=' + target
  }
  if (role === 'patient' && kind === 'story' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)) return `/patient/stories/${target}`
}
