export const categories = ['Frontend', 'Backend', 'Copywriting', 'Content', 'Other']
export const statusLabels = { saved: 'Saved for Later', used: 'Used' }

export type SkillStatus = keyof typeof statusLabels
export type SkillSummary = {
  id: string
  name: string
  description: string
  category: string
  tags: string[]
  status: SkillStatus
  sourceUrl: string | null
  repositoryUrl: string | null
  repositoryPath?: string
  updatedAt: string
}
export type Skill = SkillSummary & { markdown: string }
export type SkillInput = Pick<Skill, 'name' | 'description' | 'category' | 'tags' | 'status' | 'sourceUrl' | 'repositoryUrl' | 'markdown'>
export type User = { id: string; name: string; email: string }
export type SkillList = { skills: SkillSummary[]; categories: { label: string; value: string }[] }
export type ImportFile = {
  path: string
  sourceUrl: string
  alreadySaved: boolean
  tooLarge: boolean
  token: string | null
}
export type ImportScan = {
  repository: { fullName: string; url: string; defaultBranch: string }
  files: ImportFile[]
}
export type ImportPreview = { name: string; description: string; instructions: string; warnings: string[] }
export type ImportFields = { name?: string; description?: string; category?: string }
export type ImportResult = { path?: string; status: 'imported' | 'skipped' | 'failed'; error?: string }

type Issue = { field: string; message: string }

export class ApiError extends Error {
  status: number
  issues: Issue[]

  constructor(status: number, message: string, issues: Issue[] = []) {
    super(message)
    this.status = status
    this.issues = issues
  }
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

async function request<T>(path: string, { method = 'GET', body, signal, accountId }: {
  method?: string
  body?: object
  signal?: AbortSignal
  accountId?: string
} = {}): Promise<T> {
  const headers = new Headers()
  if (body) headers.set('Content-Type', 'application/json')
  if (accountId) headers.set('X-Skill-Vault-Account', accountId)
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Could not reach Skill Vault. Check that the server is running.', { cause: error })
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new ApiError(response.status,
      payload?.error || payload?.message || `The request failed (${response.status}).`, payload?.issues ?? [])
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

export const api = {
  session: (signal?: AbortSignal) => request<{ user: User } | null>('/auth/get-session', { signal }),
  signIn: (email: string, password: string) => request<{ user: User }>('/auth/sign-in/email', { method: 'POST', body: { email, password } }),
  signOut: () => request<void>('/auth/sign-out', { method: 'POST', body: {} }),
}

export function createVaultApi(accountId: string) {
  return {
    skills: (query: string, signal: AbortSignal) => request<SkillList>(`/skills?${query}`, { signal, accountId }),
    skill: (id: string, signal: AbortSignal) => request<Skill>(`/skills/${id}`, { signal, accountId }),
    save: (input: SkillInput, id?: string) => request<Skill>(id ? `/skills/${id}` : '/skills', { method: id ? 'PATCH' : 'POST', body: input, accountId }),
    delete: (id: string) => request<void>(`/skills/${id}`, { method: 'DELETE', accountId }),
    scan: (repositoryUrl: string) => request<ImportScan>('/imports/github/scan', { method: 'POST', body: { repositoryUrl }, accountId }),
    preview: (token: string, signal: AbortSignal) => request<ImportPreview>('/imports/github/preview', { method: 'POST', body: { token }, signal, accountId }),
    import: (skills: (ImportFields & { token: string })[]) => request<{ results: ImportResult[] }>('/imports/github/save', { method: 'POST', body: { skills }, accountId }),
  }
}

export type VaultApi = ReturnType<typeof createVaultApi>
