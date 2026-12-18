import { z } from 'zod'

export const skillStatuses = ['saved', 'used']
export const maxMarkdownBytes = 512 * 1024

const category = z.string().trim().min(1).max(60)
const status = z.enum(skillStatuses)

function isHttpUrl(value) {
  const url = URL.parse(value)
  return url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
}

function isGitHubRepository(value) {
  const url = URL.parse(value)
  return url && url.protocol === 'https:' && url.host === 'github.com' &&
    !url.username && !url.password && !url.search && !url.hash &&
    /^\/[\w-]+\/[\w.-]+\/?$/.test(url.pathname)
}

const fields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000),
  markdown: z.string()
    .refine((text) => text.isWellFormed() && text.trim().length > 0, 'Paste or import valid Markdown.')
    .refine((text) => Buffer.byteLength(text, 'utf8') <= maxMarkdownBytes, 'Markdown must be 512 KiB or smaller.'),
  category,
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
  sourceUrl: z.string().trim().max(2048).refine(isHttpUrl, 'Enter an HTTP or HTTPS URL.').nullable(),
  repositoryUrl: z.string().trim().max(2048)
    .refine(isGitHubRepository, 'Enter an HTTPS GitHub repository URL.').nullable(),
  status,
}

export const createSkillInput = z.strictObject({
  ...fields,
  description: fields.description.optional(),
  tags: fields.tags.optional(),
  sourceUrl: fields.sourceUrl.optional(),
  repositoryUrl: fields.repositoryUrl.optional(),
  status: status.optional(),
})

export const updateSkillInput = z.strictObject(fields).partial()
  .refine((skill) => Object.keys(skill).length > 0, 'Provide at least one skill field to update.')

export const listSkillsInput = z.strictObject({
  q: z.string().trim().max(160).optional(),
  category: category.optional(),
  status: status.optional(),
})

export const skillIdInput = z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid skill ID.')
