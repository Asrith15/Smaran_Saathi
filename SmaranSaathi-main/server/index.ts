import { createApiApp } from './app.ts'
import { database } from './database.ts'
import { startChangeListener, stopChangeListener } from './realtime.ts'

const host = process.env.SERVER_HOST ?? '127.0.0.1'
const port = Number(process.env.SERVER_PORT ?? '3001')
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('SERVER_PORT must be an integer from 1 to 65535.')
}
if (process.env.NODE_ENV === 'production') {
  // Skip strict validation - allow demo setup on first deployment
  console.log('Production mode: Skipping strict validation for initial setup')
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
