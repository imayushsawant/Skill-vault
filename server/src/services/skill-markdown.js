import { isMap, isScalar, parseDocument } from 'yaml'

function readFrontMatter(markdown) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(markdown)
  if (!opening) return { instructions: markdown, warning: 'This file has no YAML front matter.' }

  const rest = markdown.slice(opening[0].length)
  const closing = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest)
  if (!closing) return { instructions: markdown, warning: 'The YAML front matter has no closing marker.' }

  const instructions = rest.slice(closing.index + closing[0].length)
  if (Buffer.byteLength(rest.slice(0, closing.index), 'utf8') > 16 * 1024) {
    return { instructions, warning: 'The YAML front matter is too large to parse.' }
  }
  try {
    const document = parseDocument(rest.slice(0, closing.index), { schema: 'core', merge: false })
    if (document.errors.length === 0 && document.warnings.length === 0 && isMap(document.contents)) {
      return { document, instructions }
    }
  } catch {
    // Treat parser failures like malformed metadata and keep the original text available.
  }
  return { instructions, warning: 'The YAML front matter could not be read.' }
}

function metadataText(document, key, maxLength) {
  const node = document?.get(key, true)
  if (!isScalar(node) || typeof node.value !== 'string') return null
  const value = node.value.trim()
  return value && value.length <= maxLength ? value : null
}

export function describeSkillMarkdown(markdown, path, repositoryName) {
  const { document, instructions, warning } = readFrontMatter(markdown)
  const name = metadataText(document, 'name', 120)
  const description = metadataText(document, 'description', 1000)
  const warnings = warning ? [warning] : []
  if (!warning && (!name || !description)) {
    warnings.push('Review the name and description. One or both metadata fields are missing or invalid.')
  }

  const folders = path.split('/')
  const fallback = folders.at(-2) ?? repositoryName.split('/').at(-1)
  return {
    name: name ?? fallback.slice(0, 120).toWellFormed(),
    description: description ?? '',
    instructions,
    warnings,
  }
}
