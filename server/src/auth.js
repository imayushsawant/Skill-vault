import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { fromNodeHeaders } from 'better-auth/node'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function readAuthSettings(port) {
  const secret = process.env.BETTER_AUTH_SECRET?.trim()
  const ownerEmail = process.env.SKILL_VAULT_OWNER_EMAIL?.trim().toLowerCase()
  const judgeEmail = process.env.SKILL_VAULT_JUDGE_EMAIL?.trim().toLowerCase() || undefined
  const baseURL = process.env.BETTER_AUTH_URL ?? (port === undefined ? '' : `http://127.0.0.1:${port}`)

  if (!secret || secret.length < 32) {
    throw new Error('Set BETTER_AUTH_SECRET to a random value of at least 32 characters.')
  }
  if (!ownerEmail || !emailPattern.test(ownerEmail)) {
    throw new Error('Set SKILL_VAULT_OWNER_EMAIL to the owner’s email address.')
  }
  if (judgeEmail && (!emailPattern.test(judgeEmail) || judgeEmail === ownerEmail)) {
    throw new Error('Set SKILL_VAULT_JUDGE_EMAIL to a valid email address distinct from the owner’s email.')
  }
  const origin = URL.parse(baseURL)
  if (!origin || !['http:', 'https:'].includes(origin.protocol) || origin.origin !== baseURL.replace(/\/$/, '')) {
    throw new Error('Set BETTER_AUTH_URL to the app origin, for example http://127.0.0.1:3000.')
  }

  return { baseURL: origin.origin, secret, ownerEmail, judgeEmail }
}

function isVaultAccount(settings, email) {
  if (typeof email !== 'string') return false
  const normalizedEmail = email.toLowerCase()
  return normalizedEmail === settings.ownerEmail || normalizedEmail === settings.judgeEmail
}

export function createAuth(database, settings, { provisionAccount = false } = {}) {
  const { baseURL, secret } = settings

  return betterAuth({
    appName: 'Skill Vault',
    baseURL,
    secret,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: !provisionAccount,
      autoSignIn: false,
    },
    advanced: { cookiePrefix: 'skill-vault' },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (context.path !== '/sign-in/email') return
        if (!isVaultAccount(settings, context.body?.email)) {
          throw new APIError('UNAUTHORIZED', { message: 'Invalid email or password.' })
        }
      }),
      after: createAuthMiddleware(async (context) => {
        if (context.path !== '/get-session' || !context.request) return
        const session = context.context.returned
        if (session?.user && !isVaultAccount(settings, session.user.email)) {
          return context.json(null)
        }
      }),
    },
  })
}

export function requireVaultAccount(auth, settings) {
  return async (request, response, next) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
    if (!session) {
      return response.status(401).json({ error: 'Sign in to access Skill Vault.' })
    }
    if (!isVaultAccount(settings, session.user.email)) {
      return response.status(403).json({ error: 'This account does not have access to Skill Vault.' })
    }
    const expectedAccount = request.headers['x-skill-vault-account']
    if (expectedAccount !== undefined && expectedAccount !== session.user.id) {
      return response.status(409).json({ error: 'The signed-in account changed. Reopen your vault and try again.' })
    }
    response.locals.ownerId = session.user.id
    next()
  }
}
