import { githubFullNamePattern, githubRepositoryName } from '../validation/import.js'
import { maxMarkdownBytes } from '../validation/skill.js'

const apiOrigin = 'https://api.github.com'
const commitShaPattern = /^[a-f\d]{40}$/i

export class GitHubImportError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function githubPath(path) {
  return path.split('/').map(encodeURIComponent).join('/')
}

export function githubSourceUrl(repository, commit, path) {
  return `${repository.url}/blob/${commit}/${githubPath(path)}`
}

function requireGitHubOrigin(url) {
  if (url.origin !== apiOrigin || url.username || url.password) {
    throw new GitHubImportError(502, 'GitHub returned an unexpected redirect.')
  }
}

async function readGitHubResponse(fetchImpl, path, { emptyOnConflict = false } = {}) {
  let url = new URL(path, apiOrigin)
  const signal = AbortSignal.timeout(10_000)

  for (let attempt = 0; attempt < 4; attempt++) {
    requireGitHubOrigin(url)
    let response
    try {
      response = await fetchImpl(url, {
        signal,
        redirect: 'manual',
        headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' },
      })
    } catch {
      throw new GitHubImportError(502, 'Could not reach GitHub. Try again shortly.')
    }

    const location = response.headers.get('location')
    if ([301, 302, 303, 307, 308].includes(response.status) && location) {
      await response.body?.cancel()
      url = new URL(location, url)
      continue
    }
    if (response.ok) {
      try {
        return await response.json()
      } catch {
        throw new GitHubImportError(502, 'GitHub did not return a valid response.')
      }
    }

    await response.body?.cancel()
    if (emptyOnConflict && response.status === 409) return null
    if (response.status === 404) {
      throw new GitHubImportError(404, 'The public GitHub repository or file could not be found.')
    }
    if (response.status === 429 || response.status === 403) {
      throw new GitHubImportError(429, 'GitHub limited access. Wait a moment, then try again.')
    }
    throw new GitHubImportError(502, 'GitHub could not complete the request. Try again shortly.')
  }

  throw new GitHubImportError(502, 'GitHub returned too many redirects.')
}

function treeEntries(response) {
  if (!Array.isArray(response?.tree)) {
    throw new GitHubImportError(502, 'GitHub did not return the repository tree.')
  }
  return response.tree
}

function collectSkills(files, entries, prefix = '') {
  for (const entry of entries) {
    if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode)) continue
    if (typeof entry.path !== 'string' || !/(?:^|\/)skill\.md$/i.test(entry.path)) continue
    if (!commitShaPattern.test(entry.sha)) continue
    files.push({ path: prefix + entry.path, sha: entry.sha, size: entry.size })
  }
}

async function scanTree(get, base, treeSha) {
  const treePath = `${base}/git/trees/`
  const initial = await get(`${treePath}${treeSha}?recursive=1`)
  const files = []
  if (!initial.truncated) {
    collectSkills(files, treeEntries(initial))
    return files
  }

  const pending = [{ sha: treeSha, prefix: '' }]
  const cache = new Map()
  while (pending.length) {
    const { sha, prefix } = pending.pop()
    if (!cache.has(sha)) {
      const subtree = await get(`${treePath}${sha}`)
      if (subtree.truncated) {
        throw new GitHubImportError(422, 'GitHub truncated a subtree. The repository scan could not finish.')
      }
      cache.set(sha, treeEntries(subtree))
    }

    const entries = cache.get(sha)
    collectSkills(files, entries, prefix)
    for (const entry of entries) {
      if (entry.type === 'tree' && commitShaPattern.test(entry.sha) && typeof entry.path === 'string') {
        pending.push({ sha: entry.sha, prefix: `${prefix}${entry.path}/` })
      }
    }
  }
  return files
}

export function createGitHubService(fetchImpl = fetch) {
  const get = (path, options) => readGitHubResponse(fetchImpl, path, options)

  return {
    async scan(repositoryUrl) {
      const requestedName = githubRepositoryName(repositoryUrl)
      if (!requestedName) throw new GitHubImportError(400, 'Enter the URL of a public GitHub repository.')

      const info = await get(`/repos/${githubPath(requestedName)}`)
      if (info.private !== false || !githubFullNamePattern.test(info.full_name) ||
          !Number.isSafeInteger(info.id) || !info.default_branch) {
        throw new GitHubImportError(404, 'The public GitHub repository could not be found.')
      }
      const repository = {
        githubId: String(info.id),
        fullName: info.full_name,
        url: `https://github.com/${info.full_name}`,
        defaultBranch: info.default_branch,
      }
      const base = `/repos/${githubPath(repository.fullName)}`
      const head = await get(`${base}/commits/${encodeURIComponent(repository.defaultBranch)}`, { emptyOnConflict: true })
      if (head === null) return { repository, commit: null, files: [] }

      const commit = head.sha
      const treeSha = head.commit?.tree?.sha
      if (!commitShaPattern.test(commit) || !commitShaPattern.test(treeSha)) {
        throw new GitHubImportError(502, 'GitHub did not return the default branch commit and tree.')
      }
      const files = await scanTree(get, base, treeSha)
      files.sort((left, right) => left.path.localeCompare(right.path))
      return { repository, commit, files }
    },

    async markdown(repository, file) {
      if (file.size > maxMarkdownBytes) {
        throw new GitHubImportError(413, 'This skill exceeds the 512 KiB Markdown limit.')
      }
      const blob = await get(`/repos/${githubPath(repository.fullName)}/git/blobs/${file.sha}`)
      if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
        throw new GitHubImportError(502, 'GitHub did not return the Markdown file contents.')
      }
      const bytes = Buffer.from(blob.content, 'base64')
      if (bytes.length > maxMarkdownBytes) {
        throw new GitHubImportError(413, 'This skill exceeds the 512 KiB Markdown limit.')
      }
      try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      } catch {
        throw new GitHubImportError(422, 'This skill file is not valid UTF-8 Markdown.')
      }
    },
  }
}
