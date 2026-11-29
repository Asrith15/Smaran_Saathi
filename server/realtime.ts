import pg from 'pg'
import type { Request, Response } from 'express'
import type { Staff } from './auth.ts'

type Change = { patientId?: string; caregiverId?: string; userId?: string; table?: string }
type Subscriber = { user: Staff; patients: Set<string>; response: Response }

const subscribers = new Set<Subscriber>()
let listener: pg.Client | undefined
let retryTimer: ReturnType<typeof setTimeout> | undefined
let stopped = false

function publish(change: Change) {
  for (const subscriber of subscribers) {
    const allowed = subscriber.user.role === 'admin'
      || (change.patientId && subscriber.patients.has(change.patientId))
      || change.caregiverId === subscriber.user.id
      || change.userId === subscriber.user.id
    if (!allowed) continue
    subscriber.response.write(`event: change\ndata: ${JSON.stringify(change)}\n\n`)
  }
}

function retry() {
  if (stopped || retryTimer) return
  retryTimer = setTimeout(() => {
    retryTimer = undefined
    void connectListener()
  }, 2000)
}

async function connectListener() {
  if (stopped) return
  const client = new pg.Client({
    host: process.env.POSTGRES_HOST ?? '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT ?? '5432'),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB,
  })
  let closed = false
  const onClose = () => {
    if (closed) return
    closed = true
    if (listener === client) listener = undefined
    retry()
  }
  client.on('notification', message => {
    if (message.channel !== 'smaran_changes' || !message.payload) return
    try {
      publish(JSON.parse(message.payload) as Change)
    } catch {
      console.error('A database change notification could not be decoded.')
    }
  })
  client.on('error', error => {
    console.error('The real-time database listener was interrupted.', 'code' in error ? String(error.code) : 'unknown')
    onClose()
  })
  client.on('end', onClose)
  try {
    await client.connect()
    await client.query('LISTEN smaran_changes')
    if (stopped) {
      await client.end()
      return
    }
    listener = client
  } catch (error) {
    console.error('The real-time database listener could not start.',
      error instanceof Error && 'code' in error ? String(error.code) : 'unknown')
    onClose()
    await client.end().catch(() => undefined)
  }
}

export function startChangeListener() {
  stopped = false
  void connectListener()
}

export async function stopChangeListener() {
  stopped = true
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = undefined
  for (const subscriber of subscribers) subscriber.response.end()
  subscribers.clear()
  const active = listener
  listener = undefined
  if (active) await active.end()
}

export function openChangeStream(_request: Request, response: Response, user: Staff, patientIds: string[]) {
  response.status(200).set({
    'Cache-Control': 'no-cache, no-transform',
    'Content-Type': 'text/event-stream; charset=utf-8',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  response.flushHeaders()
  response.write('event: ready\ndata: {}\n\n')
  const subscriber = { user, patients: new Set(patientIds), response }
  subscribers.add(subscriber)
  const keepAlive = setInterval(() => response.write(': keep-alive\n\n'), 25000)
  response.on('close', () => {
    clearInterval(keepAlive)
    subscribers.delete(subscriber)
  })
}
