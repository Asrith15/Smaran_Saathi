import { clearAgentSession } from './agent-session.ts'
import { createHash, randomBytes } from 'node:crypto'
import { compare, hash } from 'bcryptjs'
import { Router, type Request, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { ApiError, choice, invalid, object, text } from './api-validation.ts'
import { database } from './database.ts'

export type Staff = { id: string; name: string; email: string; role: 'admin' | 'caregiver'; active: boolean }
const lifetime = 8 * 60 * 60 * 1000
const secure = process.env.NODE_ENV === 'production' || process.env.AUTH_COOKIE_SECURE === 'true'
export const localEvaluation = process.env.NODE_ENV !== 'production' && process.env.EVALUATION_MODE === 'true'
const cookieName = secure ? '__Host-ss_session' : 'ss_session'
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, path: '/', secure }
const dummyHash = hash(randomBytes(32).toString('hex'), 12)

export function emailAddress(body: Record<string, unknown>) {
  const email = text(body, 'email', 254, true).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid('email')
  return email
}

export async function hashStaffPassword(value: unknown) {
  if (typeof value !== 'string' || value.length < 12 || Buffer.byteLength(value) > 72) {
    throw new ApiError(400, 'Use a password with at least 12 characters and at most 72 UTF-8 bytes.')
  }
  return hash(value, 12)
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex')

function sessionToken(req: Request) {
  const entry = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`))
  const token = entry?.slice(cookieName.length + 1)
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : undefined
}

async function currentStaff(req: Request) {
  const token = sessionToken(req)
  if (!token) return null
  const { rows: [user] } = await database.query<Staff>(`
    SELECT u.id, u.name, u.email, u.role, u.active FROM staff_sessions s
    JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active
  `, [token])
  return user ?? null
}

export function requireStaff(role?: Staff['role']): RequestHandler {
  return async (req, res, next) => {
    const user = await currentStaff(req)
    if (!user) throw new ApiError(401, 'Please sign in to continue.')
    if (role && user.role !== role) throw new ApiError(403, 'You do not have access to this workspace.')
    res.locals.user = user
    res.locals.sessionId = sessionToken(req)
    next()
  }
}

export const verifyOrigin: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const origin = req.get('Origin')
  const configured = process.env.AUTH_ORIGIN
  const local = origin && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)
    && origin === `http://${req.get('Host')}`
  if (configured ? origin !== configured : secure || !local) throw new ApiError(403, 'Request origin is not allowed.')
  next()
}

export const auth = Router()
auth.get('/demo-credentials', (_req, res) => {
  if (!localEvaluation) return res.json({ data: { enabled: false } })
  res.json({
    data: {
      enabled: true,
      admin: { email: 'admin@smaransaathi.demo', password: process.env.AUTH_DEMO_ADMIN_PASSWORD ?? 'Admin@123' },
      caregiver: { email: 'caregiver@smaransaathi.demo', password: process.env.AUTH_DEMO_CAREGIVER_PASSWORD ?? 'Caregiver@123' },
    },
  })
})

const limitLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many sign-in attempts. Please try again later.')),
})

auth.post('/login', limitLogin, async (req, res) => {
  const message = 'Email or password is incorrect for this workspace.'
  const body = object(req.body)
  if (typeof body.email !== 'string' || body.email.length > 254 ||
      typeof body.password !== 'string' || !body.password || Buffer.byteLength(body.password) > 72) {
    throw new ApiError(401, message)
  }
  if (!localEvaluation && ['admin@smaransaathi.demo', 'caregiver@smaransaathi.demo'].includes(body.email.trim().toLowerCase())) {
    throw new ApiError(401, message)
  }
  const role = choice(body, 'role', ['admin', 'caregiver'])
  const { rows: [user] } = await database.query<Staff & { password_hash: string | null }>(
    'SELECT id, name, email, role, active, password_hash FROM users WHERE lower(email)=$1 AND role=$2',
    [body.email.trim().toLowerCase(), role],
  )
  const valid = await compare(body.password, user?.password_hash ?? await dummyHash)
  if (!valid || !user?.active || !user.password_hash) throw new ApiError(401, message)

  const token = randomBytes(32).toString('hex')
  const expires = new Date(Date.now() + lifetime)
  const current = sessionToken(req)
  const { rowCount } = await database.query(`
    WITH account AS (SELECT id FROM users WHERE id=$2 AND active AND password_hash=$5 FOR UPDATE),
    purge AS (DELETE FROM staff_sessions WHERE expires_at<=now() OR token_hash=$4)
    INSERT INTO staff_sessions (token_hash, user_id, expires_at)
    SELECT $1,id,$3 FROM account
  `, [digest(token), user.id, expires, current ?? null, user.password_hash])
  if (!rowCount) throw new ApiError(401, message)

  if (current) clearAgentSession(current)
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime })
  const { password_hash: _password, ...profile } = user
  res.json({ data: profile })
})

auth.get('/session', requireStaff(), (_req, res) => res.json({ data: res.locals.user }))

auth.post('/logout', async (req, res) => {
  const token = sessionToken(req)
  if (token) {
    clearAgentSession(token)
    await database.query('DELETE FROM staff_sessions WHERE token_hash=$1', [token])
  }
  res.clearCookie(cookieName, cookieOptions).status(204).end()
})
