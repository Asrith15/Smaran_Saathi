import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { raw, Router, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { ApiError, choice, object } from './api-validation.ts'
import { checkClip, maxClipSize, replyTo, sarvamKey, synthesize, transcribe, voices, voicePaces, type VoiceLanguage, type VoicePace } from './sarvam-voice.ts'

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

voiceApi.get('/', (_req, res) => res.json({ data: { available: !!sarvamKey() } }))

voiceApi.post('/turn', limit, raw({ type: 'audio/wav', limit: maxClipSize, inflate: false }), useVoice(async (req, res, key, signal) => {
  if (!req.is('audio/wav')) throw new ApiError(415, 'Send an audio/wav recording.')
  const language = choice(req.query, 'language', Object.keys(voices)) as VoiceLanguage
  const pace = req.query.pace === undefined ? 'normal' : choice(req.query, 'pace', Object.keys(voicePaces)) as VoicePace
  const clip = checkClip(req.body)
  const transcript = await transcribe(clip, language, key, signal)
  const preferredName = res.locals.patient.profile?.preferredName?.slice(0, 100) || ''
  const reply = await replyTo(transcript, language, preferredName, key, signal)
  const replay = sign({ user: res.locals.user.id, patient: res.locals.patientId, language, reply, expires: Date.now() + 10 * 60 * 1000 })
  const audio = await synthesize(reply, language, pace, key, signal).catch(() => null)
  if (!res.destroyed) res.json({ data: { transcript, reply, audio, replay } })
}))

voiceApi.post('/replay', limit, useVoice(async (req, res, key, signal) => {
  const body = object(req.body)
  const pace = choice(body, 'pace', Object.keys(voicePaces)) as VoicePace
  const value = replayGrant(body.replay, res.locals.user.id, res.locals.patientId)
  const audio = await synthesize(value.reply, value.language, pace, key, signal)
  if (!res.destroyed) res.json({ data: { audio } })
}))
