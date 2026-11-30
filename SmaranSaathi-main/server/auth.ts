import { passkeyRouter } from './passkeys.ts'
import { agentConfig, configuredAgentProvider, type AgentTool } from './agent-provider.ts'
import { checkClip, maxClipSize, sarvamKey, transcribe } from './sarvam-voice.ts'
import { clearAgentSession } from './agent-session.ts'
import { createHash, randomBytes } from 'node:crypto'
import { compare, hash } from 'bcryptjs'
import { Router, raw, type Request, type RequestHandler, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { ApiError, choice, invalid, languages, object, text } from './api-validation.ts'
import { database } from './database.ts'

export type Staff = { interfaceLanguage?: string | null;
  id: string; name: string; email: string; role: 'admin' | 'caregiver'; active: boolean
  phone?: string; address?: string; imageVersion?: string | null; version?: number
}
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
    SELECT u.id, u.name, u.email, u.role, u.active, u.phone, u.address,
      u.image_version AS "imageVersion", u.profile_version AS version, u.interface_language AS "interfaceLanguage" FROM staff_sessions s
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
  // Allow setup-demo without origin check on initial deployment
  if (req.url.includes('/setup-demo')) return next()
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
      caregiver: { email: 'caregiver@smaransaathi.demo', password: process.env.AUTH_LOCAL_EVALUATOR_PASSWORD || process.env.AUTH_DEMO_CAREGIVER_PASSWORD || 'Caregiver@123' },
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

async function login(req: Request, res: Response, input: unknown, expectedId?: string, language?: string) {
  const message = 'Email or password is incorrect for this workspace.'
  const body = object(input)
  if (typeof body.email !== 'string' || body.email.length > 254 ||
      typeof body.password !== 'string' || !body.password || Buffer.byteLength(body.password) > 72) {
    throw new ApiError(401, message)
  }
  if (!localEvaluation && ['admin@smaransaathi.demo', 'caregiver@smaransaathi.demo'].includes(body.email.trim().toLowerCase())) {
    throw new ApiError(401, message)
  }
  const role = choice(body, 'role', ['admin', 'caregiver'])
  const { rows: [user] } = await database.query<Staff & { password_hash: string | null }>(
    'SELECT id, name, email, role, active, phone, address, image_version AS "imageVersion", profile_version AS version, interface_language AS "interfaceLanguage", password_hash FROM users WHERE lower(email)=$1 AND role=$2',
    [body.email.trim().toLowerCase(), role],
  )
  const valid = await compare(body.password, user?.password_hash ?? await dummyHash)
  if (!valid || !user?.active || !user.password_hash || (expectedId && user.id !== expectedId)) throw new ApiError(401, message)

  return issueSession(req, res, user, language)
}

async function issueSession(req: Request, res: Response, user: Staff & { password_hash: string | null }, language?: string) {
  if (!localEvaluation && ['admin@smaransaathi.demo', 'caregiver@smaransaathi.demo'].includes(user.email.toLowerCase())) {
    throw new ApiError(401, 'The demo account is unavailable.')
  }
  const token = randomBytes(32).toString('hex')
  const expires = new Date(Date.now() + lifetime)
  const current = sessionToken(req)
  const { rowCount } = await database.query(`
    WITH account AS (SELECT id FROM users WHERE id=$2 AND active AND password_hash IS NOT DISTINCT FROM $5 FOR UPDATE),
    purge AS (DELETE FROM staff_sessions WHERE expires_at<=now() OR token_hash=$4)
    INSERT INTO staff_sessions (token_hash, user_id, expires_at)
    SELECT $1,id,$3 FROM account
  `, [digest(token), user.id, expires, current ?? null, user.password_hash])
  if (!rowCount) throw new ApiError(401, 'The account could not be signed in.')

  if (current) clearAgentSession(current)
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime })
  const { id, name, email, role, active, phone, address, imageVersion, version, interfaceLanguage } = user
  const profile = { id, name, email, role, active, phone, address, imageVersion, version, interfaceLanguage }
  res.json({ data: language ? { ...profile, language } : profile })
}

auth.use('/passkeys', passkeyRouter(requireStaff('caregiver'), limitLogin, issueSession))

auth.post('/login', limitLogin, (req, res) => login(req, res, req.body))

const demoId = '10000000-0000-4000-8000-000000000002'
const demoEmail = 'caregiver@smaransaathi.demo'

function evaluationPassword(req: Request) {
  if (!localEvaluation || secure || process.env.AUTH_LOCAL_VOICE_EVALUATION !== 'true') return
  const origin = req.get('Origin')
  if (!origin || !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin) || origin !== `http://${req.get('Host')}`) return
  const password = process.env.AUTH_LOCAL_EVALUATOR_PASSWORD || process.env.AUTH_DEMO_CAREGIVER_PASSWORD
  if (password && Buffer.byteLength(password) <= 72) return password
}

const entryTool: AgentTool = {
  name: 'open_experience',
  description: 'Select a spoken language or open the role or local caregiver demo the user explicitly requests. Omit unspecified fields.',
  parametersJsonSchema: {
    type: 'object', additionalProperties: false,
    properties: { language: { type: 'string', enum: languages }, destination: { type: 'string', enum: ['caregiver', 'patient', 'admin', 'demo'] } },
  },
}
auth.post('/local-evaluation', (req, res) => {
  const password = evaluationPassword(req)
  res.json({ data: { voice: !!password && !agentConfig().issue && !!sarvamKey() } })
})
auth.post('/local-evaluation/login', limitLogin, (req, res) => {
  const password = evaluationPassword(req)
  if (!password) throw new ApiError(404, 'The local caregiver demo is unavailable.')
  return login(req, res, { email: demoEmail, password, role: 'caregiver' }, demoId)
})
auth.post('/local-evaluation/voice', limitLogin, raw({ type: 'audio/wav', limit: maxClipSize, inflate: false }), async (req, res) => {
  if (!evaluationPassword(req)) throw new ApiError(404, 'The local voice demo is unavailable.')
  const key = sarvamKey()
  if (!key || agentConfig().issue) throw new ApiError(503, 'Local voice entry is unavailable.')
  const controller = new AbortController()
  res.on('close', () => controller.abort())
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18000)])
  const utterance = await transcribe(checkClip(req.body), 'auto', key, signal)
  const step = await configuredAgentProvider().begin({
    utterance, tools: [entryTool], signal,
    prompt: (req.query.languageOnly === 'true' ? 'Only select a language, never choose a destination. ' : '') + 'Classify the request to select a language or open a role. If the user asks for the caregiver demo, select demo. Never ask for names, emails, passwords or other credentials. Do not return transcripts or free-form replies.',
  })
  const call = step.calls[0]
  if (step.calls.length !== 1 || call.name !== entryTool.name) {
    res.json({ data: {} })
    return
  }
  const args = object(call.args)
  if (Object.keys(args).some(field => field !== 'language' && field !== 'destination')) invalid('voice entry')
  const language = args.language === undefined ? undefined : choice(args, 'language', languages)
  const destination = req.query.languageOnly === 'true' || args.destination === undefined ? undefined : choice(args, 'destination', ['caregiver', 'patient', 'admin', 'demo'])
  if (destination === 'demo') {
    signal.throwIfAborted()
    return login(req, res, { email: demoEmail, password: evaluationPassword(req), role: 'caregiver' }, demoId, language)
  }
  res.json({ data: { language, destination } })
})

auth.get('/session', requireStaff(), (_req, res) => res.json({ data: res.locals.user }))

auth.put('/language', requireStaff(), async (req, res) => {
  const language = choice(object(req.body), 'language', languages)
  const updated = await database.query(
    'UPDATE users SET interface_language=$2 WHERE id=$1 AND active',
    [res.locals.user.id, language],
  )
  if (!updated.rowCount) throw new ApiError(401, 'Please sign in to continue.')
  res.status(204).end()
})

auth.post('/logout', async (req, res) => {
  const token = sessionToken(req)
  if (token) {
    clearAgentSession(token)
    await database.query('DELETE FROM staff_sessions WHERE token_hash=$1', [token])
  }
  res.clearCookie(cookieName, cookieOptions).status(204).end()
})

auth.post('/setup-demo', async (_req, res) => {
  // Allow demo setup on first deployment
  const adminPassword = process.env.AUTH_DEMO_ADMIN_PASSWORD
  const caregiverPassword = process.env.AUTH_DEMO_CAREGIVER_PASSWORD
  if (!adminPassword || !caregiverPassword) {
    throw new ApiError(500, 'Demo passwords not configured.')
  }
  if (Buffer.byteLength(adminPassword) > 72 || Buffer.byteLength(caregiverPassword) > 72) {
    throw new ApiError(500, 'Demo passwords exceed 72 UTF-8 bytes.')
  }
  const [admin, caregiver] = await Promise.all([hash(adminPassword, 12), hash(caregiverPassword, 12)])
  const result = await database.query(`
    UPDATE users SET password_hash = CASE role WHEN 'admin' THEN $1 ELSE $2 END
    WHERE ((id='10000000-0000-4000-8000-000000000001' AND role='admin')
      OR (id='10000000-0000-4000-8000-000000000002' AND role='caregiver'))
      AND password_hash IS NULL
  `, [admin, caregiver])
  res.json({ data: { configured: result.rowCount } })
})
