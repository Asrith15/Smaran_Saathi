import { createApiApp } from './app.ts'
import { database } from './database.ts'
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
  
  // Log which conditions are failing for debugging
  const hasPassword = !!process.env.POSTGRES_PASSWORD && process.env.POSTGRES_PASSWORD !== 'local-demo-password-only'
  const isEvalOff = process.env.EVALUATION_MODE !== 'true'
  const hasOrigin = validOrigin
  
  console.log(`Production validation: password=${hasPassword}, evalMode=${isEvalOff}, origin=${hasOrigin}`)
  console.log(`  POSTGRES_PASSWORD set: ${!!process.env.POSTGRES_PASSWORD}`)
  console.log(`  EVALUATION_MODE: ${process.env.EVALUATION_MODE}`)
  console.log(`  AUTH_ORIGIN: ${process.env.AUTH_ORIGIN}`)
  
  if (!hasPassword || !isEvalOff || !hasOrigin) {
    throw new Error('Production requires a non-demo PostgreSQL password, EVALUATION_MODE=false, and an exact HTTPS AUTH_ORIGIN.')
  }
}

const app = createApiApp()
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
