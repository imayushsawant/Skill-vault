import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { api, ApiError, categories, createVaultApi, errorMessage, statusLabels } from './api'
import type { Skill, SkillList, SkillStatus, User } from './api'
import { GitHubImport } from './GitHubImport'
import { downloadMarkdown } from './markdown'
import { SkillForm } from './SkillForm'
import './App.css'

type View =
  | { kind: 'library' | 'new' | 'import' }
  | { kind: 'detail'; id: string }
  | { kind: 'edit'; skill: Skill }

function Brand() {
  return <span className="wordmark"><span className="brand-mark" aria-hidden="true" />Skill Vault</span>
}

function SignIn({ onSignIn }: { onSignIn: (user: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSignIn((await api.signIn(email.trim(), password)).user)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <Brand />
      <section className="panel auth-panel">
        <h1>Sign in</h1>
        <form onSubmit={submit}>
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  )
}

function StatusPill({ status }: { status: SkillStatus }) {
  return <span className={`pill ${status}`}>{statusLabels[status]}</span>
}

function SkillDetail({ skill, onEdit, onDelete }: { skill: Skill; onEdit: () => void; onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')

  async function copy() {
    setFeedback('')
    setError('')
    try {
      await navigator.clipboard.writeText(skill.markdown)
      setFeedback('Markdown copied.')
    } catch {
      setError('Could not copy Markdown. You can still select the text or download the file.')
    }
  }

  async function remove() {
    setDeleting(true)
    setError('')
    try {
      await onDelete()
    } catch (failure) {
      setError(errorMessage(failure))
      setDeleting(false)
    }
  }

  return (
    <section className="panel detail">
      <div className="detail-meta">
        <div className="actions"><span className="category-pill">{skill.category}</span><StatusPill status={skill.status} /></div>
        <div className="actions"><button className="button quiet small" type="button" onClick={onEdit}>Edit</button><button className="button quiet small danger-text" type="button" onClick={() => setConfirming(true)}>Delete</button></div>
      </div>
      {skill.description && <p className="description">{skill.description}</p>}
      {skill.tags.length > 0 && <ul className="tags">{skill.tags.map((tag, index) => <li key={`${tag}-${index}`}>{tag}</li>)}</ul>}
      {(skill.sourceUrl || skill.repositoryUrl) && <div className="actions source-links">
        {skill.sourceUrl && <a href={skill.sourceUrl} target="_blank" rel="noreferrer">Markdown source ↗</a>}
        {skill.repositoryUrl && <a href={skill.repositoryUrl} target="_blank" rel="noreferrer">GitHub repository ↗</a>}
      </div>}
      {confirming && <div className="notice delete-confirm">
        <p>Delete this skill from your library?</p>
        <div className="actions"><button type="button" className="button danger small" onClick={() => void remove()} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete skill'}</button><button type="button" className="button quiet small" onClick={() => setConfirming(false)} disabled={deleting}>Cancel</button></div>
      </div>}
      <div className="markdown-toolbar"><h2>Markdown</h2><div className="actions">
        <button className="button quiet small" type="button" onClick={() => void copy()}>Copy</button>
        <button className="button quiet small" type="button" onClick={() => downloadMarkdown(skill.name, skill.markdown)}>Download</button>
      </div></div>
      {feedback && <p className="notice success" role="status">{feedback}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <pre className="markdown-content" tabIndex={0}>{skill.markdown}</pre>
    </section>
  )
}

function Library({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
  const vaultApi = useMemo(() => createVaultApi(user.id), [user.id])
  const [view, setView] = useState<View>({ kind: 'library' })
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [revision, setRevision] = useState(0)
  const [list, setList] = useState<{ key: string; data?: SkillList; error?: string } | null>(null)
  const [detail, setDetail] = useState<{ id: string; skill?: Skill; error?: string } | null>(null)
  const [detailRetry, setDetailRetry] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [accountError, setAccountError] = useState('')
  const filter = new URLSearchParams()
  if (deferredSearch.trim()) filter.set('q', deferredSearch.trim())
  if (category) filter.set('category', category)
  if (status) filter.set('status', status)
  const query = filter.toString()
  const listKey = query + ':' + revision
  const detailId = view.kind === 'detail' ? view.id : null

  useEffect(() => {
    const controller = new AbortController()
    vaultApi.skills(query, controller.signal).then((data) => {
      if (!controller.signal.aborted) setList({ key: listKey, data })
    }, (failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && [401, 403, 409].includes(failure.status)) onSignedOut()
      else setList({ key: listKey, error: errorMessage(failure) })
    })
    return () => controller.abort()
  }, [query, listKey, onSignedOut, vaultApi])

  useEffect(() => {
    if (!detailId) return
    const controller = new AbortController()
    vaultApi.skill(detailId, controller.signal).then((skill) => {
      if (!controller.signal.aborted) setDetail({ id: detailId, skill })
    }, (failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && [401, 403, 409].includes(failure.status)) onSignedOut()
      else setDetail({ id: detailId, error: errorMessage(failure) })
    })
    return () => controller.abort()
  }, [detailId, detailRetry, onSignedOut, vaultApi])

  useEffect(() => {
    document.getElementById('view-title')?.focus()
  }, [view.kind])

  const availableCategories = new Map(categories.map((label) => [label.toLowerCase(), label]))
  for (const { value, label } of list?.data?.categories ?? []) if (!availableCategories.has(value)) availableCategories.set(value, label)
  if (category && !availableCategories.has(category)) availableCategories.set(category, category)
  const currentList = list?.key === listKey ? list : null
  const currentDetail = detail?.id === detailId ? detail : null
  const filtered = Boolean(query)
  const refresh = () => setRevision((current) => current + 1)
  const toLibrary = () => setView({ kind: 'library' })
  const clearFilters = () => { setSearch(''); setCategory(''); setStatus('') }

  function saved(skill: Skill) {
    setDetail({ id: skill.id, skill })
    setView({ kind: 'detail', id: skill.id })
    refresh()
  }

  async function signOut() {
    setSigningOut(true)
    setAccountError('')
    try {
      await api.signOut()
      onSignedOut()
    } catch (failure) {
      setAccountError(errorMessage(failure))
      setSigningOut(false)
    }
  }

  const heading = view.kind === 'library' ? 'Skill library' : view.kind === 'import' ? 'Import from GitHub' :
    view.kind === 'new' ? 'New skill' : view.kind === 'edit' ? 'Edit skill' : currentDetail?.skill?.name ?? 'Skill details'

  return (
    <div className="vault">
      <header className="site-header">
        <div className="header-inner">
          <button className="brand-button" type="button" onClick={toLibrary} aria-label="Skill Vault library"><Brand /></button>
          <div className="account"><span title={user.email}>{user.name || user.email}</span><button className="button secondary small" type="button" onClick={() => void signOut()} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button></div>
        </div>
      </header>

      <main className="workspace">
        {accountError && <p className="notice error" role="alert">{accountError}</p>}
        {view.kind !== 'library' && <button className="back-button" type="button" onClick={toLibrary}>← Back to library</button>}
        <div className="page-heading">
          <h1 id="view-title" tabIndex={-1}>{heading}</h1>
          {view.kind === 'library' && <div className="actions"><button className="button secondary" type="button" onClick={() => setView({ kind: 'import' })}>Import from GitHub</button><button className="button primary" type="button" onClick={() => setView({ kind: 'new' })}>+ New skill</button></div>}
        </div>

        {view.kind === 'library' && <>
          <div className="filters">
            <label className="search-label">Search<input type="search" placeholder="Search skills or instructions" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={160} /></label>
            <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{[...availableCategories].map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          </div>
          {!currentList && <p className="panel empty-state" role="status">Loading skills…</p>}
          {currentList?.error && <div className="panel empty-state"><p role="alert">{currentList.error}</p><button className="button secondary" type="button" onClick={refresh}>Retry</button></div>}
          {currentList?.data && (currentList.data.skills.length ? <>
            <p className="result-count" role="status">{currentList.data.skills.length} {currentList.data.skills.length === 1 ? 'skill' : 'skills'}</p>
            <ul className="skill-list">
              {currentList.data.skills.map((skill) => <li key={skill.id}>
                <button className="skill-row" type="button" onClick={() => { setDetail(null); setView({ kind: 'detail', id: skill.id }) }}>
                  <span className="skill-row-text"><span className="skill-name">{skill.name}</span>{skill.description && <span className="row-description">{skill.description}</span>}</span>
                  <span className="row-labels"><span className="category-pill">{skill.category}</span><StatusPill status={skill.status} /></span>
                  <span className="row-arrow" aria-hidden="true">→</span>
                </button>
              </li>)}
            </ul>
          </> : <div className="panel empty-state">
            <h2>{filtered ? 'No matching skills' : 'Your library is empty'}</h2>
            <p className="muted">{filtered ? 'Try a different search or reset the filters.' : 'Paste instructions, upload a Markdown file, or import from GitHub.'}</p>
            {filtered && <button className="button secondary" type="button" onClick={clearFilters}>Reset filters</button>}
          </div>)}
        </>}

        {view.kind === 'new' && <SkillForm vaultApi={vaultApi} choices={[...availableCategories.values()]} onSaved={saved} onCancel={toLibrary} />}
        {view.kind === 'edit' && <SkillForm key={view.skill.id} vaultApi={vaultApi} skill={view.skill} choices={[...availableCategories.values()]} onSaved={saved} onCancel={() => setView({ kind: 'detail', id: view.skill.id })} />}
        {view.kind === 'import' && <GitHubImport vaultApi={vaultApi} onImported={refresh} />}
        {view.kind === 'detail' && <>
          {!currentDetail && <p className="panel empty-state" role="status">Loading skill…</p>}
          {currentDetail?.error && <div className="panel empty-state"><p role="alert">{currentDetail.error}</p><button type="button" className="button secondary" onClick={() => { setDetail(null); setDetailRetry((current) => current + 1) }}>Retry</button></div>}
          {currentDetail?.skill && <SkillDetail key={currentDetail.skill.id} skill={currentDetail.skill} onEdit={() => setView({ kind: 'edit', skill: currentDetail.skill! })} onDelete={async () => {
            await vaultApi.delete(view.id)
            toLibrary()
            refresh()
          }} />}
        </>}
      </main>
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const onSignedOut = useCallback(() => setUser(null), [])
  const accountId = user?.id

  useEffect(() => {
    const controller = new AbortController()
    api.session(controller.signal).then((session) => {
      if (!controller.signal.aborted) setUser(session?.user ?? null)
    }, (failure) => {
      if (!controller.signal.aborted) setError(errorMessage(failure))
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    if (!accountId) return
    let controller: AbortController | undefined
    function checkAccount() {
      controller?.abort()
      const check = new AbortController()
      controller = check
      api.session(check.signal).then((session) => {
        if (check.signal.aborted || session?.user.id === accountId) return
        setUser((current) => current?.id === accountId ? session?.user ?? null : current)
      }, () => { /* Keep the open vault if the server is temporarily unreachable. */ })
    }
    window.addEventListener('focus', checkAccount)
    return () => {
      window.removeEventListener('focus', checkAccount)
      controller?.abort()
    }
  }, [accountId])

  if (user === undefined) {
    return <main className="auth-page"><Brand /><section className="panel auth-panel">
      {error ? <><p role="alert">{error}</p><button className="button secondary" type="button" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Retry</button></> : <p role="status">Opening Skill Vault…</p>}
    </section></main>
  }
  if (!user) return <SignIn onSignIn={setUser} />
  return <Library key={user.id} user={user} onSignedOut={onSignedOut} />
}
