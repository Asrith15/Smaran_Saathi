import { moduleRoute, navigationRequirements } from '../server/navigation-registry.ts'
const activityIds = ['pictures', 'story', 'objects', 'recall']

export function agentDestination(role: 'caregiver' | 'patient', event: { kind: string; target: string } | undefined, patientId?: string) {
  if (!event || typeof event.target !== 'string') return undefined
  const { kind, target } = event
  if (kind === 'photo' && role === 'caregiver' && patientId &&
    /^(?:photos:new|(?:family|photos):[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(target)) {
    return '/caregiver/family?' + new URLSearchParams({ patient: patientId, photo: target })
  }
  if (kind === 'page') {
    const route = moduleRoute(role, target)
    return route && role === 'caregiver' && patientId && target !== 'home' && target !== 'settings'
      ? route + '?' + new URLSearchParams({ patient: patientId }) : route
  }
  if (role === navigationRequirements.profileEditor.role && patientId && kind === 'profileEditor' && ['photo', 'contacts', 'details'].includes(target)) {
    return '/caregiver/profile?' + new URLSearchParams({ patient: patientId, edit: target })
  }
  if (role === navigationRequirements.scheduleEditor.role && patientId && kind === 'scheduleEditor') {
    const match = /^(routines|reminders):([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(target)
    if (match) return `/caregiver/${match[1]}?` + new URLSearchParams({ patient: patientId, edit: match[2] })
  }
  if (role === 'patient' && kind === 'activity' && activityIds.includes(target)) return `/patient/activities/${target}`
  if (kind === 'familyPerson' && role === navigationRequirements.familyPerson.role && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)) {
    return '/patient/family?person=' + target
  }
  if (role === 'patient' && kind === 'story' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)) return `/patient/stories/${target}`
}
