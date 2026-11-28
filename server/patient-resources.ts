import { Router } from 'express'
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

const scheduleCategories = ['Meals', 'Hydration', 'Activities', 'Appointments', 'Family', 'Rest', 'Medication Schedule', 'Custom']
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

const resources: Record<string, Resource> = {
  family: {
    table: 'family_members', order: 'created_at, id',
    select: `id, name, relationship, coalesce(preferred_name, '') AS "preferredName",
      coalesce(description, '') AS description, coalesce(details, '') AS details`,
    fields: body => ({
      name: text(body, 'name', 100, true), relationship: text(body, 'relationship', 100, true),
      preferred_name: text(body, 'preferredName', 100), description: text(body, 'description', 300), details: text(body, 'details', 1000),
    }),
  },
  photos: {
    table: 'family_photos', order: 'created_at, id',
    select: `id, category AS album, coalesce(caption, '') AS caption, coalesce(details, '') AS details,
      coalesce(storage_ref, '') AS "storageRef", family_member_id AS "familyMemberId"`,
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
}

export const patientResources = Router({ mergeParams: true })

// Identifiers come exclusively from the resource descriptors. Request values use placeholders.
for (const [route, resource] of Object.entries(resources)) {
  const { table, select, order, fields, includeSamples } = resource
  const path = `/${route}`
  const scope = includeSamples ? '(patient_id = $1 OR patient_id IS NULL)' : 'patient_id = $1'

  patientResources.get(path, async (req, res) => {
    const { rows } = await database.query(`SELECT ${select} FROM ${table} WHERE ${scope} ORDER BY ${order}`, [res.locals.patientId])
    res.json({ data: rows })
  })

  patientResources.get(`${path}/:id`, async (req, res) => {
    const { rows: [entry] } = await database.query(
      `SELECT ${select} FROM ${table} WHERE ${scope} AND id = $2`, [res.locals.patientId, uuid(req.params.id)],
    )
    if (!entry) throw new ApiError(404, 'Record not found.')
    res.json({ data: entry })
  })

  patientResources.post(path, async (req, res) => {
    const entry = fields(object(req.body))
    const values = Object.values(entry)
    const columns = Object.keys(entry).join(', ')
    const placeholders = values.map((_, index) => `$${index + 2}`).join(', ')
    const { rows: [created] } = await database.query(
      `INSERT INTO ${table} (patient_id, ${columns}) VALUES ($1, ${placeholders}) RETURNING ${select}`,
      [res.locals.patientId, ...values],
    )
    res.status(201).json({ data: created })
  })

  patientResources.put(`${path}/:id`, async (req, res) => {
    const entry = fields(object(req.body))
    const assignments = Object.keys(entry).map((column, index) => `${column} = $${index + 3}`).join(', ')
    const { rows: [updated] } = await database.query(
      `UPDATE ${table} SET ${assignments} WHERE patient_id = $1 AND id = $2 RETURNING ${select}`,
      [res.locals.patientId, uuid(req.params.id), ...Object.values(entry)],
    )
    if (!updated) throw new ApiError(404, 'Editable record not found.')
    res.json({ data: updated })
  })

  patientResources.delete(`${path}/:id`, async (req, res) => {
    const id = uuid(req.params.id)
    const { rowCount } = await database.query(
      `DELETE FROM ${table} WHERE patient_id = $1 AND id = $2`, [res.locals.patientId, id],
    )
    if (!rowCount) throw new ApiError(404, 'Editable record not found.')
    res.status(204).end()
  })
}
