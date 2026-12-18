import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { mongodbAdapter } from '@better-auth/mongo-adapter'
import { createAuth, readAuthSettings } from './auth.js'
import { connectDatabase } from './database.js'

class SetupError extends Error {}

async function promptForPassword(accountName) {
  if (!process.stdin.isTTY) {
    throw new SetupError('Run account setup in an interactive terminal.')
  }

  const hiddenOutput = new Writable({ write(_chunk, _encoding, done) { done() } })
  const terminal = createInterface({ input: process.stdin, output: hiddenOutput, terminal: true })
  const controller = new AbortController()
  terminal.once('SIGINT', () => controller.abort())

  try {
    process.stdout.write(`${accountName} password (at least 8 characters): `)
    const password = await terminal.question('', { signal: controller.signal })
    process.stdout.write('\nConfirm password: ')
    const confirmation = await terminal.question('', { signal: controller.signal })
    if (password !== confirmation) throw new SetupError('The passwords did not match.')
    if (password.length < 8 || password.length > 128) {
      throw new SetupError('Use a password between 8 and 128 characters.')
    }
    return password
  } finally {
    terminal.close()
    process.stdout.write('\n')
  }
}

const setupJudge = process.argv[2] === '--judge'
const accountName = setupJudge ? 'Judge' : 'Owner'

async function setupAccount() {
  const settings = readAuthSettings(Number(process.env.PORT ?? '3000'))
  const email = setupJudge ? settings.judgeEmail : settings.ownerEmail
  if (!email) {
    console.error('Set SKILL_VAULT_JUDGE_EMAIL before running judge setup.')
    process.exitCode = 1
    return
  }
  const connection = await connectDatabase()

  try {
    const users = connection.db.collection('user')
    const accounts = connection.db.collection('account')
    async function findConfiguredUser() {
      const user = await users.findOne({ email }, { projection: { _id: 1 } })
      if (user && !await accounts.findOne({
        userId: user._id,
        providerId: 'credential',
        password: { $type: 'string', $ne: '' },
      }, { projection: { _id: 1 } })) {
        throw new SetupError('The configured account exists without a password credential.')
      }
      return user
    }

    await users.createIndex({ email: 1 }, { unique: true, name: 'user_email_uidx' })
    if (await findConfiguredUser()) {
      console.log(`The configured ${accountName.toLowerCase()} account already exists.`)
      return
    }

    const password = await promptForPassword(accountName)
    const auth = createAuth(mongodbAdapter(connection.db), settings, { provisionAccount: true })
    const result = await auth.api.signUpEmail({ body: { name: accountName, email, password } })
    const user = await findConfiguredUser()
    if (!user) throw new SetupError('The configured account could not be verified.')
    if (String(user._id) === result.user.id) {
      console.log(`${accountName} account created. Sign in through the Skill Vault app.`)
    } else {
      console.log(`The configured ${accountName.toLowerCase()} account already exists.`)
    }
  } finally {
    await connection.close()
  }
}

try {
  await setupAccount()
} catch (error) {
  if (error.name === 'AbortError') {
    console.error(`${accountName} setup canceled.`)
  } else {
    const detail = error instanceof SetupError ? error.message : 'Check the auth settings, database access, and password requirements.'
    console.error(`${accountName} setup failed. ${detail}`)
  }
  process.exitCode = 1
}
