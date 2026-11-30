import { navigationModules, moduleHints } from './navigation-registry.ts'
import { activityCategories, languages, storyCategories, weekdays } from './api-validation.ts'
import { resourceNames, scheduleCategories } from './patient-resources.ts'
import type { AgentTool } from './agent-provider.ts'

export const caregiverPages = Object.keys(navigationModules.caregiver)
export const patientPages = Object.keys(navigationModules.patient)
export const activityIds = ['pictures', 'story', 'objects', 'recall'] as const
export const listNames = [...resourceNames, 'activities', 'profile', 'activity_preferences'] as const
export const scheduleNames = ['routines', 'reminders'] as const
export const profileFields = ['speakingStyle', 'pace', 'responseLength', 'addressStyle', 'favoriteTopics', 'avoidTopics',
  'textSize', 'voiceSpeed', 'simpleInterface', 'reducedAnimation', 'highContrast'] as const

const str = { type: 'string' }
const flag = { type: 'boolean' }
const enumeration = (values: readonly string[]) => ({ type: 'string', enum: values })
const array = (items: object) => ({ type: 'array', items })
const fields = (properties: Record<string, object>, required: string[] = []) => ({
  type: 'object', properties, required, additionalProperties: false,
})
const tool = (name: string, description: string, properties: Record<string, object>, required: string[] = []): AgentTool =>
  ({ name, description, parametersJsonSchema: fields(properties, required) })

const scheduleQuery = tool('read_schedule', 'Read actual daily schedule. For exact dates use YYYY-MM-DD. Use next for what to do now.', {
  day: { ...str, description: 'today, tomorrow, next, or YYYY-MM-DD. Open Today and read the list when asked what to do today. Use Medication Schedule for tablets.' },
  category: enumeration(scheduleCategories),
}, ['day'])

export const confirmationTool = tool('decide_confirmation', 'Confirm only when the user explicitly agrees to the pending operation. Cancel if the user declines. Select revise if they ask to change it.', { decision: enumeration(['confirm', 'cancel', 'revise']) }, ['decision'])
export const interfaceLanguageTool = tool('change_interface_language', 'Switch the application voice and interface language for this visit and later visits. Use set_profile if explicitly changing a stored patient profile preference.', { language: enumeration(languages) }, ['language'])
const navigation = [
  tool('speech_control', 'Control the previous spoken response. Use repeat for explain again and continue, slower for a request to speak slowly, stop for stopping speech.', { action: enumeration(['repeat', 'slower', 'stop']) }, ['action']),
  interfaceLanguageTool,
  tool('go_back', 'Return to the previous section within this workspace.', {}),
]

const patient = [
  tool('read_identity', 'Answer a request for my name using the actual saved patient record.', {}),
  tool('request_assistance', 'For a patient feeling unwell, offer saved caregiver contact options. Do not claim to call anybody.', {}),
  tool('suggest_activity', 'Offer a playable activity if the patient is bored or unsure. On agreement use launch_activity.', {}),
  tool('family_memory', 'When someone misses a relative, offer to show their saved photographs without opening the gallery yet. For show her/his photos use recent without inventing a name. For tell me about them use describe. Use an English relationship key, or the exact spoken name if explicitly provided.', {
    mode: enumeration(['offer', 'show', 'describe']), name: str,
    relationship: enumeration(['daughter', 'son', 'mother', 'father', 'sister', 'brother', 'spouse', 'granddaughter', 'grandson']), recent: flag,
  }, ['mode']),
  ...navigation,
  scheduleQuery,
  tool('open_page', 'Open a patient section. Use home to stop or leave an activity. ' + moduleHints('patient'), { page: enumeration(patientPages) }, ['page']),
  tool('launch_activity', 'Start a playable activity. For a generic request leave activity omitted.', { activity: enumeration(activityIds) }),
  tool('launch_story', 'Start narration from an available story in the selected language. Set another for a different story.', { another: flag }),
]

export const patientIdentityFields = ['name', 'age', 'city', 'dateOfBirth', 'phone', 'email', 'address', 'emergencyContacts'] as const
const caregiver = [
  tool('open_profile_editor', 'Open the assigned patient profile editor and focus photograph, contacts, or details.', { section: enumeration(['photo', 'contacts', 'details']) }, ['section']),
  tool('update_emergency_phone', 'Change a saved emergency contact phone. Omit missing fields to ask for them. Never invent a phone number.', { name: str, phone: str }, []),
  tool('read_patient_update', 'Read recorded patient activities, reminder responses, and today’s routine completion states. Report a routine as done only when its saved occurrence state is done; distinguish upcoming and unmarked routines.', {}),
  tool('activity_progress', 'Read today’s or a specific date’s recorded patient activity. Open progress if requested.', { day: str, open: flag }, ['day']),
  tool('open_photo_editor', 'Open the file and camera controls for an exact named family member or album photo. Leave target blank to open a new album photo or the just-added family member.', {
    resource: enumeration(['family', 'photos']), target: str,
  }, ['resource']),
  ...navigation,
  tool('sign_out', 'Sign out when explicitly requested.', {}),
  scheduleQuery,
  tool('open_page', 'Open a caregiver section. ' + moduleHints('caregiver'), { page: enumeration(caregiverPages) }, ['page']),
  tool('list_records', 'Read the actual assigned patient records. Use UI results for details.', { resource: enumeration(listNames), search: str }, ['resource']),
  tool('schedule_change', 'Create a routine/reminder or edit an exact saved title or one unique date and period. For a time stated as nine when editing a morning entry, use 09:00. For missing time or recurrence call with partial data so it can be completed next turn. For a correction use the prior draft/change when possible. Never guess a clock time or AM/PM, omit time if ambiguous. Use 24-hour HH:MM. An explicit date means once.', {
    resource: enumeration(scheduleNames), operation: enumeration(['create', 'update', 'correct']),
    title: str, time: str,
    matchDate: { ...str, description: 'For updates without a title, the day of the existing occurrence to find (today, tomorrow, or YYYY-MM-DD). This never changes recurrence.' },
    matchPeriod: enumeration(['morning', 'afternoon', 'evening']), recurrence: enumeration(['daily', 'weekly', 'once']), date: str,
    days: array(enumeration(weekdays)), category: enumeration(scheduleCategories), description: str,
    enabled: flag, voice: flag, visual: flag,
  }, ['operation']),
  tool('save_record', 'Propose creating or editing family, photo metadata, or a story. When editing, target an exact saved name, caption, or title. Only include facts explicitly supplied by the caregiver.', {
    resource: enumeration(['family', 'photos', 'stories']), target: str,
    fields: fields({
      name: str, relationship: str, preferredName: str, description: str, details: str,
      album: enumeration(['Family', 'Celebrations', 'Everyday Moments', 'Trips', 'Custom']), caption: str,
      familyMember: { ...str, description: 'Exact saved family member name to link. Use empty string to remove the link.' },
      title: str, content: str, category: enumeration(storyCategories), language: enumeration(languages),
      minutes: { type: 'integer' }, illustration: flag, enabled: flag,
    }),
  }, ['resource', 'fields']),
  tool('delete_record', 'Propose deleting a record by exact saved name/title/caption. For that photo, omit the target when a photo is selected. The UI requires explicit confirmation.', {
    resource: enumeration(resourceNames), target: str,
  }, ['resource', 'target']),
  tool('set_profile', 'Propose changes to supported patient preferences. Only include explicitly requested settings.', {
    language: enumeration(languages),
    fields: fields({
      name: str, age: { type: 'integer' }, city: str, dateOfBirth: str, phone: str, email: str, address: str,
      emergencyContacts: array(fields({ name: str, relationship: str, phone: str, email: str }, ['name', 'relationship', 'phone'])),
      preferredName: str, gender: str, timezone: str,
      speakingStyle: str, pace: enumeration(['Slow', 'Normal']), responseLength: enumeration(['Short', 'Moderate', 'Detailed']),
      addressStyle: str, favoriteTopics: str, avoidTopics: str, textSize: enumeration(['Normal', 'Large', 'Extra Large']),
      voiceSpeed: enumeration(['Slow', 'Normal']), simpleInterface: flag, reducedAnimation: flag, highContrast: flag,
    }),
  }),
  tool('set_activity', 'Propose updating an activity preference, or the preferred categories, for the assigned patient.', {
    activity: enumeration(activityIds), enabled: flag, favorite: flag, categories: array(enumeration(activityCategories)),
  }),
]

export const agentTools = { caregiver, patient }
