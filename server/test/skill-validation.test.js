import assert from 'node:assert/strict'
import { test } from 'node:test'
import mongoose from 'mongoose'
import { createSkillModel } from '../src/models/skill.js'
import { createSkillInput, listSkillsInput, maxMarkdownBytes, updateSkillInput } from '../src/validation/skill.js'

const markdown = '\uFEFF---\r\nname: Example\r\n---\r\n\r\n# Example ☃\r\nKeep this trailing space. \r\n\r\n'
const urls = {
  sourceUrl: 'https://github.com/example/vault/blob/main/SKILL.md',
  repositoryUrl: 'https://github.com/example/vault',
}
const sample = { name: 'Example', category: 'Frontend', markdown }

test('Markdown and both links survive validation and BSON encoding intact', async () => {
  const connection = mongoose.createConnection()
  try {
    const Skill = createSkillModel(connection)
    const input = createSkillInput.parse({ ...sample, ...urls })
    const skill = new Skill({ ...input, ownerId: 'owner', categoryKey: 'frontend' })
    const { serialize, deserialize } = mongoose.mongo.BSON
    const record = deserialize(serialize(skill.toObject()))
    const result = Skill.hydrate(record).toJSON()

    assert.equal(result.markdown, markdown)
    assert.equal(result.sourceUrl, urls.sourceUrl)
    assert.equal(result.repositoryUrl, urls.repositoryUrl)
    assert.equal(result.status, 'saved')
    assert.equal(result.ownerId, undefined)
    assert.equal(result.categoryKey, undefined)
  } finally {
    await connection.close()
  }
})

test('skill validation rejects oversized Markdown and inappropriate links', () => {
  assert.equal(createSkillInput.safeParse({ ...sample, markdown: 'é'.repeat(maxMarkdownBytes / 2 + 1) }).success, false)
  assert.equal(createSkillInput.safeParse({ ...sample, sourceUrl: 'javascript:alert(1)' }).success, false)
  assert.equal(createSkillInput.safeParse({ ...sample, repositoryUrl: urls.sourceUrl }).success, false)
  assert.equal(createSkillInput.safeParse({ ...sample, repositoryUrl: 'https://github.com.example/test/repo' }).success, false)
  assert.equal(createSkillInput.safeParse({ ...sample, sourceUrl: urls.sourceUrl }).success, true)
  assert.equal(createSkillInput.safeParse({ ...sample, repositoryUrl: urls.repositoryUrl }).success, true)
})

test('updates and filters accept only the documented fields', () => {
  assert.deepEqual(updateSkillInput.parse({ status: 'used', sourceUrl: null }), { status: 'used', sourceUrl: null })
  assert.equal(updateSkillInput.safeParse({ ownerId: 'another-owner' }).success, false)
  assert.equal(updateSkillInput.safeParse({}).success, false)
  assert.equal(listSkillsInput.safeParse({ status: ['saved', 'used'] }).success, false)
  assert.equal(listSkillsInput.safeParse({ category: ' frontend ', q: '# Example [*]' }).success, true)
})
