import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import express, { Router } from 'express'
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
      (photo_ref IS NOT NULL) AS "hasPhoto"`,
    fields: body => ({
      name: text(body, 'name', 100, true), relationship: text(body, 'relationship', 100, true),
      preferred_name: text(body, 'preferredName', 100), description: text(body, 'description', 300), details: text(body, 'details', 1000),
    }),
  },
  photos: {
    table: 'family_photos', order: 'created_at, id',
    select: `id, category AS album, coalesce(caption, '') AS caption, coalesce(details, '') AS details,
      coalesce(storage_ref, '') AS "storageRef", family_member_id AS "familyMemberId",
      (photo_ref IS NOT NULL) AS "hasPhoto"`,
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
const photoTypes = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const
type PhotoType = keyof typeof photoTypes

function storedPhotoPath(reference: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(reference)) throw new ApiError(404, 'Photo not found.')
  return resolve(photoDirectory, reference)
}

async function removeStoredPhoto(reference: string | null | undefined) {
  if (!reference) return
  try {
    await unlink(storedPhotoPath(reference))
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ENOENT') throw error
  }
}

function photoUpload(collection: 'family' | 'photos') {
  const table = collection === 'family' ? 'family_members' : 'family_photos'
  return [
    express.raw({ type: Object.keys(photoTypes), limit: '5mb' }),
    async (req: import('express').Request, res: import('express').Response) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new ApiError(400, 'Choose a JPEG, PNG, or WebP photo.')
      const contentType = req.get('Content-Type')?.split(';', 1)[0].toLowerCase()
      if (!contentType || !Object.hasOwn(photoTypes, contentType)) throw new ApiError(415, 'Choose a JPEG, PNG, or WebP photo.')
      const reference = `${randomUUID()}.${photoTypes[contentType as PhotoType]}`
      await mkdir(photoDirectory, { recursive: true })
      await writeFile(storedPhotoPath(reference), req.body, { flag: 'wx' })
      try {
        const { rows: [previous] } = await database.query<{ photo_ref: string | null }>(
          `WITH existing AS (
             SELECT photo_ref FROM ${table} WHERE patient_id=$1 AND id=$2 FOR UPDATE
           ), updated AS (
             UPDATE ${table} SET photo_ref=$3 WHERE patient_id=$1 AND id=$2 RETURNING id
           )
           SELECT existing.photo_ref FROM existing JOIN updated ON true`,
          [res.locals.patientId, uuid(req.params.id), reference],
        )
        if (!previous) throw new ApiError(404, 'Photo record not found.')
        await removeStoredPhoto(previous.photo_ref === reference ? null : previous.photo_ref)
      } catch (error) {
        await removeStoredPhoto(reference)
        throw error
      }
      res.status(204).end()
    },
  ] as const
}

function photoRead(collection: 'family' | 'photos') {
  const table = collection === 'family' ? 'family_members' : 'family_photos'
  return async (req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => {
    const { rows: [entry] } = await database.query<{ photo_ref: string | null }>(
      `SELECT photo_ref FROM ${table} WHERE patient_id=$1 AND id=$2`,
      [res.locals.patientId, uuid(req.params.id)],
    )
    if (!entry?.photo_ref) throw new ApiError(404, 'Photo not found.')
    res.set('Cache-Control', 'no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    res.sendFile(storedPhotoPath(entry.photo_ref), error => { if (error) next(error) })
  }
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

export async function saveResource(name: ResourceName, patientId: string, body: unknown, id?: string) {
  const { table, select }: Resource = resources[name]
  const entry = validateResource(name, body)
  const values = Object.values(entry)
  if (id !== undefined) {
    const assignments = Object.keys(entry).map((column, index) => `${column} = $${index + 3}`).join(', ')
    const { rows: [updated] } = await database.query(
      `UPDATE ${table} SET ${assignments} WHERE patient_id = $1 AND id = $2 RETURNING ${select}`,
      [patientId, uuid(id), ...values],
    )
    if (!updated) throw new ApiError(404, 'Editable record not found.')
    return updated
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
  const { rows: [saved] } = photoTable
    ? await database.query<{ photo_ref: string | null }>(`SELECT photo_ref FROM ${table} WHERE patient_id=$1 AND id=$2`, [patientId, uuid(id)])
    : { rows: [] }
  const { rowCount } = await database.query(
    `DELETE FROM ${table} WHERE patient_id = $1 AND id = $2`, [patientId, uuid(id)],
  )
  if (!rowCount) throw new ApiError(404, 'Editable record not found.')
  await removeStoredPhoto(saved?.photo_ref)
}

for (const collection of ['family', 'photos'] as const) {
  patientResources.get(`/${collection}/:id/photo`, photoRead(collection))
  patientResources.put(`/${collection}/:id/photo`, ...photoUpload(collection))
  patientResources.delete(`/${collection}/:id/photo`, async (req, res) => {
    const table = collection === 'family' ? 'family_members' : 'family_photos'
    const { rows: [saved] } = await database.query<{ photo_ref: string | null }>(
      `WITH existing AS (
         SELECT photo_ref FROM ${table} WHERE patient_id=$1 AND id=$2 FOR UPDATE
       ), updated AS (
         UPDATE ${table} SET photo_ref=NULL WHERE patient_id=$1 AND id=$2 RETURNING id
       )
       SELECT existing.photo_ref FROM existing JOIN updated ON true`,
      [res.locals.patientId, uuid(req.params.id)],
    )
    if (!saved) throw new ApiError(404, 'Photo record not found.')
    await removeStoredPhoto(saved.photo_ref)
    res.status(204).end()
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
