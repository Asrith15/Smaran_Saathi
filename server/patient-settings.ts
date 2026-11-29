import { database } from './database.ts'
import { updatePatient } from './patients-repository.ts'
import { ApiError, activityCategories, bool, choice, choices, integer, invalid, languages, object, text } from './api-validation.ts'

export function profileValues(input: unknown) {
  const body = object(input)
  const profile = object(body.profile, 'profile')
  const timezone = text(profile, 'timezone', 80) || 'Asia/Kolkata'
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { invalid('timezone') }
  const primary = choice(profile, 'primaryLanguage', languages)
  const additional = choices(profile, 'additionalLanguages', languages)
  if (additional.includes(primary)) invalid('additionalLanguages')
  return [
    text(body, 'name', 100, true), body.age == null ? null : integer(body, 'age', 0, 130),
    text(body, 'city', 100), text(profile, 'preferredName', 100), text(profile, 'gender', 40), timezone,
    primary, additional, text(profile, 'notes', 1000), text(profile, 'speakingStyle', 180),
    choice(profile, 'pace', ['Slow', 'Normal']), choice(profile, 'responseLength', ['Short', 'Moderate', 'Detailed']),
    text(profile, 'addressStyle', 180), text(profile, 'favoriteTopics', 500), text(profile, 'avoidTopics', 500),
    choice(profile, 'textSize', ['Normal', 'Large', 'Extra Large']), choice(profile, 'voiceSpeed', ['Slow', 'Normal']),
    bool(profile, 'simpleInterface'), bool(profile, 'reducedAnimation'), bool(profile, 'highContrast'),
  ]
}

export async function saveProfile(patientId: string, input: unknown) {
  const updated = await updatePatient(patientId, profileValues(input))
  if (!updated) throw new ApiError(404, 'Patient not found.')
  return updated
}

export async function getActivityPreferences(patientId: string) {
  const { rows: [settings] } = await database.query(`
    SELECT
      (SELECT coalesce(jsonb_object_agg(activity_id, enabled), '{}') FROM patient_activities WHERE patient_id=$1) AS enabled,
      (SELECT coalesce(jsonb_object_agg(activity_id, favorite), '{}') FROM patient_activities WHERE patient_id=$1) AS favorites,
      (SELECT preferred_categories FROM patient_activity_preferences WHERE patient_id=$1) AS categories
  `, [patientId])
  return { ...settings, categories: settings.categories ?? [] }
}

export async function saveActivityPreferences(patientId: string, input: unknown) {
  const body = object(input)
  const enabled = object(body.enabled, 'enabled')
  const favorites = object(body.favorites, 'favorites')
  const categories = choices(body, 'categories', activityCategories)
  const keys = new Set([...Object.keys(enabled), ...Object.keys(favorites)])
  const { rows: catalog } = await database.query<{ id: string }>('SELECT id FROM activities')
  if ([...keys].some(key => !catalog.some(entry => entry.id === key))) invalid('activity ID')
  const flags = catalog.map(({ id }) => ({ id, enabled: bool(enabled, id, true), favorite: bool(favorites, id, false) }))
  await database.query(`
    WITH preferences AS (
      INSERT INTO patient_activity_preferences (patient_id, preferred_categories) VALUES ($1, $2)
      ON CONFLICT (patient_id) DO UPDATE SET preferred_categories=EXCLUDED.preferred_categories
    )
    INSERT INTO patient_activities (patient_id, activity_id, enabled, favorite)
    SELECT $1, id, enabled, favorite FROM jsonb_to_recordset($3) AS flags(id text, enabled boolean, favorite boolean)
    ON CONFLICT (patient_id, activity_id) DO UPDATE SET enabled=EXCLUDED.enabled, favorite=EXCLUDED.favorite
  `, [patientId, categories, JSON.stringify(flags)])
  return {
    enabled: Object.fromEntries(flags.map(flag => [flag.id, flag.enabled])),
    favorites: Object.fromEntries(flags.map(flag => [flag.id, flag.favorite])), categories,
  }
}
