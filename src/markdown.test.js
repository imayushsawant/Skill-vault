import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyEditorChange, editorText, readMarkdownFile, replaceMarkdownRange } from './markdown.ts'

test('importing and editing Markdown preserves original BOM and unaffected line endings', async () => {
  const original = '\uFEFF---\r\nname: Example\r\n---\r\n# Original\r\nKeep this trailing space. \r\n'
  const file = new File([original], 'SKILL.md', { type: 'text/markdown' })
  assert.equal(await readMarkdownFile(file), original)
  const nextEditorValue = editorText(original).replace('Original', 'Revised')
  assert.equal(applyEditorChange(original, nextEditorValue), original.replace('Original', 'Revised'))

  const insertion = nextEditorValue.indexOf('Keep')
  const pasted = replaceMarkdownRange(original.replace('Original', 'Revised'), insertion, insertion, 'Inserted\r\n')
  assert.equal(pasted, original.replace('Original', 'Revised').replace('Keep', 'Inserted\r\nKeep'))
})
