import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage } from './api'
import type { ImportFields, ImportFile, ImportPreview, ImportResult, ImportScan, VaultApi } from './api'

export function GitHubImport({ vaultApi, onImported }: { vaultApi: Pick<VaultApi, 'scan' | 'preview' | 'import'>; onImported: () => void }) {
  const [repositoryUrl, setRepositoryUrl] = useState('')
  const [scan, setScan] = useState<ImportScan | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [previewFile, setPreviewFile] = useState<ImportFile | null>(null)
  const [preview, setPreview] = useState<{ path: string; data?: ImportPreview; error?: string } | null>(null)
  const [drafts, setDrafts] = useState<Record<string, ImportFields>>({})
  const [outcomes, setOutcomes] = useState<Record<string, ImportResult>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'scan' | 'save' | null>(null)
  const [summary, setSummary] = useState('')

  useEffect(() => {
    if (!previewFile?.token) return
    const controller = new AbortController()
    const path = previewFile.path
    vaultApi.preview(previewFile.token, controller.signal).then((data) => {
      if (!controller.signal.aborted) setPreview({ path, data })
    }, (failure) => {
      if (!controller.signal.aborted) setPreview({ path, error: errorMessage(failure) })
    })
    return () => controller.abort()
  }, [previewFile, vaultApi])

  async function scanRepository(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSummary('')
    setScan(null)
    setSelected(new Set())
    setPreviewFile(null)
    setPreview(null)
    setDrafts({})
    setOutcomes({})
    setBusy('scan')
    try {
      setScan(await vaultApi.scan(repositoryUrl.trim()))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
  }

  function toggle(path: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  async function importFiles(files: ImportFile[]) {
    const pending = files.flatMap((file) => file.token ? [{ path: file.path, token: file.token }] : [])
    if (!pending.length) return
    setBusy('save')
    setError('')
    setSummary('')
    let imported = 0
    let skipped = 0
    let failed = 0

    try {
      for (let offset = 0; offset < pending.length; offset += 25) {
        const batch = pending.slice(offset, offset + 25)
        const { results } = await vaultApi.import(batch.map(({ path, token }) => ({
          token,
          name: drafts[path]?.name?.trim() || undefined,
          description: drafts[path]?.description,
          category: drafts[path]?.category?.trim() || undefined,
        })))
        const changes: Record<string, ImportResult> = {}
        const completed = new Set<string>()
        results.forEach((result, index) => {
          const path = result.path ?? batch[index].path
          changes[path] = result
          if (result.status === 'failed') failed++
          else {
            completed.add(path)
            if (result.status === 'imported') imported++
            else skipped++
          }
        })
        setOutcomes((previous) => ({ ...previous, ...changes }))
        setSelected((previous) => new Set([...previous].filter((path) => !completed.has(path))))
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      if (imported) onImported()
      if (imported || skipped || failed) setSummary(`${imported} imported · ${skipped} already saved · ${failed} failed`)
      setBusy(null)
    }
  }

  const files = scan?.files ?? []
  const available = files.filter((file) => file.token && !file.alreadySaved &&
    outcomes[file.path]?.status !== 'imported' && outcomes[file.path]?.status !== 'skipped')
  const availablePaths = new Set(available.map(({ path }) => path))
  const selection = available.filter((file) => selected.has(file.path))
  const currentPreview = preview?.path === previewFile?.path ? preview : null
  const metadata = currentPreview?.data
  const previewEdits = previewFile ? drafts[previewFile.path] : undefined

  return (
    <div className="import-layout">
      <form className="panel repository-form" onSubmit={scanRepository}>
        <label htmlFor="repo-to-scan">Public GitHub repository</label>
        <div className="scan-controls">
          <input id="repo-to-scan" type="url" placeholder="https://github.com/owner/repo" value={repositoryUrl} onChange={(event) => setRepositoryUrl(event.target.value)} required maxLength={2048} disabled={busy !== null} />
          <button className="button primary" disabled={busy !== null}>{busy === 'scan' ? 'Scanning…' : 'Find skills'}</button>
        </div>
      </form>

      {error && <p className="notice error" role="alert">{error}</p>}
      {summary && <p className="notice success" role="status">{summary}</p>}

      {scan && (
        <section className="panel scan-results" aria-label="Discovered skills">
          <div className="scan-heading">
            <div><h2>{scan.repository.fullName}</h2><p className="muted">{files.length} {files.length === 1 ? 'skill' : 'skills'} found on {scan.repository.defaultBranch}</p></div>
            {files.length > 1 && available.length > 0 && (
              <div className="actions">
                <button className="button quiet small" type="button" onClick={() => setSelected(new Set(selection.length === available.length ? [] : availablePaths))} disabled={busy !== null}>{selection.length === available.length ? 'Clear selection' : 'Select all'}</button>
                <button className="button primary small" type="button" disabled={!selection.length || busy !== null} onClick={() => void importFiles(selection)}>{busy === 'save' ? 'Importing…' : `Import selected (${selection.length})`}</button>
              </div>
            )}
          </div>
          {!files.length && <p className="notice">No SKILL.md files were found on the default branch.</p>}
          <ul className="import-files">
            {files.map((file) => {
              const outcome = outcomes[file.path]
              const canImport = availablePaths.has(file.path)
              return (
                <li key={file.path}>
                  <div className="file-details">
                    {files.length > 1 && canImport ? <label className="file-check"><input type="checkbox" checked={selected.has(file.path)} onChange={() => toggle(file.path)} disabled={busy !== null} /><span>{file.path}</span></label> : <span className="file-path">{file.path}</span>}
                    {file.tooLarge && <span className="muted">Exceeds the 512 KiB limit</span>}
                    {(file.alreadySaved || outcome?.status === 'skipped') && <span className="pill saved">Already saved</span>}
                    {outcome?.status === 'imported' && <span className="pill used">Imported</span>}
                    {outcome?.error && <span className="field-error" role="alert">{outcome.error}</span>}
                  </div>
                  <div className="actions">
                    <a className="button quiet small" href={file.sourceUrl} target="_blank" rel="noreferrer">Open on GitHub ↗</a>
                    {file.token && <button className="button quiet small" type="button" aria-pressed={previewFile?.path === file.path} onClick={() => setPreviewFile(file)} disabled={busy !== null}>Preview</button>}
                    {files.length === 1 && canImport && <button className="button primary small" type="button" onClick={() => void importFiles([file])} disabled={busy !== null}>{busy === 'save' ? 'Importing…' : 'Import'}</button>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {previewFile && (
        <section className="panel import-preview" aria-label={`Preview of ${previewFile.path}`}>
          <div className="scan-heading"><div><h2>Preview</h2><p className="muted file-path">{previewFile.path}</p></div><button className="button quiet small" type="button" onClick={() => setPreviewFile(null)}>Close preview</button></div>
          {!currentPreview && <p className="muted" role="status">Loading Markdown…</p>}
          {currentPreview?.error && <p className="notice error" role="alert">{currentPreview.error}</p>}
          {metadata && <>
            {metadata.warnings.length > 0 && <p className="notice">{metadata.warnings.join(' ')}</p>}
            {availablePaths.has(previewFile.path) ? (
              <div className="form-grid">
                <label>Name<input maxLength={120} value={previewEdits?.name ?? metadata.name} onChange={(event) => updateDraft('name', event.target.value)} disabled={busy !== null} /></label>
                <label>Category<input maxLength={60} value={previewEdits?.category ?? 'Other'} onChange={(event) => updateDraft('category', event.target.value)} disabled={busy !== null} /></label>
                <label className="wide">Description<textarea rows={2} maxLength={1000} value={previewEdits?.description ?? metadata.description} onChange={(event) => updateDraft('description', event.target.value)} disabled={busy !== null} /></label>
              </div>
            ) : <div><h3>{metadata.name}</h3><p className="muted">{metadata.description}</p></div>}
            <pre className="markdown-content">{metadata.instructions}</pre>
          </>}
        </section>
      )}
    </div>
  )

  function updateDraft(key: keyof ImportFields, value: string) {
    if (!previewFile) return
    setDrafts((current) => ({ ...current, [previewFile.path]: { ...current[previewFile.path], [key]: value } }))
  }
}
