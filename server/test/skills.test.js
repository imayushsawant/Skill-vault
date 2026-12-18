import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { mongodbAdapter } from '@better-auth/mongo-adapter'
import mongoose from 'mongoose'
import { createApp } from '../src/app.js'
import { createAuth } from '../src/auth.js'
import { createRepositoryModel } from '../src/models/repository.js'
import { createSkillModel } from '../src/models/skill.js'

const testUri = process.env.TEST_MONGODB_URI
const owner = { name: 'Test Owner', email: 'owner@example.test', password: 'test-owner-password' }
const judge = { name: 'Test Judge', email: 'judge@example.test', password: 'test-judge-password' }
const other = { name: 'Other User', email: 'other@example.test', password: 'test-other-password' }
const markdown = '\uFEFF---\r\nname: Fixture skill\r\ndescription: Fixture description\r\n---\r\n# Search for [literal]*\r\n  Preserve spaces. \r\n'
const repo = { githubId: '35001', fullName: 'example/skills', url: 'https://github.com/example/skills', defaultBranch: 'main' }
const sourceUrl = `${repo.url}/blob/main/SKILL.md`
const importedPaths = ['alpha/SKILL.md', 'beta/SKILL.md']
const github = {
  async scan() {
    return {
      repository: repo,
      commit: 'a'.repeat(40),
      files: importedPaths.map((path) => ({ path, sha: 'b'.repeat(40), size: Buffer.byteLength(markdown) })),
    }
  },
  async markdown() { return markdown },
}

function sessionCookies(headers) {
  return headers.getSetCookie().map((cookie) => cookie.split(';', 1)[0]).join('; ')
}

function requester(origin) {
  return async (method, path, status, { body, cookie } = {}) => {
    const headers = { origin }
    if (cookie) headers.cookie = cookie
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await fetch(`${origin}/api${path}`, { method, headers, body: JSON.stringify(body) })
    const data = response.status === 204 ? null : await response.json()
    assert.equal(response.status, status, `${method} ${path}: ${data?.error ?? data?.message ?? response.statusText}`)
    return { data, cookie: sessionCookies(response.headers) }
  }
}

test('skills and GitHub imports persist separately for the owner and judge', {
  skip: !testUri && 'Set TEST_MONGODB_URI to run with an isolated MongoDB database.',
  timeout: 60_000,
}, async () => {
  const connection = mongoose.createConnection()
  const server = createServer()
  try {
    await connection.openUri(testUri, { dbName: `skill_vault_test_${randomUUID().replaceAll('-', '')}`, serverSelectionTimeoutMS: 5000 })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')

    const origin = `http://127.0.0.1:${server.address().port}`
    const secret = randomBytes(32).toString('hex')
    const settings = { baseURL: origin, secret, ownerEmail: owner.email, judgeEmail: judge.email }
    const auth = createAuth(mongodbAdapter(connection.db), settings)
    const provisioner = createAuth(mongodbAdapter(connection.db), settings, { provisionAccount: true })
    const outsider = createAuth(mongodbAdapter(connection.db), { ...settings, ownerEmail: other.email }, { provisionAccount: true })
    const Skill = createSkillModel(connection)
    const Repository = createRepositoryModel(connection)
    await connection.db.collection('user').createIndex({ email: 1 }, { unique: true, name: 'user_email_uidx' })
    await Promise.all([Skill.init(), Repository.init()])
    await provisioner.api.signUpEmail({ body: owner })
    await provisioner.api.signUpEmail({ body: judge })
    await outsider.api.signUpEmail({ body: other })
    server.on('request', createApp({ auth, ownerEmail: owner.email, judgeEmail: judge.email, Skill, Repository, importSecret: secret, github }))
    const send = requester(origin)

    await send('GET', '/skills', 401)
    await send('POST', '/imports/github/scan', 401, { body: { repositoryUrl: repo.url } })
    const signIn = await send('POST', '/auth/sign-in/email', 200, { body: { email: owner.email, password: owner.password } })
    assert.ok(signIn.cookie)
    const cookie = signIn.cookie
    const { cookie: judgeCookie } = await send('POST', '/auth/sign-in/email', 200, { body: { email: judge.email, password: judge.password } })
    assert.ok(judgeCookie)

    const foreign = await outsider.api.signInEmail({ body: { email: other.email, password: other.password }, returnHeaders: true })
    const otherCookie = sessionCookies(foreign.headers)
    await send('GET', '/skills', 403, { cookie: otherCookie })
    const foreignSkill = await Skill.create({ ownerId: foreign.response.user.id, name: 'Private', markdown, category: 'Other', categoryKey: 'other' })
    await send('GET', `/skills/${foreignSkill.id}`, 404, { cookie })

    await send('POST', '/skills', 400, { cookie, body: { name: 'Invalid', category: 'Frontend', markdown, repositoryUrl: sourceUrl } })
    const { data: created } = await send('POST', '/skills', 201, { cookie, body: { name: 'Example', category: 'Frontend', markdown, sourceUrl, repositoryUrl: repo.url } })
    const { data: retrieved } = await send('GET', `/skills/${created.id}`, 200, { cookie })
    assert.equal(retrieved.markdown, markdown)
    assert.equal(retrieved.sourceUrl, sourceUrl)
    assert.equal(retrieved.repositoryUrl, repo.url)

    const { data: judgeLibrary } = await send('GET', '/skills', 200, { cookie: judgeCookie })
    assert.deepEqual(judgeLibrary, { skills: [], categories: [] })
    await send('GET', `/skills/${created.id}`, 404, { cookie: judgeCookie })
    await send('PATCH', `/skills/${created.id}`, 404, { cookie: judgeCookie, body: { name: 'Cross-account edit' } })
    await send('DELETE', `/skills/${created.id}`, 404, { cookie: judgeCookie })
    const { data: judgeSkill } = await send('POST', '/skills', 201, { cookie: judgeCookie, body: { name: 'Judge skill', category: 'Private', markdown } })
    await send('GET', `/skills/${judgeSkill.id}`, 404, { cookie })

    const another = await send('POST', '/skills', 201, { cookie, body: { name: 'Second', category: 'frontend', markdown: 'Different instructions', sourceUrl } })
    assert.equal(another.data.repositoryUrl, null)
    const details = await send('PATCH', `/skills/${created.id}`, 200, { cookie, body: { status: 'used', sourceUrl: null } })
    assert.equal(details.data.status, 'used')
    assert.equal(details.data.sourceUrl, null)
    assert.equal(details.data.repositoryUrl, repo.url)

    const filters = new URLSearchParams({ category: 'FrOnTeNd', status: 'used', q: '[literal]*' })
    const { data: list } = await send('GET', `/skills?${filters}`, 200, { cookie })
    assert.deepEqual(list.skills.map(({ id }) => id), [created.id])
    assert.equal(list.skills[0].markdown, undefined)
    assert.deepEqual(list.categories.map(({ value }) => value), ['frontend'])

    const { data: scan } = await send('POST', '/imports/github/scan', 200, { cookie, body: { repositoryUrl: repo.url } })
    assert.deepEqual(scan.files.map(({ path }) => path), importedPaths)
    const inputs = scan.files.map(({ token }) => ({ token }))
    const { data: preview } = await send('POST', '/imports/github/preview', 200, { cookie, body: inputs[0] })
    assert.equal(preview.name, 'Fixture skill')
    assert.equal(preview.description, 'Fixture description')
    assert.equal(preview.instructions, '# Search for [literal]*\r\n  Preserve spaces. \r\n')

    const { data: imported } = await send('POST', '/imports/github/save', 200, { cookie, body: { skills: inputs } })
    assert.deepEqual(imported.results.map(({ status }) => status), ['imported', 'imported'])
    const stored = await Skill.find({ repositoryPath: { $in: importedPaths } }).sort({ repositoryPath: 1 })
    assert.equal(stored.length, 2)
    assert.equal(await Repository.countDocuments(), 1)
    assert.equal(String(stored[0].repositoryId), String(stored[1].repositoryId))
    assert.equal(stored[0].markdown, markdown)
    assert.notEqual(stored[0].sourceUrl, stored[1].sourceUrl)
    await send('PATCH', `/skills/${stored[0].id}`, 200, { cookie, body: { name: 'My local edit' } })
    const { data: repeated } = await send('POST', '/imports/github/save', 200, { cookie, body: { skills: inputs } })
    assert.deepEqual(repeated.results.map(({ status }) => status), ['skipped', 'skipped'])
    assert.equal((await Skill.findById(stored[0].id)).name, 'My local edit')

    await send('POST', '/imports/github/preview', 400, { cookie: judgeCookie, body: inputs[0] })
    const { data: judgeScan } = await send('POST', '/imports/github/scan', 200, { cookie: judgeCookie, body: { repositoryUrl: repo.url } })
    assert.deepEqual(judgeScan.files.map(({ alreadySaved }) => alreadySaved), [false, false])
    const { data: judgeImport } = await send('POST', '/imports/github/save', 200, { cookie: judgeCookie, body: { skills: [{ token: judgeScan.files[0].token }] } })
    assert.equal(judgeImport.results[0].status, 'imported')
    assert.equal(await Repository.countDocuments(), 2)

    await send('DELETE', `/skills/${created.id}`, 204, { cookie })
    await send('GET', `/skills/${created.id}`, 404, { cookie })
    await send('POST', '/auth/sign-out', 200, { cookie, body: {} })
    await send('GET', '/skills', 401, { cookie })
  } finally {
    if (server.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    try {
      if (connection.readyState === 1) await connection.dropDatabase()
    } finally {
      await connection.close()
    }
  }
})
