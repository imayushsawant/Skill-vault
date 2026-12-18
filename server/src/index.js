import { mongodbAdapter } from '@better-auth/mongo-adapter'
import { createApp } from './app.js'
import { createAuth, readAuthSettings } from './auth.js'
import { connectDatabase } from './database.js'
import { createRepositoryModel } from './models/repository.js'
import { createSkillModel } from './models/skill.js'

const host = '127.0.0.1'
const port = Number(process.env.PORT ?? '3000')

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be an integer between 1 and 65535.')
  process.exit(1)
}

let connection
let settings
try {
  settings = readAuthSettings(port)
  connection = await connectDatabase()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}

const auth = createAuth(mongodbAdapter(connection.db), settings)
const app = createApp({
  auth,
  ownerEmail: settings.ownerEmail,
  judgeEmail: settings.judgeEmail,
  Skill: createSkillModel(connection),
  Repository: createRepositoryModel(connection),
  importSecret: settings.secret,
})
const server = app.listen(port, host, async (error) => {
  if (error) {
    console.error(`Could not listen on ${host}:${port} (${error.code}).`)
    process.exitCode = 1
    await closeDatabase()
    return
  }

  console.log(`Skill Vault API listening on http://${host}:${port}`)
})

async function closeDatabase() {
  try {
    await connection.close()
  } catch {
    console.error('Could not close the MongoDB connection cleanly.')
    process.exitCode = 1
  }
}

function shutDown() {
  server.close(closeDatabase)
}

process.once('SIGINT', shutDown)
process.once('SIGTERM', shutDown)
