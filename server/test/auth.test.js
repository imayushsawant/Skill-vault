import assert from 'node:assert/strict'
import { test } from 'node:test'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { createAuth } from '../src/auth.js'

test('the local owner can sign in and out while browser sign-up stays disabled', async () => {
  const database = memoryAdapter({ user: [], account: [], session: [], verification: [] })
  const settings = {
    baseURL: 'http://127.0.0.1:3000',
    ownerEmail: 'owner@example.test',
    secret: 'skill-vault-test-only-signing-secret-abc123',
  }
  const credentials = { email: settings.ownerEmail, password: 'owner-test-password' }
  const newOwner = { ...credentials, name: 'Owner' }
  const auth = createAuth(database, settings)
  const provisioner = createAuth(database, settings, { provisionOwner: true })

  function post(path, body, cookie) {
    const headers = new Headers({ origin: settings.baseURL, 'content-type': 'application/json' })
    if (cookie) headers.set('cookie', cookie)
    return auth.handler(new Request(`${settings.baseURL}/api/auth${path}`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }))
  }

  const registration = await post('/sign-up/email', newOwner)
  assert.equal(registration.ok, false)
  await provisioner.api.signUpEmail({ body: newOwner })

  const invalid = await post('/sign-in/email', { ...credentials, password: 'wrong-password' })
  assert.equal(invalid.status, 401)
  const signIn = await post('/sign-in/email', credentials)
  assert.equal(signIn.status, 200)
  const cookie = signIn.headers.getSetCookie().map((value) => value.split(';', 1)[0]).join('; ')
  assert.ok(cookie)
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) })
  assert.equal(session?.user.email, settings.ownerEmail)

  const signOut = await post('/sign-out', {}, cookie)
  assert.equal(signOut.status, 200)
  assert.equal(await auth.api.getSession({ headers: new Headers({ cookie }) }), null)
})
