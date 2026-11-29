import { randomUUID } from 'node:crypto'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { ApiError, object, uuid } from './api-validation.ts'
import { database } from './database.ts'
import type { Staff } from './auth.ts'

type Account = Staff & { password_hash: string | null }
type Challenge = { value: string; origin: string; enrollmentSession?: string; expires: number }
const challenges = new Map<string, Challenge>()

function scope(req: Request) {
  const value = req.get('Origin')
  if (!value) throw new ApiError(403, 'Passkey origin unavailable.')
  const url = new URL(value)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new ApiError(400, 'Open the app on localhost or HTTPS to use a passkey.')
  }
  return { origin: url.origin, rpID: url.hostname }
}

function remember(value: string, origin: string, enrollmentSession?: string) {
  const now = Date.now()
  for (const [id, challenge] of challenges) if (challenge.expires <= now) challenges.delete(id)
  if (challenges.size >= 300) throw new ApiError(429, 'Passkey service is busy. Try again in a moment.')
  const id = randomUUID()
  challenges.set(id, { value, origin, enrollmentSession, expires: now + 120_000 })
  return id
}

function consume(body: Record<string, unknown>, origin: string, enrollmentSession?: string) {
  const id = uuid(body.id, 'passkey request')
  const challenge = challenges.get(id)
  if (!challenge || challenge.expires <= Date.now() || challenge.origin !== origin ||
      challenge.enrollmentSession !== enrollmentSession) {
    throw new ApiError(401, 'The passkey request expired or is invalid. Please try again.')
  }
  challenges.delete(id)
  return challenge.value
}

export function passkeyRouter(requireCaregiver: RequestHandler, limit: RequestHandler,
  issue: (req: Request, res: Response, user: Account) => Promise<void>) {
  const router = Router()
  router.post('/enroll', limit, requireCaregiver, async (req, res) => {
    const { rpID, origin } = scope(req)
    const { id, email, name } = res.locals.user as Staff
    const recent = await database.query("SELECT 1 FROM staff_sessions WHERE token_hash=$1 AND created_at > now() - interval '5 minutes'", [res.locals.sessionId])
    if (!recent.rowCount) throw new ApiError(403, 'Sign in again before adding a passkey.')
    const { rows } = await database.query<{ id: string }>('SELECT id FROM caregiver_passkeys WHERE user_id=$1', [id])
    const options = await generateRegistrationOptions({
      rpName: 'SmaranSaathi', rpID, userID: new TextEncoder().encode(id), userName: email, userDisplayName: name,
      attestationType: 'none', excludeCredentials: rows,
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    })
    res.json({ data: { id: remember(options.challenge, origin, res.locals.sessionId), options } })
  })
  router.post('/enroll/finish', limit, requireCaregiver, async (req, res) => {
    const { rpID, origin } = scope(req)
    const body = object(req.body)
    const challenge = consume(body, origin, res.locals.sessionId)
    const response = body.response as RegistrationResponseJSON
    const checked = await verifyRegistrationResponse({
      response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    }).catch(() => undefined)
    if (!checked?.verified) throw new ApiError(400, 'The device could not create a verified passkey.')
    const { id, publicKey, counter } = checked.registrationInfo.credential
    const client = await database.connect()
    try {
      await client.query('BEGIN')
      const userId = res.locals.user.id
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])
      const result = await client.query(`
        INSERT INTO caregiver_passkeys(id,user_id,public_key,counter)
        SELECT $1,u.id,$3,$4 FROM users u JOIN staff_sessions s ON s.user_id=u.id
        WHERE u.id=$2 AND u.role='caregiver' AND u.active AND s.token_hash=$5
          AND s.created_at > now() - interval '5 minutes' AND s.expires_at>now()
        ON CONFLICT DO NOTHING
      `, [id, userId, Buffer.from(publicKey), counter, res.locals.sessionId])
      if (!result.rowCount) throw new ApiError(409, 'Passkey could not be saved. Sign in again or choose a different passkey.')
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    res.status(204).end()
  })
  router.post('/sign-in', limit, async (req, res) => {
    const { rpID, origin } = scope(req)
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' })
    res.json({ data: { id: remember(options.challenge, origin), options } })
  })
  router.post('/sign-in/finish', limit, async (req, res) => {
    const { rpID, origin } = scope(req)
    const body = object(req.body)
    const challenge = consume(body, origin)
    const response = body.response as AuthenticationResponseJSON | undefined
    const denied = () => new ApiError(401, 'This passkey could not sign in. Use a different passkey or the sign-in form.')
    if (typeof response?.id !== 'string' || !/^[A-Za-z0-9_-]{1,1024}$/.test(response.id)) throw denied()
    const { rows: [record] } = await database.query<Account & { public_key: Buffer; counter: string }>(`
      SELECT u.id,u.name,u.email,u.role,u.active,u.password_hash,u.interface_language AS "interfaceLanguage",k.public_key,k.counter
      FROM caregiver_passkeys k JOIN users u ON u.id=k.user_id
      WHERE k.id=$1 AND u.role='caregiver' AND u.active
    `, [response.id])
    if (!record) throw denied()
    const checked = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: response.id, publicKey: Uint8Array.from(record.public_key), counter: Number(record.counter) },
    }).catch(() => undefined)
    if (!checked?.verified) throw denied()
    const updated = await database.query('UPDATE caregiver_passkeys SET counter=$3 WHERE id=$1 AND counter=$2', [
      response.id, record.counter, checked.authenticationInfo.newCounter,
    ])
    if (!updated.rowCount) throw denied()
    await issue(req, res, record)
  })
  return router
}
