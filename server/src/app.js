import { toNodeHandler } from 'better-auth/node'
import express from 'express'

export function createApp({ auth }) {
  const app = express()
  app.disable('x-powered-by')
  app.all('/api/auth/*splat', toNodeHandler(auth))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  return app
}
