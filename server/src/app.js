import { toNodeHandler } from 'better-auth/node'
import express from 'express'
import { requireOwner } from './auth.js'
import { createSkillRouter } from './routes/skills.js'

export function createApp({ auth, ownerEmail, Skill }) {
  const app = express()
  app.disable('x-powered-by')
  app.all('/api/auth/*splat', toNodeHandler(auth))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  app.use('/api/skills', createSkillRouter(Skill, requireOwner(auth, ownerEmail)))

  return app
}
