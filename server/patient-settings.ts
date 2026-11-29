import { database } from './database.ts'
import { updatePatient } from './patients-repository.ts'
import { ApiError, activityCategories, bool, choice, choices, integer, invalid, languages, object, phoneNumber, text } from './api-validation.ts'
import { photoColumns } from './photo-content.ts'

export function profileValues(input: unknown) {
  const body = object(input)
  const profile = object(body.profile, 'profile')
  const phone = phoneNumber(body, 'phone')
  const email = text(body, 'email', 254).toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid('email')
  const dateOfBirth = text(body, 'dateOfBirth', 10)
  if (dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ||
      !Number.isFinite(Date.parse(dateOfBirth)) || new Date(dateOfBirth).toISOString().slice(0, 10) !== dateOfBirth ||
      dateOfBirth > new Date().toISOString().slice(0, 10))) invalid('dateOfBirth')
  const contactsInput = body.emergencyContacts ?? []
  if (!Array.isArray(contactsInput) || contactsInput.length > 5) invalid('emergencyContacts')
  const emergencyContacts = contactsInput.map((entry, index) => {
    const contact = object(entry, `emergency contact ${index + 1}`)
    const name = text(contact, 'name', 100, true)
    const relationship = text(contact, 'relationship', 100, true)
    const contactPhone = phoneNumber(contact, 'phone', 32, true)
    const contactEmail = text(contact, 'email', 254).toLowerCase()
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) invalid('emergency contact')
    return { name, relationship, phone: contactPhone, email: contactEmail }
  })
  if (new Set(emergencyContacts.map(contact => contact.phone.replace(/\D/g, ''))).size !== emergencyContacts.length) {
    invalid('emergency contacts')
  }
  const timezone = text(profile, 'timezone', 80) || 'Asia/Kolkata'
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { invalid('timezone') }
  const primary = choice(profile, 'primaryLanguage', languages)
  const additional = choices(profile, 'additionalLanguages', languages)
  if (additional.includes(primary)) invalid('additionalLanguages')
  return [
    text(body, 'name', 100, true), body.age == null ? null : integer(body, 'age', 0, 130),
    text(body, 'city', 100), phone, email, text(body, 'address', 300), dateOfBirth || null,
    JSON.stringify(emergencyContacts), text(profile, 'preferredName', 100), text(profile, 'gender', 40), timezone,
    primary, additional, text(profile, 'notes', 1000), text(profile, 'speakingStyle', 180),
    choice(profile, 'pace', ['Slow', 'Normal']), choice(profile, 'responseLength', ['Short', 'Moderate', 'Detailed']),
    text(profile, 'addressStyle', 180), text(profile, 'favoriteTopics', 500), text(profile, 'avoidTopics', 500),
    choice(profile, 'textSize', ['Normal', 'Large', 'Extra Large']), choice(profile, 'voiceSpeed', ['Slow', 'Normal']),
    bool(profile, 'simpleInterface'), bool(profile, 'reducedAnimation'), bool(profile, 'highContrast'),
  ]
}

export async function saveProfile(patientId: string, input: unknown) {
  const body = object(input)
  const image = Object.prototype.hasOwnProperty.call(body, 'image') ? photoColumns(body.image) : undefined
  const version = body.version == null ? undefined : integer(body, 'version', 1, Number.MAX_SAFE_INTEGER)
  const updated = await updatePatient(patientId, profileValues(input), image, version)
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
