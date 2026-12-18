import mongoose from 'mongoose'
import { createApp } from './app.js'

const host = '127.0.0.1'
const port = Number(process.env.PORT ?? '3000')
const uri = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/skill-vault'

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be an integer between 1 and 65535.')
  process.exit(1)
}

const connection = mongoose.createConnection()
try {
  await connection.openUri(uri, { serverSelectionTimeoutMS: 5000 })
} catch {
  console.error('Could not connect to MongoDB. Check MONGODB_URI and ensure MongoDB is running.')
  process.exit(1)
}

const app = createApp(connection.db)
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
