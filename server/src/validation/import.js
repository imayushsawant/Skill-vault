import { z } from 'zod'

export const githubFullNamePattern = /^[a-z\d-]+\/[a-z\d_.-]+$/i

export function githubRepositoryName(value) {
  const url = URL.parse(value)
  if (!url || url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash) {
    return null
  }
  const fullName = url.pathname.slice(1).replace(/\/$/, '').replace(/\.git$/i, '')
  return githubFullNamePattern.test(fullName) ? fullName : null
}

const token = z.string().min(1).max(12_000)

export const scanRepositoryInput = z.strictObject({
  repositoryUrl: z.string().trim().max(2048)
    .refine((value) => githubRepositoryName(value) !== null, 'Enter the URL of a public GitHub repository.'),
})

export const previewImportInput = z.strictObject({ token })

export const saveImportsInput = z.strictObject({
  skills: z.array(z.strictObject({
    token,
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    category: z.string().trim().min(1).max(60).optional(),
  })).min(1).max(25),
})
