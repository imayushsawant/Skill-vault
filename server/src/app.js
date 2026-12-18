import { fileURLToPath } from 'node:url'
import { toNodeHandler } from 'better-auth/node'
import express from 'express'
import { requireVaultAccount } from './auth.js'
import { createImportRouter } from './routes/imports.js'
import { createSkillRouter } from './routes/skills.js'

export function createApp({ auth, ownerEmail, judgeEmail, Skill, Repository, importSecret, github }) {
  const app = express()
  app.disable('x-powered-by')
  app.all('/api/auth/*splat', toNodeHandler(auth))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  const authorize = requireVaultAccount(auth, { ownerEmail, judgeEmail })
  app.use('/api/skills', createSkillRouter(Skill, authorize))
  app.use('/api/imports/github', createImportRouter({ Skill, Repository, authorize, secret: importSecret, github }))
  app.use('/api', (_request, response) => response.status(404).json({ error: 'API route not found.' }))
  app.use(express.static(fileURLToPath(new URL('../../dist/', import.meta.url))))

  return app
}
