import express from 'express'
import { api, apiErrors } from './api.ts'
import { checkDatabase, database } from './database.ts'
import { startChangeListener, stopChangeListener } from './realtime.ts'

const host = process.env.SERVER_HOST ?? '127.0.0.1'
const port = Number(process.env.SERVER_PORT ?? '3001')
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('SERVER_PORT must be an integer from 1 to 65535.')
}
if (process.env.NODE_ENV === 'production') {
  const origin = process.env.AUTH_ORIGIN
  let validOrigin = false
  try {
    const parsed = new URL(origin ?? '')
    validOrigin = parsed.protocol === 'https:' && parsed.origin === origin
  } catch { /* Invalid origins are rejected by the production configuration check. */ }
  if (!process.env.POSTGRES_PASSWORD || process.env.POSTGRES_PASSWORD === 'local-demo-password-only' ||
      process.env.EVALUATION_MODE === 'true' || !validOrigin) {
    throw new Error('Production requires a non-demo PostgreSQL password, EVALUATION_MODE=false, and an exact HTTPS AUTH_ORIGIN.')
  }
}

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)

app.get('/api/health', async (_request, response) => {
  response.set('Cache-Control', 'no-store')
  try {
    await checkDatabase()
    response.status(200).json({ status: 'ok', database: 'connected' })
  } catch {
    response.status(503).json({ status: 'degraded', database: 'unavailable' })
  }
})

app.use('/api', express.json({
  limit: '64kb',
  type: request => !/^application\/vnd\.smaransaathi\./i.test(request.headers['content-type'] ?? ''),
}), api)
app.use(apiErrors)

const server = app.listen(port, host, () => {
  console.log(`SmaranSaathi API listening on ${host}:${port}`)
  startChangeListener()
})

function shutdown() {
  void stopChangeListener().catch(() => {
    console.error('Could not close the real-time database listener cleanly.')
    process.exitCode = 1
  })
  server.close(() => {
    void database.end().catch(() => {
      console.error('Could not close the database pool cleanly.')
      process.exitCode = 1
    })
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
