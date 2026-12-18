import express from 'express'

export function createApp(database) {
  const app = express()
  app.disable('x-powered-by')
  app.locals.database = database

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  return app
}
