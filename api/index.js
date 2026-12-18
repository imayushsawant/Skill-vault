import { createConfiguredApp } from '../server/src/app.js'
import { readAuthSettings } from '../server/src/auth.js'
import { connectDatabase } from '../server/src/database.js'

let appPromise

async function initializeApp() {
  const settings = readAuthSettings()
  if (!process.env.MONGODB_URI?.trim()) {
    throw new Error('Set MONGODB_URI to the MongoDB connection URI.')
  }

  return createConfiguredApp(await connectDatabase(), settings)
}

export default async function handler(request, response) {
  const app = await (appPromise ??= initializeApp().catch((error) => {
    appPromise = undefined
    console.error(error.message)
    return null
  }))

  if (!app) {
    response.writeHead(503, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: 'The Skill Vault API is unavailable.' }))
    return
  }

  app(request, response)
}
