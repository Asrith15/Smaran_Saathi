import express from 'express'
import { api, apiErrors } from './api.ts'
import { checkDatabase } from './database.ts'

export function createApiApp() {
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

  // Resource routers parse their own WAV and vendor JSON payloads.
  app.use('/api', express.json({ limit: '64kb' }), api)
  app.use(apiErrors)
  return app
}
