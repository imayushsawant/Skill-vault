import express from 'express'
import { createSkillInput, listSkillsInput, skillIdInput, updateSkillInput } from '../validation/skill.js'

function readInput(schema, value, response) {
  const result = schema.safeParse(value)
  if (result.success) return result.data

  response.status(400).json({
    error: 'The request contains invalid input.',
    issues: result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  })
  return null
}

function persistenceFields(input) {
  return input.category === undefined ? input : { ...input, categoryKey: input.category.toLowerCase() }
}

function jsonOnly(request, response, next) {
  if (!request.is('application/json')) {
    return response.status(415).json({ error: 'Send the request body as application/json.' })
  }
  next()
}

export function createSkillRouter(Skill, authorize) {
  const router = express.Router()
  // JSON escaping can use six bytes for a single ASCII character in the Markdown.
  const json = express.json({ limit: '4mb' })

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  }, authorize)

  router.get('/', async (request, response) => {
    const input = readInput(listSkillsInput, request.query, response)
    if (!input) return

    const ownerId = response.locals.ownerId
    const filter = { ownerId }
    if (input.category) filter.categoryKey = input.category.toLowerCase()
    if (input.status) filter.status = input.status
    if (input.q) {
      const literal = new RegExp(RegExp.escape(input.q), 'i')
      filter.$or = ['name', 'description', 'tags', 'markdown'].map((field) => ({ [field]: literal }))
    }

    const [skills, categories] = await Promise.all([
      Skill.find(filter).select('-markdown').sort({ updatedAt: -1, _id: -1 }),
      Skill.aggregate([
        { $match: { ownerId } },
        { $group: { _id: '$categoryKey', label: { $min: '$category' } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, value: '$_id', label: 1 } },
      ]),
    ])
    response.json({ skills, categories })
  })

  router.post('/', jsonOnly, json, async (request, response) => {
    const input = readInput(createSkillInput, request.body, response)
    if (!input) return
    const skill = await Skill.create({ ...persistenceFields(input), ownerId: response.locals.ownerId })
    response.status(201).location(`/api/skills/${skill.id}`).json(skill)
  })

  router.param('id', (_request, response, next, value) => {
    const id = readInput(skillIdInput, value, response)
    if (!id) return
    response.locals.skillFilter = { _id: id, ownerId: response.locals.ownerId }
    next()
  })

  router.get('/:id', async (_request, response) => {
    const skill = await Skill.findOne(response.locals.skillFilter)
    if (!skill) return response.status(404).json({ error: 'Skill not found.' })
    response.json(skill)
  })

  router.patch('/:id', jsonOnly, json, async (request, response) => {
    const input = readInput(updateSkillInput, request.body, response)
    if (!input) return
    const skill = await Skill.findOneAndUpdate(response.locals.skillFilter,
      { $set: persistenceFields(input) }, { returnDocument: 'after', runValidators: true })
    if (!skill) return response.status(404).json({ error: 'Skill not found.' })
    response.json(skill)
  })

  router.delete('/:id', async (_request, response) => {
    const result = await Skill.deleteOne(response.locals.skillFilter)
    if (result.deletedCount === 0) return response.status(404).json({ error: 'Skill not found.' })
    response.status(204).end()
  })

  router.use((error, _request, response, next) => {
    if (response.headersSent) return next(error)
    if (error.type === 'entity.parse.failed') {
      return response.status(400).json({ error: 'The request body is not valid JSON.' })
    }
    if (error.type === 'entity.too.large') {
      return response.status(413).json({ error: 'The request body is too large.' })
    }
    if (error.status === 415) {
      return response.status(415).json({ error: 'The request encoding is unsupported.' })
    }
    console.error('Skill request failed.', error.name)
    response.status(500).json({ error: 'Could not complete the skill request.' })
  })

  return router
}
