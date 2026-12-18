import { MongoClient } from 'mongodb'
import { createApp } from './app.js'

const host = '127.0.0.1'
const port = Number(process.env.PORT ?? '3000')
const uri = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/skill-vault'

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be an integer between 1 and 65535.')
  process.exit(1)
}

let client
try {
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
} catch {
  console.error('MONGODB_URI must be a valid MongoDB connection string.')
  process.exit(1)
}

const app = createApp(client.db())
const server = app.listen(port, host, (error) => {
  if (error) {
    console.error(`Could not listen on ${host}:${port} (${error.code}).`)
    process.exitCode = 1
    return
  }

  console.log(`Skill Vault API listening on http://${host}:${port}`)
})

function shutDown() {
  server.close(async () => {
    try {
      await client.close()
    } catch {
      console.error('Could not close the MongoDB client cleanly.')
      process.exitCode = 1
    }
  })
}

process.once('SIGINT', shutDown)
process.once('SIGTERM', shutDown)
