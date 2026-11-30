// Data-only registry shared by the server's tool schemas and the browser router.
export const navigationModules = {
  patient: {
    home: { route: '/patient', guidance: 'Patient home', purpose: 'Return to the patient dashboard', entities: [], actions: [] },
    family: { route: '/patient/family', guidance: 'My family', purpose: 'See familiar people and photographs', entities: ['family', 'photos'], actions: ['family_memory'] },
    today: { route: '/patient/today', guidance: 'My schedule', purpose: 'Read today’s routine or medication reminders', entities: ['routines', 'reminders'], actions: ['read_schedule'] },
    activities: { route: '/patient/activities', guidance: 'Activities', purpose: 'Choose a memory activity', entities: ['activities'], actions: ['launch_activity'] },
    stories: { route: '/patient/stories', guidance: 'Stories', purpose: 'Open the patient story library', entities: ['stories'], actions: ['launch_story'] },
    companion: { route: '/patient/companion', guidance: 'Voice Companion', purpose: 'Open the voice companion', entities: [], actions: ['support'] },
  },
  caregiver: {
    home: { route: '/caregiver', guidance: 'Caregiver workspace', purpose: 'Return to the caregiver dashboard', entities: [], actions: ['sign_out'] },
    profile: { route: '/caregiver/profile', guidance: 'Patient Profile', purpose: 'View or edit the assigned patient’s information or photograph', entities: ['patient'], actions: ['open_profile_editor', 'set_profile', 'update_emergency_phone'] },
    family: { route: '/caregiver/family', guidance: 'Family & Photos', purpose: 'Manage people and photographs in the family gallery', entities: ['family', 'photos'], actions: ['open_photo_editor', 'save_record', 'delete_record'] },
    routines: { route: '/caregiver/routines', guidance: 'Routines', purpose: 'Manage the patient’s daily routine', entities: ['routines'], actions: ['schedule_change'] },
    reminders: { route: '/caregiver/reminders', guidance: 'Reminders', purpose: 'Manage reminders and medication schedules', entities: ['reminders'], actions: ['schedule_change'] },
    activities: { route: '/caregiver/activities', guidance: 'Activities & Games', purpose: 'Review recorded activity and change preferences', entities: ['activities', 'patient_activity_history'], actions: ['activity_progress', 'set_activity'] },
    stories: { route: '/caregiver/stories', guidance: 'Stories', purpose: 'Manage the patient’s story library', entities: ['stories'], actions: ['save_record'] },
    settings: { route: '/caregiver/settings', guidance: 'Settings', purpose: 'Open caregiver settings', entities: [], actions: [] },
  },
} as const

export type NavigationRole = keyof typeof navigationModules

export function moduleRoute(role: NavigationRole, module: string) {
  const registry = navigationModules[role]
  return Object.hasOwn(registry, module) ? registry[module as keyof typeof registry].route : undefined
}

export const navigationRequirements = {
  profileEditor: { role: 'caregiver', parameters: ['patientId', 'section'], confirmation: 'before saving sensitive changes' },
  scheduleEditor: { role: 'caregiver', parameters: ['patientId', 'recordId', 'collection'], confirmation: 'before saving voice changes' },
  familyPerson: { role: 'patient', parameters: ['personId'], confirmation: 'none' },
  delete_record: { role: 'caregiver', parameters: ['patientId', 'recordId'], confirmation: 'before deletion' },
} as const

export function moduleHints(role: NavigationRole) {
  return Object.entries(navigationModules[role]).map(([id, module]) => `${id}: ${module.purpose}`).join('; ')
}
