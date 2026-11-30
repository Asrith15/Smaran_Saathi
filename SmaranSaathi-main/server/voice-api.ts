import { demoStoryEdition } from './demo-story-editions.ts'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { raw, Router, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { ApiError, choice, integer, object, uuid } from './api-validation.ts'
import { checkClip, maxClipSize, replyAboutFamily, replyTo, sarvamKey, synthesize, transcribe, voices, voicePaces, type VoiceLanguage, type VoicePace } from './sarvam-voice.ts'

import { activityPrompts, voiceActivityIds, type VoiceActivityId } from './activity-prompts.ts'
import { storyLanguageNotice, storySections } from './story-sections.ts'
import { factsForVoice, familyReadout } from './family-voice.ts'
import { activeReminder, patientClock, reminderText, routineText, saveReminderState, scheduleVoiceText } from './schedule-voice.ts'
import { scheduleIntent } from './schedule-phrases.ts'
import { database } from './database.ts'

export const voiceApi = Router()
const signingKey = randomBytes(32)
const active = new Set<string>()
const mac = (encoded: string) => createHmac('sha256', signingKey).update(encoded).digest()

type Replay = { user: string; patient: string; language: VoiceLanguage; reply: string; expires: number }

function sign(value: Replay) {
  const encoded = Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encoded}.${mac(encoded).toString('base64url')}`
}

function replayGrant(token: unknown, user: string, patient: string): Replay {
  const invalid = () => new ApiError(400, 'This reply is no longer available to repeat.')
  if (typeof token !== 'string' || token.length > 2500 || !/^[\w-]+\.[\w-]+$/.test(token)) throw invalid()
  const [encoded, signature] = token.split('.')
  const received = Buffer.from(signature, 'base64url')
  const expected = mac(encoded)
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw invalid()
  const value: Replay = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  if (value.user !== user || value.patient !== patient || value.expires <= Date.now()) throw invalid()
  return value
}

const limit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (_req, res) => res.locals.user.id,
  handler: (_req, _res, next) => next(new ApiError(429, 'Please take a short break before trying voice again.')),
})

const narrationLimit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 24, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (_req, res) => res.locals.user.id,
  handler: (_req, _res, next) => next(new ApiError(429, 'Please take a short break before listening again.')),
})

function useVoice(operation: (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1], key: string, signal: AbortSignal) => Promise<void>): RequestHandler {
  return async (req, res) => {
    const key = sarvamKey()
    if (!key) throw new ApiError(503, 'Voice is not configured.')
    const user = res.locals.user.id
    if (active.has(user)) throw new ApiError(409, 'A voice request is already in progress.')
    active.add(user)
    const controller = new AbortController()
    const cancel = () => controller.abort()
    res.once('close', cancel)
    try {
      await operation(req, res, key, AbortSignal.any([controller.signal, AbortSignal.timeout(26000)]))
    } finally {
      res.off('close', cancel)
      active.delete(user)
    }
  }
}

async function getActivityPrompt(body: Record<string, unknown>, language: VoiceLanguage, patient: string) {
  const id = choice(body, 'activity', voiceActivityIds) as VoiceActivityId
  const round = integer(body, 'round', 0, activityPrompts[language][id].length - 1)
  const { rowCount } = await database.query(`
    SELECT 1 FROM activities a
    LEFT JOIN patient_activities p ON a.id=p.activity_id AND p.patient_id=$2
    WHERE a.id=$1 AND a.enabled AND COALESCE(p.enabled, true)
  `, [id, patient])
  if (!rowCount) throw new ApiError(404, 'Activity is unavailable.')
  return { prompt: activityPrompts[language][id][round], unclear: activityPrompts[language].unclear }
}

async function storyForVoice(patient: string, storyId: unknown, edition?: VoiceLanguage) {
  const { rows: [story] } = await database.query<{ content: string; language: VoiceLanguage; title: string; sample: boolean }>(`
    SELECT s.content, s.language, s.title, (s.patient_id IS NULL) AS sample FROM stories s
    LEFT JOIN patient_story_preferences p ON p.patient_id=$1
    WHERE s.id=$2 AND (s.patient_id IS NULL OR s.patient_id=$1) AND s.enabled
      AND NOT (s.id = ANY(COALESCE(p.disabled_story_ids, '{}'::uuid[])))
  `, [patient, uuid(storyId, 'story ID')])
  if (!story) throw new ApiError(404, 'Story is unavailable.')
  if (story.content.length > 12000) throw new ApiError(422, 'Story text is too long for narration.')
  const translated = edition && story.sample && demoStoryEdition(String(storyId), story.title, edition)
  return translated ? { ...story, ...translated, language: edition } : story
}

voiceApi.get('/', (_req, res) => {
  const available = !!sarvamKey()
  res.json({ data: {
    available,
    issue: available ? '' : 'Set SARVAM_API_KEY in the server environment and restart the API.',
  } })
})

voiceApi.post('/activity-prompt', limit, useVoice(async (req, res, key, signal) => {
  const body = object(req.body)
  const language = choice(body, 'language', Object.keys(voices)) as VoiceLanguage
  const pace = choice(body, 'pace', Object.keys(voicePaces)) as VoicePace
  const { prompt } = await getActivityPrompt(body, language, res.locals.patientId)
  const audio = await synthesize(prompt, language, pace, key, signal)
  if (!res.destroyed) res.json({ data: { audio } })
}))

voiceApi.post('/story-narration', narrationLimit, useVoice(async (req, res, key, signal) => {
  const body = object(req.body)
  const language = choice(body, 'language', Object.keys(voices)) as VoiceLanguage
  const pace = choice(body, 'pace', Object.keys(voicePaces)) as VoicePace
  const story = await storyForVoice(res.locals.patientId, body.storyId, body.edition === 'localized' ? language : undefined)
  const sections = storySections(story.content)
  const section = integer(body, 'section', 0, sections.length - 1)
  const unavailable = story.language !== language
  const audio = await synthesize(unavailable ? storyLanguageNotice[language] : sections[section], language, pace, key, signal, 'mp3')
  if (!res.destroyed) res.json({ data: { audio, unavailable } })
}))

voiceApi.post('/family-details', limit, useVoice(async (req, res, key, signal) => {
  const body = object(req.body)
  const language = choice(body, 'language', Object.keys(voices)) as VoiceLanguage
  const pace = choice(body, 'pace', Object.keys(voicePaces)) as VoicePace
  const facts = await factsForVoice(res.locals.patientId, body)
  const reply = familyReadout(facts, language)
  const audio = await synthesize(reply, language, pace, key, signal, 'mp3').catch(() => null)
  if (!res.destroyed) res.json({ data: { reply, audio } })
}))

voiceApi.post('/schedule-readout', limit, useVoice(async (req, res, key, signal) => {
  const body = object(req.body)
  const language = choice(body, 'language', Object.keys(voices)) as VoiceLanguage
  const pace = choice(body, 'pace', Object.keys(voicePaces)) as VoicePace
  const mode = choice(body, 'mode', ['today', 'next', 'reminder'])
  const clock = patientClock(res.locals.patient)
  const patient = res.locals.patientId
  let reply: string
  if (mode === 'reminder') {
    const item = await activeReminder(patient, clock, body)
    if (!item.voice || item.state === 'done') throw new ApiError(404, 'This spoken reminder is no longer available.')
    reply = reminderText(item, language)
  } else {
    reply = await routineText(patient, clock, language, mode === 'next' ? 'next' : 'today')
  }
  const audio = await synthesize(reply, language, pace, key, signal, 'mp3').catch(() => null)
  if (!res.destroyed) res.json({ data: { reply, audio } })
}))

voiceApi.post('/turn', limit, raw({ type: 'audio/wav', limit: maxClipSize, inflate: false }), useVoice(async (req, res, key, signal) => {
  if (!req.is('audio/wav')) throw new ApiError(415, 'Send an audio/wav recording.')
  const language = choice(req.query, 'language', Object.keys(voices)) as VoiceLanguage
  const pace = req.query.pace === undefined ? 'normal' : choice(req.query, 'pace', Object.keys(voicePaces)) as VoicePace
  const clip = checkClip(req.body)
  const wantsSchedule = req.query.schedule !== undefined
  const wantsFamily = req.query.familyId !== undefined || req.query.familyType !== undefined
  if ([wantsSchedule, wantsFamily, req.query.activity !== undefined, req.query.storyId !== undefined].filter(Boolean).length > 1) {
    throw new ApiError(400, 'Choose one voice context.')
  }
  if (wantsSchedule) {
    const mode = choice(req.query, 'schedule', ['routine', 'reminder']) as 'routine' | 'reminder'
    const clock = patientClock(res.locals.patient)
    const patient = res.locals.patientId
    const item = mode === 'reminder' ? await activeReminder(patient, clock, req.query) : undefined
    if (item && (!item.voice || item.state === 'done')) throw new ApiError(404, 'This spoken reminder is no longer available.')
    const question = await transcribe(clip, language, key, signal).catch(error => {
      if (error instanceof ApiError && error.status === 422) return ''
      throw error
    })
    const intent = scheduleIntent(question, language, mode)
    let state: 'done' | 'later' | undefined
    let reply: string = scheduleVoiceText(language, 'unclear')
    if (intent === 'today' || intent === 'next') {
      reply = await routineText(patient, patientClock(res.locals.patient), language, intent)
    } else if (item && intent && item.responseOptions.includes(intent)) {
      if (intent === 'repeat') reply = reminderText(item, language)
      else {
        const currentClock = patientClock(res.locals.patient)
        if (clock.date !== currentClock.date) throw new ApiError(409, 'The local day has changed. Refresh today’s reminders.')
        state = await saveReminderState(patient, currentClock, item.id, intent)
        reply = scheduleVoiceText(language, state)
      }
    }
    const audio = await synthesize(reply, language, pace, key, signal, 'mp3').catch(() => null)
    if (!res.destroyed) res.json({ data: { reply, audio, state } })
    return
  }
  if (wantsFamily) {
    const facts = await factsForVoice(res.locals.patientId, req.query)
    const question = await transcribe(clip, language, key, signal).catch(error => {
      if (error instanceof ApiError && error.status === 422) return ''
      throw error
    })
    const reply = await replyAboutFamily(question, facts, language, key, signal)
    const audio = await synthesize(reply, language, pace, key, signal).catch(() => null)
    if (!res.destroyed) res.json({ data: { reply, audio } })
    return
  }
  const activity = req.query.activity === undefined ? undefined : await getActivityPrompt({
    activity: req.query.activity, round: typeof req.query.round === 'string' && /^[01]$/.test(req.query.round) ? Number(req.query.round) : NaN,
  }, language, res.locals.patientId)
  let context: Parameters<typeof replyTo>[5] = activity
  if (req.query.storyId !== undefined) {
    const story = await storyForVoice(res.locals.patientId, req.query.storyId, req.query.edition === 'localized' ? language : undefined)
    if (story.language !== language) throw new ApiError(422, 'Story discussion requires the story language.')
    const sections = storySections(story.content)
    const section = integer({
      section: typeof req.query.section === 'string' && /^\d{1,3}$/.test(req.query.section) ? Number(req.query.section) : NaN,
    }, 'section', 0, sections.length - 1)
    context = { kind: 'story', prompt: sections[section], unclear: activityPrompts[language].unclear }
  }
  let transcript = ''
  try {
    transcript = await transcribe(clip, language, key, signal)
  } catch (error) {
    if (!(context && error instanceof ApiError && error.status === 422)) throw error
  }
  const preferredName = context ? '' : res.locals.patient.profile?.preferredName?.slice(0, 100) || ''
  const reply = transcript ? await replyTo(transcript, language, preferredName, key, signal, context) : context!.unclear
  const audio = await synthesize(reply, language, pace, key, signal).catch(() => null)
  if (res.destroyed) return
  if (context) {
    res.json({ data: { reply, audio } })
    return
  }
  const replay = sign({ user: res.locals.user.id, patient: res.locals.patientId, language, reply, expires: Date.now() + 10 * 60 * 1000 })
  res.json({ data: { transcript, reply, audio, replay } })
}))

voiceApi.post('/replay', limit, useVoice(async (req, res, key, signal) => {
  const body = object(req.body)
  const pace = choice(body, 'pace', Object.keys(voicePaces)) as VoicePace
  const value = replayGrant(body.replay, res.locals.user.id, res.locals.patientId)
  const audio = await synthesize(value.reply, value.language, pace, key, signal)
  if (!res.destroyed) res.json({ data: { audio } })
}))
