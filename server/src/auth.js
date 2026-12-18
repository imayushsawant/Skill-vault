import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { fromNodeHeaders } from 'better-auth/node'

export function readAuthSettings(port) {
  const secret = process.env.BETTER_AUTH_SECRET?.trim()
  const ownerEmail = process.env.SKILL_VAULT_OWNER_EMAIL?.trim().toLowerCase()
  const baseURL = process.env.BETTER_AUTH_URL ?? `http://127.0.0.1:${port}`

  if (!secret || secret.length < 32) {
    throw new Error('Set BETTER_AUTH_SECRET to a random value of at least 32 characters.')
  }
  if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    throw new Error('Set SKILL_VAULT_OWNER_EMAIL to the owner’s email address.')
  }
  const origin = URL.parse(baseURL)
  if (!origin || !['http:', 'https:'].includes(origin.protocol) || origin.origin !== baseURL.replace(/\/$/, '')) {
    throw new Error('Set BETTER_AUTH_URL to the app origin, for example http://127.0.0.1:3000.')
  }

  return { baseURL: origin.origin, secret, ownerEmail }
}

export function createAuth(database, settings, { provisionOwner = false } = {}) {
  const { baseURL, secret, ownerEmail } = settings

  return betterAuth({
    appName: 'Skill Vault',
    baseURL,
    secret,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: !provisionOwner,
      autoSignIn: false,
    },
    advanced: { cookiePrefix: 'skill-vault' },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (context.path !== '/sign-in/email') return
        const email = context.body?.email
        if (typeof email !== 'string' || email.toLowerCase() !== ownerEmail) {
          throw new APIError('UNAUTHORIZED', { message: 'Invalid email or password.' })
        }
      }),
    },
  })
}

export function requireOwner(auth, ownerEmail) {
  return async (request, response, next) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
    if (!session) {
      return response.status(401).json({ error: 'Sign in to access Skill Vault.' })
    }
    if (session.user.email.toLowerCase() !== ownerEmail) {
      return response.status(403).json({ error: 'This account does not own the vault.' })
    }
    response.locals.ownerId = session.user.id
    next()
  }
}
