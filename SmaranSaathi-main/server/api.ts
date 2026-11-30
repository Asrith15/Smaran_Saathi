import { createAgentRouter } from './agent-api.ts'
import { getActivityPreferences, saveActivityPreferences, saveProfile } from './patient-settings.ts'
import { json, Router, type ErrorRequestHandler } from 'express'
import { adminApi } from './admin-api.ts'
import { auth, emailAddress, requireStaff, verifyOrigin, type Staff } from './auth.ts'
import { database } from './database.ts'
import { getPatient, listPatients } from './patients-repository.ts'
import { scheduleApi } from './schedule-voice.ts'
import { voiceApi } from './voice-api.ts'
import { patientResources } from './patient-resources.ts'
import { ApiError, choices, ids, integer, invalid, languages, object, phoneNumber, storyCategories, text, uuid } from './api-validation.ts'
import { photoColumns } from './photo-content.ts'
import { openChangeStream } from './realtime.ts'

export const api = Router()
const patient = Router({ mergeParams: true })

api.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  // Enable CORS for Vercel frontend
  const origin = _req.get('Origin')
  const configured = process.env.AUTH_ORIGIN
  if (configured && origin === configured) {
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Access-Control-Allow-Credentials', 'true')
    res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  }
  next()
})

// Handle CORS preflight
api.options('*', (_req, res) => {
  res.sendStatus(200)
})

api.use(verifyOrigin)
api.use('/auth', auth)
api.use('/admin', adminApi)
api.get('/events', requireStaff(), async (_req, res) => {
  const user = res.locals.user as Staff
  const patientIds = user.role === 'admin' ? [] : (await database.query<{ patient_id: string }>(
    'SELECT patient_id FROM caregiver_patient_assignments WHERE caregiver_id=$1', [user.id],
  )).rows.map(row => row.patient_id)
  openChangeStream(_req, res, user, patientIds)
})
api.use(requireStaff('caregiver'))

api.get('/patients', async (_req, res) => res.json({ data: await listPatients(res.locals.user.id) }))
api.get('/caregiver/profile', async (_req, res) => {
  const { rows: [profile] } = await database.query(`
    SELECT id, name, email, phone, address, image_version AS "imageVersion", profile_version AS version, active
    FROM users WHERE id=$1 AND role='caregiver'
  `, [res.locals.user.id])
  if (!profile) throw new ApiError(404, 'Caregiver profile not found.')
  res.json({ data: profile })
})
api.put('/caregiver/profile', json({
  limit: '7mb', type: ['application/json', 'application/vnd.smaransaathi.profile+json'],
}), async (req, res) => {
  const body = object(req.body)
  const name = text(body, 'name', 100, true)
  const email = emailAddress(body)
  const phone = phoneNumber(body, 'phone')
  const address = text(body, 'address', 300)
  const version = body.version == null ? null : integer(body, 'version', 1, Number.MAX_SAFE_INTEGER)
  const image = Object.prototype.hasOwnProperty.call(body, 'image') ? photoColumns(body.image) : undefined
  const { rows: [profile] } = await database.query(`
    UPDATE users SET name=$2, email=$3, phone=$4, address=$5,
      profile_version=profile_version+1,
      image_bytes=CASE WHEN $7 THEN $8 ELSE image_bytes END,
      image_type=CASE WHEN $7 THEN $9 ELSE image_type END,
      image_version=CASE WHEN $7 THEN $10 ELSE image_version END
    WHERE id=$1 AND role='caregiver' AND ($6::integer IS NULL OR profile_version=$6)
    RETURNING id, name, email, phone, address, image_version AS "imageVersion", profile_version AS version, active
  `, [res.locals.user.id, name, email, phone, address, version, !!image,
    image?.image_bytes ?? null, image?.image_type ?? null, image?.image_version ?? null])
  if (!profile) {
    const { rowCount } = await database.query("SELECT 1 FROM users WHERE id=$1 AND role='caregiver'", [res.locals.user.id])
    if (rowCount) throw new ApiError(409, 'This caregiver profile changed elsewhere. Reload it before saving again.')
    throw new ApiError(404, 'Caregiver profile not found.')
  }
  res.json({ data: profile })
})
api.get('/caregiver/profile/photo', async (_req, res) => {
  const { rows: [image] } = await database.query(
    "SELECT image_bytes, image_type FROM users WHERE id=$1 AND role='caregiver'", [res.locals.user.id],
  )
  if (!image?.image_bytes) throw new ApiError(404, 'Photo unavailable.')
  res.set('X-Content-Type-Options', 'nosniff').type(image.image_type).send(image.image_bytes)
})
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

patient.put('/', json({
  limit: '7mb', type: ['application/json', 'application/vnd.smaransaathi.profile+json'],
}), async (req, res) => res.json({ data: await saveProfile(res.locals.patientId, req.body) }))
patient.get('/photo', async (_req, res) => {
  const { rows: [image] } = await database.query(
    'SELECT image_bytes, image_type FROM patients WHERE id=$1', [res.locals.patientId],
  )
  if (!image?.image_bytes) throw new ApiError(404, 'Photo unavailable.')
  res.set('X-Content-Type-Options', 'nosniff').type(image.image_type).send(image.image_bytes)
})
patient.get('/activity-history', async (_req, res) => {
  const { rows } = await database.query(`
    SELECT h.id, h.activity_id AS activity,
      to_char(h.completed_at AT TIME ZONE p.timezone, 'YYYY-MM-DD') AS date
    FROM patient_activity_history h JOIN patients p ON p.id=h.patient_id
    WHERE h.patient_id=$1 ORDER BY h.completed_at DESC LIMIT 100
  `, [res.locals.patientId])
  res.json({ data: rows })
})
patient.post('/activity-history', async (req, res) => {
  const body = object(req.body)
  const activity = text(body, 'activity', 40, true)
  const { rows: [saved] } = await database.query(`
    INSERT INTO patient_activity_history (patient_id, activity_id)
    SELECT $1, id FROM activities WHERE id=$2
    RETURNING id, activity_id AS activity,
      to_char(completed_at AT TIME ZONE (SELECT timezone FROM patients WHERE id=$1), 'YYYY-MM-DD') AS date
  `, [res.locals.patientId, activity])
  if (!saved) invalid('activity')
  res.status(201).json({ data: saved })
})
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
