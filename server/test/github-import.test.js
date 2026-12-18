import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGitHubService, githubSourceUrl } from '../src/services/github.js'
import { describeSkillMarkdown } from '../src/services/skill-markdown.js'
import { scanRepositoryInput } from '../src/validation/import.js'

const repoUrl = 'https://github.com/example/skills'
const repoApi = '/repos/example/skills'
const commit = 'a'.repeat(40)
const root = 'b'.repeat(40)
const folder = 'c'.repeat(40)
const blob = 'd'.repeat(40)
const leaf = { type: 'blob', mode: '100644', sha: blob, size: 74 }
const repositoryInfo = { id: 123, private: false, full_name: 'example/skills', default_branch: 'release/main' }

function fixtureGitHub(routes) {
  return createGitHubService(async (url, options) => {
    assert.equal(url.origin, 'https://api.github.com')
    assert.equal(options.redirect, 'manual')
    const path = url.pathname + url.search
    assert.ok(routes.has(path), `Unexpected GitHub request ${path}`)
    return routes.get(path)
  })
}

function repositoryRoutes() {
  return new Map([
    [repoApi, Response.json(repositoryInfo)],
    [`${repoApi}/commits/release%2Fmain`, Response.json({ sha: commit, commit: { tree: { sha: root } } })],
  ])
}

test('a repository scan uses its default branch and matches regular SKILL.md files case-insensitively', async () => {
  const routes = repositoryRoutes()
  routes.set(`${repoApi}/git/trees/${root}?recursive=1`, Response.json({
    tree: [
      { ...leaf, path: 'SKILL.md' },
      { ...leaf, path: 'frontend/UI skill/Skill.md' },
      { ...leaf, path: 'docs/examples.md' },
      { ...leaf, path: 'links/SKILL.md', mode: '120000' },
    ],
    truncated: false,
  }))
  const result = await fixtureGitHub(routes).scan(repoUrl)

  assert.equal(result.repository.githubId, '123')
  assert.equal(result.repository.defaultBranch, 'release/main')
  assert.equal(result.commit, commit)
  assert.deepEqual(result.files.map(({ path }) => path), ['frontend/UI skill/Skill.md', 'SKILL.md'])
  assert.equal(githubSourceUrl(result.repository, commit, result.files[0].path),
    `${repoUrl}/blob/${commit}/frontend/UI%20skill/Skill.md`)
})

test('a truncated recursive scan walks each subtree and retains repeated paths', async () => {
  const routes = repositoryRoutes()
  routes.set(`${repoApi}/git/trees/${root}?recursive=1`, Response.json({ tree: [], truncated: true }))
  routes.set(`${repoApi}/git/trees/${root}`, Response.json({
    tree: ['first', 'second'].map((path) => ({ type: 'tree', path, sha: folder })),
    truncated: false,
  }))
  routes.set(`${repoApi}/git/trees/${folder}`, Response.json({ tree: [{ ...leaf, path: 'SKILL.md' }], truncated: false }))

  const result = await fixtureGitHub(routes).scan(repoUrl)
  assert.deepEqual(result.files.map(({ path }) => path), ['first/SKILL.md', 'second/SKILL.md'])
})

test('empty repository and unsafe redirects are handled explicitly', async () => {
  const routes = repositoryRoutes()
  routes.set(`${repoApi}/commits/release%2Fmain`, new Response(null, { status: 409 }))
  assert.deepEqual((await fixtureGitHub(routes).scan(repoUrl)).files, [])

  const redirected = new Map([[repoApi, Response.redirect('https://example.com/moved', 301)]])
  await assert.rejects(fixtureGitHub(redirected).scan(repoUrl), { status: 502, message: /unexpected redirect/ })
  assert.equal(scanRepositoryInput.safeParse({ repositoryUrl: 'https://github.com.example.com/a/b' }).success, false)
})

test('blob decoding preserves original Markdown while preview extracts metadata and instructions', async () => {
  const instructions = '# Do the task\r\n\r\nKeep this space. \r\n'
  const markdown = `\uFEFF---\r\nname: UI skill\r\ndescription: >-\r\n  Build a UI\r\n  for the library.\r\n---\r\n${instructions}`
  const routes = new Map([[`${repoApi}/git/blobs/${blob}`, Response.json({
    encoding: 'base64', content: Buffer.from(markdown, 'utf8').toString('base64'),
  })]])

  const result = await fixtureGitHub(routes).markdown({ fullName: 'example/skills' }, leaf)
  assert.equal(result, markdown)
  assert.deepEqual(describeSkillMarkdown(result, 'ui/SKILL.md', 'example/skills'), {
    name: 'UI skill',
    description: 'Build a UI for the library.',
    instructions,
    warnings: [],
  })
})

test('malformed or non-scalar metadata falls back to the skill directory', () => {
  const preview = describeSkillMarkdown('---\nname: [missing\n---\n# Instructions\n', 'ui/SKILL.md', 'example/skills')
  assert.equal(preview.name, 'ui')
  assert.equal(preview.description, '')
  assert.equal(preview.instructions, '# Instructions\n')
  assert.equal(preview.warnings.length, 1)

  const alias = describeSkillMarkdown('---\nother: &other Alias\nname: *other\n---\nText', 'SKILL.md', 'example/skills')
  assert.equal(alias.name, 'skills')
  assert.equal(alias.instructions, 'Text')
})
