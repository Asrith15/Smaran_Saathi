import { activityCategories, languages, storyCategories, weekdays } from './api-validation.ts'
import { resourceNames, scheduleCategories } from './patient-resources.ts'
import type { AgentTool } from './agent-provider.ts'

export const caregiverPages = ['profile', 'family', 'routines', 'reminders', 'activities', 'stories', 'settings'] as const
export const patientPages = ['home', 'family', 'today', 'activities', 'stories', 'companion'] as const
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
  day: { ...str, description: 'today, tomorrow, next, or YYYY-MM-DD' },
}, ['day'])

const patient = [
  scheduleQuery,
  tool('open_page', 'Open a patient section. Use home to stop or leave an activity.', { page: enumeration(patientPages) }, ['page']),
  tool('launch_activity', 'Start a playable activity. For a generic request leave activity omitted.', { activity: enumeration(activityIds) }),
  tool('launch_story', 'Start narration from an available story in the selected language. Set another for a different story.', { another: flag }),
]

const caregiver = [
  scheduleQuery,
  tool('open_page', 'Open a caregiver section.', { page: enumeration(caregiverPages) }, ['page']),
  tool('list_records', 'Read the actual assigned patient records. Use UI results for details.', { resource: enumeration(listNames) }, ['resource']),
  tool('schedule_change', 'Create a routine/reminder or edit its exact saved title. For missing time or recurrence call with partial data so it can be completed next turn. For a correction use the prior draft/change when possible. Never guess a clock time or AM/PM, omit time if ambiguous. Use 24-hour HH:MM. An explicit date means once.', {
    resource: enumeration(scheduleNames), operation: enumeration(['create', 'update', 'correct']),
    title: str, time: str, recurrence: enumeration(['daily', 'weekly', 'once']), date: str,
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
  tool('delete_record', 'Propose deleting a record by exact saved name, title or caption. The UI requires explicit confirmation.', {
    resource: enumeration(resourceNames), target: str,
  }, ['resource', 'target']),
  tool('set_profile', 'Propose changes to supported patient preferences. Only include explicitly requested settings.', {
    language: enumeration(languages),
    fields: fields({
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
