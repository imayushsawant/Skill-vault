import { useId, useState } from 'react'
import type { ClipboardEvent, FormEvent } from 'react'
import { ApiError, errorMessage, statusLabels } from './api'
import type { Skill, SkillStatus, VaultApi } from './api'
import { applyEditorChange, editorText, maxMarkdownBytes, readMarkdownFile, replaceMarkdownRange } from './markdown'

type Props = {
  vaultApi: Pick<VaultApi, 'save'>
  skill?: Skill
  choices: string[]
  onSaved: (skill: Skill) => void
  onCancel: () => void
}

export function SkillForm({ vaultApi, skill, choices, onSaved, onCancel }: Props) {
  const categoryList = useId()
  const [name, setName] = useState(skill?.name ?? '')
  const [description, setDescription] = useState(skill?.description ?? '')
  const [category, setCategory] = useState(skill?.category ?? 'Other')
  const [tags, setTags] = useState(skill?.tags.join(', ') ?? '')
  const [status, setStatus] = useState<SkillStatus>(skill?.status ?? 'saved')
  const [sourceUrl, setSourceUrl] = useState(skill?.sourceUrl ?? '')
  const [repositoryUrl, setRepositoryUrl] = useState(skill?.repositoryUrl ?? '')
  const [markdown, setMarkdown] = useState(skill?.markdown ?? '')
  const [fileName, setFileName] = useState('')
  const [fileBusy, setFileBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [issues, setIssues] = useState<Record<string, string>>({})

  async function loadFile(file: File) {
    setFileBusy(true)
    setError('')
    try {
      setMarkdown(await readMarkdownFile(file))
      setFileName(file.name)
      const fromFile = file.name.replace(/\.md$/i, '')
      if (fromFile.toLowerCase() !== 'skill') setName((current) => current || fromFile.slice(0, 120))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setFileBusy(false)
    }
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const text = event.clipboardData.getData('text/plain')
    const field = event.currentTarget
    event.preventDefault()
    const { selectionStart, selectionEnd } = field
    setMarkdown(replaceMarkdownRange(markdown, selectionStart, selectionEnd, text))
    const newPosition = selectionStart + editorText(text).length
    requestAnimationFrame(() => field.setSelectionRange(newPosition, newPosition))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIssues({})
    if (!markdown.trim() || new TextEncoder().encode(markdown).length > maxMarkdownBytes) {
      setIssues({ markdown: 'Enter Markdown between 1 byte and 512 KiB.' })
      return
    }

    setBusy(true)
    try {
      const saved = await vaultApi.save({
        name, description, category, status, markdown,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        sourceUrl: sourceUrl.trim() || null,
        repositoryUrl: repositoryUrl.trim() || null,
      }, skill?.id)
      onSaved(saved)
    } catch (failure) {
      setError(errorMessage(failure))
      if (failure instanceof ApiError) {
        setIssues(Object.fromEntries(failure.issues.map(({ field, message }) => [field.split('.')[0], message])))
      }
    } finally {
      setBusy(false)
    }
  }

  function issue(field: string) {
    return issues[field] && <span className="field-error" id={`error-${field}`} role="alert">{issues[field]}</span>
  }

  function errorProps(field: string) {
    return { 'aria-invalid': Boolean(issues[field]), 'aria-describedby': issues[field] ? `error-${field}` : undefined }
  }

  return (
    <form className="panel skill-form" onSubmit={save}>
      <div className="form-grid">
        <label className="wide">Name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} {...errorProps('name')} />{issue('name')}</label>
        <label className="wide">Description<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} {...errorProps('description')} />{issue('description')}</label>
        <label>Category<input value={category} onChange={(event) => setCategory(event.target.value)} list={categoryList} required maxLength={60} {...errorProps('category')} />{issue('category')}</label>
        <datalist id={categoryList}>{choices.map((choice) => <option value={choice} key={choice} />)}</datalist>
        <label>Status<select value={status} onChange={(event) => setStatus(event.target.value as SkillStatus)}>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label className="wide">Tags<input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="Separate tags with commas" {...errorProps('tags')} />{issue('tags')}</label>
        <label>Markdown source URL<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} maxLength={2048} placeholder="https://…/SKILL.md" {...errorProps('sourceUrl')} />{issue('sourceUrl')}</label>
        <label>GitHub repository URL<input type="url" value={repositoryUrl} onChange={(event) => setRepositoryUrl(event.target.value)} maxLength={2048} placeholder="https://github.com/owner/repo" {...errorProps('repositoryUrl')} />{issue('repositoryUrl')}</label>
      </div>
      <div className="markdown-label">
        <label htmlFor="skill-markdown">Markdown</label>
        <label className="upload-label">Import .md <input type="file" accept=".md,text/markdown" disabled={fileBusy || busy} onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void loadFile(file)
          event.target.value = ''
        }} /></label>
      </div>
      {fileName && <p className="muted file-name" role="status">Loaded {fileName}</p>}
      <textarea id="skill-markdown" className="markdown-editor" rows={12} value={editorText(markdown)} onPaste={paste} onChange={(event) => setMarkdown(applyEditorChange(markdown, event.target.value))} placeholder="# Skill instructions" spellCheck={false} disabled={fileBusy} {...errorProps('markdown')} />
      {issue('markdown')}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="actions form-actions">
        <button className="button primary" disabled={busy || fileBusy}>{busy ? 'Saving…' : 'Save skill'}</button>
        <button className="button quiet" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}
