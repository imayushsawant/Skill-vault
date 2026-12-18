import { fileURLToPath } from 'node:url'
import { mongodbAdapter } from '@better-auth/mongo-adapter'
import { toNodeHandler } from 'better-auth/node'
import express from 'express'
import { createAuth, requireVaultAccount } from './auth.js'
import { createRepositoryModel } from './models/repository.js'
import { createSkillModel } from './models/skill.js'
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

export function createConfiguredApp(connection, settings) {
  return createApp({
    auth: createAuth(mongodbAdapter(connection.db), settings),
    ownerEmail: settings.ownerEmail,
    judgeEmail: settings.judgeEmail,
    Skill: createSkillModel(connection),
    Repository: createRepositoryModel(connection),
    importSecret: settings.secret,
  })
}
