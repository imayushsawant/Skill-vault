import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { mongodbAdapter } from '@better-auth/mongo-adapter'
import { createAuth, readAuthSettings } from './auth.js'
import { connectDatabase } from './database.js'

async function promptForPassword() {
  if (!process.stdin.isTTY) {
    throw new Error('Run owner setup in an interactive terminal.')
  }

  const hiddenOutput = new Writable({ write(_chunk, _encoding, done) { done() } })
  const terminal = createInterface({ input: process.stdin, output: hiddenOutput, terminal: true })
  const controller = new AbortController()
  terminal.once('SIGINT', () => controller.abort())

  try {
    process.stdout.write('Owner password (at least 8 characters): ')
    const password = await terminal.question('', { signal: controller.signal })
    process.stdout.write('\nConfirm owner password: ')
    const confirmation = await terminal.question('', { signal: controller.signal })
    if (password !== confirmation) throw new Error('The passwords did not match.')
    if (password.length < 8 || password.length > 128) {
      throw new Error('Use an owner password between 8 and 128 characters.')
    }
    return password
  } finally {
    terminal.close()
    process.stdout.write('\n')
  }
}

async function setupOwner() {
  const settings = readAuthSettings(Number(process.env.PORT ?? '3000'))
  const connection = await connectDatabase()

  try {
    const users = connection.db.collection('user')
    await users.createIndex({ email: 1 }, { unique: true, name: 'user_email_uidx' })
    if (await users.findOne({ email: settings.ownerEmail }, { projection: { _id: 1 } })) {
      console.log('The configured owner account already exists.')
      return
    }

    const password = await promptForPassword()
    const auth = createAuth(mongodbAdapter(connection.db), settings, { provisionOwner: true })
    await auth.api.signUpEmail({ body: { name: 'Owner', email: settings.ownerEmail, password } })
    console.log('Owner account created. Sign in through the Skill Vault app.')
  } finally {
    await connection.close()
  }
}

try {
  await setupOwner()
} catch (error) {
  console.error(error.name === 'AbortError' ? 'Owner setup canceled.' : 'Owner setup failed. Check the auth settings, database access, and password requirements.')
  process.exitCode = 1
}
