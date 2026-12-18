import assert from 'node:assert/strict'
import { test } from 'node:test'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { createAuth, requireVaultAccount } from '../src/auth.js'

test('the owner and judge have independent sessions while browser sign-up stays disabled', async () => {
  const database = memoryAdapter({ user: [], account: [], session: [], verification: [] })
  const settings = {
    baseURL: 'http://127.0.0.1:3000',
    ownerEmail: 'owner@example.test',
    secret: 'skill-vault-test-only-signing-secret-abc123',
  }
  const credentials = { email: settings.ownerEmail, password: 'owner-test-password' }
  const newOwner = { ...credentials, name: 'Owner' }
  const judge = { name: 'Judge', email: 'judge@example.test', password: 'judge-test-password' }
  const withJudge = { ...settings, judgeEmail: judge.email }
  const ownerOnly = createAuth(database, settings)
  const auth = createAuth(database, withJudge)
  const ownerSetup = createAuth(database, settings, { provisionAccount: true })
  const judgeSetup = createAuth(database, withJudge, { provisionAccount: true })

  function post(path, body, cookie) {
    const headers = new Headers({ origin: settings.baseURL, 'content-type': 'application/json' })
    if (cookie) headers.set('cookie', cookie)
    return auth.handler(new Request(`${settings.baseURL}/api/auth${path}`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }))
  }

  const registration = await post('/sign-up/email', judge)
  assert.equal(registration.ok, false)
  const existingOwner = await ownerSetup.api.signUpEmail({ body: newOwner })
  await judgeSetup.api.signUpEmail({ body: judge })
  await assert.rejects(ownerOnly.api.signInEmail({ body: judge }), { status: 'UNAUTHORIZED' })

  const invalid = await post('/sign-in/email', { ...credentials, password: 'wrong-password' })
  assert.equal(invalid.status, 401)
  const signIn = await post('/sign-in/email', credentials)
  assert.equal(signIn.status, 200)
  const cookie = signIn.headers.getSetCookie().map((value) => value.split(';', 1)[0]).join('; ')
  assert.ok(cookie)
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) })
  assert.equal(session?.user.email, settings.ownerEmail)
  assert.equal(session?.user.id, existingOwner.user.id)

  const judgeSignIn = await post('/sign-in/email', { email: judge.email.toUpperCase(), password: judge.password })
  assert.equal(judgeSignIn.status, 200)
  const judgeCookie = judgeSignIn.headers.getSetCookie().map((value) => value.split(';', 1)[0]).join('; ')
  const judgeSession = await auth.api.getSession({ headers: new Headers({ cookie: judgeCookie }) })
  assert.equal(judgeSession?.user.email, judge.email)
  assert.notEqual(judgeSession?.user.id, session?.user.id)

  const response = {
    locals: {},
    status(code) { this.statusCode = code; return this },
    json() {},
  }
  let allowed = false
  await requireVaultAccount(auth, withJudge)({ headers: { cookie: judgeCookie } }, response, () => { allowed = true })
  assert.equal(allowed, true)
  assert.equal(response.locals.ownerId, judgeSession.user.id)

  allowed = false
  await requireVaultAccount(auth, withJudge)({ headers: { cookie: judgeCookie, 'x-skill-vault-account': session.user.id } }, response, () => { allowed = true })
  assert.equal(allowed, false)
  assert.equal(response.statusCode, 409)

  const revoked = await ownerOnly.handler(new Request(`${settings.baseURL}/api/auth/get-session`, { headers: { cookie: judgeCookie } }))
  assert.equal(revoked.status, 200)
  assert.equal(await revoked.json(), null)
  assert.equal((await ownerOnly.api.getSession({ headers: new Headers({ cookie }) }))?.user.id, session.user.id)
  await requireVaultAccount(ownerOnly, settings)({ headers: { cookie: judgeCookie } }, response, () => { allowed = true })
  assert.equal(allowed, false)
  assert.equal(response.statusCode, 403)

  const signOut = await post('/sign-out', {}, cookie)
  assert.equal(signOut.status, 200)
  assert.equal(await auth.api.getSession({ headers: new Headers({ cookie }) }), null)
  assert.equal((await auth.api.getSession({ headers: new Headers({ cookie: judgeCookie }) }))?.user.id, judgeSession.user.id)
})
