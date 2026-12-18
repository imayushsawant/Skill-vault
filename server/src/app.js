import { toNodeHandler } from 'better-auth/node'
import express from 'express'
import { requireOwner } from './auth.js'
import { createImportRouter } from './routes/imports.js'
import { createSkillRouter } from './routes/skills.js'

export function createApp({ auth, ownerEmail, Skill, Repository, importSecret }) {
  const app = express()
  app.disable('x-powered-by')
  app.all('/api/auth/*splat', toNodeHandler(auth))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  const authorize = requireOwner(auth, ownerEmail)
  app.use('/api/skills', createSkillRouter(Skill, authorize))
  app.use('/api/imports/github', createImportRouter({ Skill, Repository, authorize, secret: importSecret }))

  return app
}
