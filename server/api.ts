import { createAgentRouter } from './agent-api.ts'
import { getActivityPreferences, saveActivityPreferences, saveProfile } from './patient-settings.ts'
import { Router, type ErrorRequestHandler } from 'express'
import { adminApi } from './admin-api.ts'
import { auth, requireStaff, verifyOrigin } from './auth.ts'
import { database } from './database.ts'
import { getPatient, listPatients } from './patients-repository.ts'
import { scheduleApi } from './schedule-voice.ts'
import { voiceApi } from './voice-api.ts'
import { patientResources } from './patient-resources.ts'
import { ApiError, choices, ids, invalid, languages, object, storyCategories, uuid } from './api-validation.ts'

export const api = Router()
const patient = Router({ mergeParams: true })

api.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

api.use(verifyOrigin)
api.use('/auth', auth)
api.use('/admin', adminApi)
api.use(requireStaff('caregiver'))

api.get('/patients', async (_req, res) => res.json({ data: await listPatients(res.locals.user.id) }))
api.get('/activities', async (_req, res) => {
  const { rows } = await database.query('SELECT id, name, category, description, difficulty, enabled FROM activities ORDER BY created_at, id')
  res.json({ data: rows })
})

api.use('/patients/:patientId', async (req, res, next) => {
  const id = uuid(req.params.patientId, 'patient ID')
  const record = await getPatient(id, res.locals.user.id)
  if (!record) throw new ApiError(404, 'Patient not found.')
  res.locals.patientId = id
  res.locals.patient = record
  next()
}, patient)

patient.get('/', (_req, res) => res.json({ data: res.locals.patient }))

patient.put('/', async (req, res) => res.json({ data: await saveProfile(res.locals.patientId, req.body) }))
patient.get('/activity-preferences', async (_req, res) => res.json({ data: await getActivityPreferences(res.locals.patientId) }))
patient.put('/activity-preferences', async (req, res) => res.json({ data: await saveActivityPreferences(res.locals.patientId, req.body) }))

patient.get('/story-preferences', async (_req, res) => {
  const { rows: [prefs] } = await database.query(`
    SELECT preferred_categories AS categories, to_json(preferred_languages) AS languages,
      ARRAY(SELECT id FROM unnest(disabled_story_ids) AS entry(id)
        WHERE EXISTS (SELECT 1 FROM stories WHERE stories.id=entry.id AND (patient_id IS NULL OR patient_id=$1))) AS disabled,
      ARRAY(SELECT id FROM unnest(favorite_story_ids) AS entry(id)
        WHERE EXISTS (SELECT 1 FROM stories WHERE stories.id=entry.id AND (patient_id IS NULL OR patient_id=$1))) AS favorites
    FROM patient_story_preferences WHERE patient_id=$1
  `, [res.locals.patientId])
  res.json({ data: prefs ?? { categories: [], languages: [], disabled: [], favorites: [] } })
})

patient.put('/story-preferences', async (req, res) => {
  const body = object(req.body)
  const prefs = {
    categories: choices(body, 'categories', storyCategories), languages: choices(body, 'languages', languages),
    disabled: ids(body, 'disabled'), favorites: ids(body, 'favorites'),
  }
  const selected = [...new Set([...prefs.disabled, ...prefs.favorites])]
  const { rowCount } = await database.query(`
    INSERT INTO patient_story_preferences (patient_id, preferred_categories, preferred_languages, disabled_story_ids, favorite_story_ids)
    SELECT $1, $2, $3, $4, $5 WHERE cardinality($6::uuid[]) = (
      SELECT count(*) FROM stories WHERE id=ANY($6) AND (patient_id IS NULL OR patient_id=$1)
    )
    ON CONFLICT (patient_id) DO UPDATE SET preferred_categories=EXCLUDED.preferred_categories,
      preferred_languages=EXCLUDED.preferred_languages, disabled_story_ids=EXCLUDED.disabled_story_ids,
      favorite_story_ids=EXCLUDED.favorite_story_ids
  `, [res.locals.patientId, prefs.categories, prefs.languages, prefs.disabled, prefs.favorites, selected])
  if (!rowCount) invalid('story preferences')
  res.json({ data: prefs })
})

patient.use('/agent/caregiver', createAgentRouter('caregiver'))
patient.use('/agent/patient', createAgentRouter('patient'))
patient.use('/schedule', scheduleApi)
patient.use('/voice', voiceApi)
patient.use(patientResources)

api.use((_req, _res, next) => next(new ApiError(404, 'API route not found.')))

export const apiErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: { message: error.message } })
  } else if (error.type === 'entity.too.large') {
    res.status(413).json({ error: { message: 'Request body is too large.' } })
  } else if (error.type === 'encoding.unsupported') {
    res.status(415).json({ error: { message: 'Unsupported request encoding.' } })
  } else if (error.type === 'entity.parse.failed') {
    res.status(400).json({ error: { message: 'Invalid JSON request body.' } })
  } else if (['23503', '23505', '23514', '22P02', '22021'].includes(error.code)) {
    res.status(409).json({ error: { message: 'The record conflicts with existing data or constraints.' } })
  } else {
    const unavailable = ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '57P01', '57P03', '28P01', '3D000'].includes(error.code)
      || (typeof error.message === 'string' && /connection|timeout/i.test(error.message))
    console.error('API database operation failed.', error.code ?? 'unknown')
    res.status(unavailable ? 503 : 500).json({ error: { message: 'Unable to complete the request.' } })
  }
}
