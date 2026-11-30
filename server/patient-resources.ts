import { unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { json, raw, Router, type RequestHandler } from 'express'
import { photoColumns } from './photo-content.ts'
import { database } from './database.ts'
import { ApiError, bool, choice, choices, integer, invalid, languages, object, storyCategories, text, uuid, weekdays } from './api-validation.ts'

type Body = Record<string, unknown>
type Resource = {
  table: string
  select: string
  order: string
  fields: (body: Body) => Record<string, unknown>
  includeSamples?: boolean
}

export const scheduleCategories = ['Meals', 'Hydration', 'Activities', 'Appointments', 'Family', 'Rest', 'Medication Schedule', 'Custom']
const scheduleSelect = `
  id, title, coalesce(description, '') AS description, category, to_char(scheduled_time, 'HH24:MI') AS time, enabled,
  CASE recurrence
    WHEN 'weekly' THEN jsonb_build_object('kind', 'weekly', 'days', ARRAY(
      SELECT (ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'])[day] FROM unnest(weekdays) AS day))
    WHEN 'once' THEN jsonb_build_object('kind', 'once', 'date', scheduled_date)
    ELSE jsonb_build_object('kind', 'daily')
  END AS recurrence`

function schedule(body: Body) {
  const time = text(body, 'time', 5, true)
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) invalid('time')
  const recurrence = object(body.recurrence, 'recurrence')
  const kind = choice(recurrence, 'kind', ['daily', 'weekly', 'once'])
  const days = kind === 'weekly' ? choices(recurrence, 'days', weekdays) : []
  if (kind === 'weekly' && !days.length) invalid('days')
  const date = kind === 'once' ? text(recurrence, 'date', 10, true) : null
  if (date && (!/^\d{4}-\d\d-\d\d$/.test(date) || date.startsWith('0000') ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) invalid('date')
  return {
    title: text(body, 'title', 100, true), description: text(body, 'description', 500),
    category: choice(body, 'category', scheduleCategories), scheduled_time: time,
    recurrence: kind, weekdays: days.map(day => weekdays.indexOf(day) + 1), scheduled_date: date,
    enabled: bool(body, 'enabled'),
  }
}

const resources = {
  family: {
    table: 'family_members', order: 'created_at, id',
    select: `id, name, relationship, coalesce(preferred_name, '') AS "preferredName",
      coalesce(description, '') AS description, coalesce(details, '') AS details,
      image_version AS "imageVersion", (image_version IS NOT NULL OR photo_ref IS NOT NULL) AS "hasPhoto"`,
    fields: body => ({
      name: text(body, 'name', 100, true), relationship: text(body, 'relationship', 100, true),
      preferred_name: text(body, 'preferredName', 100), description: text(body, 'description', 300), details: text(body, 'details', 1000),
    }),
  },
  photos: {
    table: 'family_photos', order: 'created_at, id',
    select: `id, category AS album, coalesce(caption, '') AS caption, coalesce(details, '') AS details,
      coalesce(storage_ref, '') AS "storageRef", family_member_id AS "familyMemberId",
      image_version AS "imageVersion", (image_version IS NOT NULL OR photo_ref IS NOT NULL) AS "hasPhoto"`,
    fields: body => ({
      category: choice(body, 'album', ['Family', 'Celebrations', 'Everyday Moments', 'Trips', 'Custom']),
      caption: text(body, 'caption', 160), details: text(body, 'details', 1000),
      storage_ref: text(body, 'storageRef', 500) || null,
      family_member_id: body.familyMemberId == null || body.familyMemberId === '' ? null : uuid(body.familyMemberId, 'familyMemberId'),
    }),
  },
  routines: {
    table: 'routines', order: 'scheduled_time, display_order, id',
    select: `${scheduleSelect}, false AS voice, true AS visual`,
    fields: schedule,
  },
  reminders: {
    table: 'reminders', order: 'scheduled_time, id',
    select: `${scheduleSelect}, voice_enabled AS voice, visual_enabled AS visual`,
    fields: body => ({ ...schedule(body), voice_enabled: bool(body, 'voice'), visual_enabled: bool(body, 'visual') }),
  },
  stories: {
    table: 'stories', order: 'patient_id NULLS FIRST, created_at, id', includeSamples: true,
    select: 'id, title, content, category, language, minutes, illustration, enabled, (patient_id IS NULL) AS sample',
    fields: body => ({
      title: text(body, 'title', 120, true), content: text(body, 'content', 12000, true),
      category: choice(body, 'category', storyCategories), language: choice(body, 'language', languages),
      minutes: integer(body, 'minutes', 1, 60), illustration: bool(body, 'illustration', false),
      enabled: bool(body, 'enabled', true),
    }),
  },
} satisfies Record<string, Resource>

export type ResourceName = keyof typeof resources
export const resourceNames = Object.keys(resources) as ResourceName[]

export const patientResources = Router({ mergeParams: true })
const photoDirectory = resolve(process.env.UPLOADS_DIR ?? 'uploads')
const photoTypes = ['image/jpeg', 'image/png', 'image/webp']

function storedPhotoPath(reference: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(reference)) throw new ApiError(404, 'Photo not found.')
  return resolve(photoDirectory, reference)
}

async function removeStoredPhoto(reference: string | null | undefined) {
  if (!reference) return
  try {
    await unlink(storedPhotoPath(reference))
  } catch {
    // The record is already committed. Do not report a failed save or expose paths.
    console.error('Could not remove a legacy family image.')
  }
}

async function updateImage(table: string, patientId: string, id: unknown, image: unknown) {
  const columns = photoColumns(image)
  const { rows: [previous] } = await database.query<{ old_ref: string | null }>(`
    WITH previous AS (SELECT photo_ref AS old_ref FROM ${table} WHERE patient_id=$1 AND id=$2 FOR UPDATE)
    UPDATE ${table} SET photo_ref=NULL, image_bytes=$3, image_type=$4, image_version=$5
    FROM previous WHERE patient_id=$1 AND id=$2 RETURNING previous.old_ref
  `, [patientId, uuid(id), columns.image_bytes, columns.image_type, columns.image_version])
  if (!previous) throw new ApiError(404, 'Photo record not found.')
  await removeStoredPhoto(previous.old_ref)
}

// Identifiers come exclusively from the resource descriptors.
export async function listResource(name: ResourceName, patientId: string) {
  const { table, select, order, includeSamples }: Resource = resources[name]
  const scope = includeSamples ? '(patient_id = $1 OR patient_id IS NULL)' : 'patient_id = $1'
  const { rows } = await database.query(`SELECT ${select} FROM ${table} WHERE ${scope} ORDER BY ${order}`, [patientId])
  return rows
}

export async function getResource(name: ResourceName, patientId: string, id: unknown) {
  const { table, select, includeSamples }: Resource = resources[name]
  const scope = includeSamples ? '(patient_id = $1 OR patient_id IS NULL)' : 'patient_id = $1'
  const { rows: [entry] } = await database.query(
    `SELECT ${select} FROM ${table} WHERE ${scope} AND id = $2`, [patientId, uuid(id)],
  )
  if (!entry) throw new ApiError(404, 'Record not found.')
  return entry
}

export function validateResource(name: ResourceName, body: unknown) {
  return resources[name].fields(object(body))
}

export async function saveResource(name: ResourceName, patientId: string, body: unknown, id?: string, image?: unknown) {
  const { table, select }: Resource = resources[name]
  const entry = validateResource(name, body)
  if (image !== undefined) {
    if (name !== 'family' && name !== 'photos') invalid('image')
    Object.assign(entry, photoColumns(image), { photo_ref: null })
  }
  const values = Object.values(entry)
  if (id !== undefined) {
    const assignments = Object.keys(entry).map((column, index) => `${column} = $${index + 3}`).join(', ')
    const query = image === undefined ? `UPDATE ${table} SET ${assignments} WHERE patient_id=$1 AND id=$2 RETURNING ${select}` : `
      WITH previous AS (SELECT photo_ref AS old_ref FROM ${table} WHERE patient_id=$1 AND id=$2 FOR UPDATE)
      UPDATE ${table} SET ${assignments} FROM previous WHERE patient_id=$1 AND id=$2 RETURNING ${select}, previous.old_ref
    `
    const { rows: [updated] } = await database.query(query, [patientId, uuid(id), ...values])
    if (!updated) throw new ApiError(404, 'Editable record not found.')
    const { old_ref, ...record } = updated
    await removeStoredPhoto(old_ref)
    return record
  }

  const columns = Object.keys(entry).join(', ')
  const placeholders = values.map((_, index) => `$${index + 2}`).join(', ')
  const { rows: [created] } = await database.query(
    `INSERT INTO ${table} (patient_id, ${columns}) VALUES ($1, ${placeholders}) RETURNING ${select}`,
    [patientId, ...values],
  )
  return created
}

export async function deleteResource(name: ResourceName, patientId: string, id: unknown) {
  const { table } = resources[name]
  const photoTable = name === 'family' || name === 'photos'
  const { rowCount, rows: [deleted] } = await database.query(
    `DELETE FROM ${table} WHERE patient_id=$1 AND id=$2${photoTable ? ' RETURNING photo_ref' : ''}`, [patientId, uuid(id)],
  )
  if (!rowCount) throw new ApiError(404, 'Editable record not found.')
  await removeStoredPhoto(deleted?.photo_ref)
}

const photoMedia = 'application/vnd.smaransaathi.photo+json'
const photoBody = json({ type: photoMedia, limit: '7mb', inflate: false })
for (const name of ['family', 'photos'] as const) {
  const { table } = resources[name]
  const path = `/${name}`
  const readImage: RequestHandler = async (req, res, next) => {
    const { rows: [image] } = await database.query(
      `SELECT image_bytes, image_type, photo_ref FROM ${table} WHERE patient_id=$1 AND id=$2`,
      [res.locals.patientId, uuid(req.params.id)],
    )
    if (!image || (!image.image_bytes && !image.photo_ref)) throw new ApiError(404, 'Photo unavailable.')
    res.set('X-Content-Type-Options', 'nosniff')
    if (image.image_bytes) res.type(image.image_type).send(image.image_bytes)
    else res.sendFile(storedPhotoPath(image.photo_ref), { cacheControl: false }, error => { if (error) next(error) })
  }
  patientResources.get(`${path}/:id/image`, readImage)
  patientResources.get(`${path}/:id/photo`, readImage)
  patientResources.put(`${path}/:id/photo`, raw({ type: photoTypes, limit: '5mb', inflate: false }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw new ApiError(415, 'Choose a JPEG, PNG or WebP photo.')
    await updateImage(table, res.locals.patientId, req.params.id, {
      type: req.get('Content-Type')?.split(';', 1)[0], base64: req.body.toString('base64'),
    })
    res.status(204).end()
  })
  patientResources.delete(`${path}/:id/photo`, async (req, res) => {
    await updateImage(table, res.locals.patientId, req.params.id, null)
    res.status(204).end()
  })
  function imageInput(req: { is: (type: string) => string | false | null; body: unknown }) {
    if (!req.is(photoMedia)) throw new ApiError(415, 'Use the photo upload format.')
    const body = object(req.body)
    if (!Object.hasOwn(body, 'image')) invalid('image')
    return body
  }
  patientResources.post(`${path}/with-image`, photoBody, async (req, res) => {
    const { record, image } = imageInput(req)
    res.status(201).json({ data: await saveResource(name, res.locals.patientId, record, undefined, image) })
  })
  patientResources.put(`${path}/:id/with-image`, photoBody, async (req, res) => {
    const { record, image } = imageInput(req)
    res.json({ data: await saveResource(name, res.locals.patientId, record, req.params.id, image) })
  })
}

for (const name of resourceNames) {
  const path = `/${name}`
  patientResources.get(path, async (_req, res) => res.json({ data: await listResource(name, res.locals.patientId) }))
  patientResources.get(`${path}/:id`, async (req, res) => res.json({ data: await getResource(name, res.locals.patientId, req.params.id) }))
  patientResources.post(path, async (req, res) => res.status(201).json({ data: await saveResource(name, res.locals.patientId, req.body) }))
  patientResources.put(`${path}/:id`, async (req, res) => res.json({ data: await saveResource(name, res.locals.patientId, req.body, req.params.id) }))
  patientResources.delete(`${path}/:id`, async (req, res) => {
    await deleteResource(name, res.locals.patientId, req.params.id)
    res.status(204).end()
  })
}
