import { createHmac, timingSafeEqual } from 'node:crypto'
import express from 'express'
import { createGitHubService, GitHubImportError, githubSourceUrl } from '../services/github.js'
import { describeSkillMarkdown } from '../services/skill-markdown.js'
import { previewImportInput, saveImportsInput, scanRepositoryInput } from '../validation/import.js'
import { readInput } from '../validation/request.js'
import { createSkillInput, maxMarkdownBytes } from '../validation/skill.js'

const tokenLifetime = 30 * 60 * 1000

function signToken(secret, payload) {
  return createHmac('sha256', secret).update(`github-import:${payload}`).digest('base64url')
}

function fileToken(secret, claim) {
  const payload = Buffer.from(JSON.stringify(claim)).toString('base64url')
  return `${payload}.${signToken(secret, payload)}`
}

function readToken(secret, token, ownerId) {
  const [payload, signature, ...extra] = token.split('.')
  const expected = Buffer.from(signToken(secret, payload))
  const received = Buffer.from(signature ?? '')
  const invalid = () => new GitHubImportError(400, 'This selection is no longer valid. Scan the repository again.')
  if (extra.length || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw invalid()
  }

  const claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  if (claim.ownerId !== ownerId || claim.expiresAt <= Date.now()) throw invalid()
  return claim
}

async function findOrCreateRepository(Repository, ownerId, repository) {
  const filter = { ownerId, githubId: repository.githubId }
  const update = { $set: { fullName: repository.fullName, url: repository.url, defaultBranch: repository.defaultBranch } }
  try {
    return await Repository.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after' })
  } catch (error) {
    if (error.code !== 11000) throw error
    return Repository.findOneAndUpdate(filter, update, { returnDocument: 'after' })
  }
}

export function createImportRouter({ Skill, Repository, authorize, secret, github = createGitHubService() }) {
  const router = express.Router()

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  }, authorize, express.json({ limit: '320kb' }))

  router.post('/scan', async (request, response) => {
    const input = readInput(scanRepositoryInput, request.body, response)
    if (!input) return

    const ownerId = response.locals.ownerId
    const { repository, commit, files } = await github.scan(input.repositoryUrl)
    const linkedRepository = await Repository.findOne({ ownerId, githubId: repository.githubId }).select('_id')
    const savedPaths = new Set(linkedRepository
      ? await Skill.distinct('repositoryPath', { ownerId, repositoryId: linkedRepository._id })
      : [])
    const expiresAt = Date.now() + tokenLifetime

    response.json({
      repository,
      files: files.map((file) => {
        const alreadySaved = savedPaths.has(file.path)
        const tooLarge = file.size > maxMarkdownBytes
        return {
          path: file.path,
          sourceUrl: githubSourceUrl(repository, commit, file.path),
          alreadySaved,
          tooLarge,
          token: tooLarge ? null : fileToken(secret, { ownerId, expiresAt, repository, commit, file }),
        }
      }),
    })
  })

  router.post('/preview', async (request, response) => {
    const input = readInput(previewImportInput, request.body, response)
    if (!input) return

    const { repository, file } = readToken(secret, input.token, response.locals.ownerId)
    const markdown = await github.markdown(repository, file)
    response.json(describeSkillMarkdown(markdown, file.path, repository.fullName))
  })

  async function saveOne(ownerId, selection, { repository, commit, file }) {
    const path = file.path
    const existingRepository = await Repository.findOne({ ownerId, githubId: repository.githubId }).select('_id')
    if (existingRepository && await Skill.exists({ ownerId, repositoryId: existingRepository._id, repositoryPath: path })) {
      return { path, status: 'skipped' }
    }

    const markdown = await github.markdown(repository, file)
    const metadata = describeSkillMarkdown(markdown, path, repository.fullName)
    const input = createSkillInput.safeParse({
      name: selection.name ?? metadata.name,
      description: selection.description ?? metadata.description,
      category: selection.category ?? 'Other',
      markdown,
      sourceUrl: githubSourceUrl(repository, commit, path),
      repositoryUrl: repository.url,
    })
    if (!input.success) return { path, status: 'failed', error: input.error.issues[0].message }

    const storedRepository = await findOrCreateRepository(Repository, ownerId, repository)
    const filter = { ownerId, repositoryId: storedRepository._id, repositoryPath: path }
    const now = new Date()
    try {
      const result = await Skill.updateOne(filter, {
        $setOnInsert: { ...input.data, categoryKey: input.data.category.toLowerCase(), createdAt: now, updatedAt: now },
      }, { upsert: true, timestamps: false, runValidators: true })
      return { path, status: result.upsertedCount ? 'imported' : 'skipped' }
    } catch (error) {
      if (error.code === 11000 && await Skill.exists(filter)) return { path, status: 'skipped' }
      throw error
    }
  }

  router.post('/save', async (request, response) => {
    const input = readInput(saveImportsInput, request.body, response)
    if (!input) return
    await Promise.all([Skill.init(), Repository.init()])

    const results = []
    for (const selection of input.skills) {
      let claim
      try {
        claim = readToken(secret, selection.token, response.locals.ownerId)
        results.push(await saveOne(response.locals.ownerId, selection, claim))
      } catch (error) {
        const isImportError = error instanceof GitHubImportError
        if (!isImportError) console.error('Could not save an imported skill.', error.name)
        results.push({
          path: claim?.file.path,
          status: 'failed',
          error: isImportError ? error.message : 'Could not save this skill.',
        })
      }
    }
    response.json({ results })
  })

  router.use((error, _request, response, next) => {
    if (response.headersSent) return next(error)
    if (error instanceof GitHubImportError) return response.status(error.status).json({ error: error.message })
    if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'Invalid JSON request.' })
    if (error.type === 'entity.too.large') return response.status(413).json({ error: 'Select fewer skills per import.' })
    console.error('GitHub import request failed.', error.name)
    response.status(500).json({ error: 'Could not complete the GitHub import request.' })
  })

  return router
}
