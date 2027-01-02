import { useEffect, useState } from 'react'
import type { Issue, IssueList, Project, SpawnRequest, Tracker, Worktree } from '@shared/types'
import { TRACKER_NAME, issueBranch, issuePrompt, slugify } from '@shared/issues'
import { api } from '../api'
import { IssuePicker } from './IssuePicker'

interface Props {
  projects: Project[]
  initialProjectId: string | null
  onClose(): void
  /** `openId` is set when the dragon asks you something first, so its terminal should open. */
  onSummoned(openId?: string): void
}

type Purpose = 'quest' | 'spec'
type Mode = 'main' | 'existing' | 'new'
/** How a new holding gets its name. */
type Naming = 'issue' | 'manual' | 'draft'

function draftPrompt(branch: string, tracker: Tracker['kind']): string {
  const file =
    tracker === 'github'
      ? 'create a GitHub issue for it with `gh issue create`'
      : 'ask me whether a ticket is needed'
  return `I have a rough idea I want to think through with you before any code is written. Ask me questions until we both understand it. Do not edit files yet.

When I say "go": ${file}, then rename this branch to <issue-key>-<short-slug> with \`git branch -m ${branch} <new-name>\`, and start implementing.`
}

/** The summoning circle: choose a realm, a holding, a name, and a first quest. */
export function SummonDialog({ projects, initialProjectId, onClose, onSummoned }: Props) {
  const [projectId, setProjectId] = useState(initialProjectId ?? projects[0]?.id ?? '')
  const [purpose, setPurpose] = useState<Purpose>('quest')
  const [mode, setMode] = useState<Mode>('main')
  const [naming, setNaming] = useState<Naming>('issue')
  const [worktrees, setWorktrees] = useState<Worktree[]>([])
  const [mainBranch, setMainBranch] = useState('')
  const [remoteBase, setRemoteBase] = useState<string | null>(null)
  const [existingPath, setExistingPath] = useState('')
  const [issue, setIssue] = useState<Issue | null>(null)
  const [issuesState, setIssuesState] = useState<IssueList | null>(null)
  const [branch, setBranch] = useState('')
  const [name, setName] = useState('')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [background, setBackground] = useState(false)
  /** Start a run of the implement workflow on the picked issue, rather than summoning a dragon to talk to. */
  const [asRun, setAsRun] = useState(false)

  const project = projects.find((p) => p.id === projectId)
  const tracker: Tracker['kind'] = project?.tracker?.kind ?? 'none'
  const trackerReady = tracker !== 'none'
  const dragonSlug = slugify(name) || 'dragon'
  const specIt = purpose === 'spec'
  const runIt = !specIt && asRun && mode === 'new' && naming === 'issue'

  useEffect(() => {
    void api.names.random().then(setName)
  }, [])

  useEffect(() => {
    if (!projectId) return
    void api.projects.worktrees(projectId).then((list) => {
      const extra = list.filter((w) => !w.isMain)
      setWorktrees(extra)
      setMainBranch(list.find((w) => w.isMain)?.branch ?? '')
      setExistingPath(extra[0]?.path ?? '')
    })
    void api.projects.remoteBase(projectId).then(setRemoteBase)
    setIssue(null)
    setIssuesState(null)
    // Realms without a tracker cannot name holdings from an issue.
    setNaming((n) => (trackerReady ? (n === 'manual' && !branch.trim() ? 'issue' : n) : n === 'issue' ? 'manual' : n))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  // Prefill the opening prompt when the naming choice or the chosen issue changes.
  useEffect(() => {
    if (mode !== 'new') return
    if (naming === 'issue' && issue) setPrompt(issuePrompt(issue, tracker))
    else if (naming === 'draft') setPrompt(draftPrompt(`draft/${dragonSlug}`, tracker))
    else if (naming === 'manual') setPrompt((p) => (p.startsWith('Work on ') || p.startsWith('I have a rough idea') ? '' : p))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, naming, issue?.key])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  /** Branch and folder the new holding will get. */
  function newTarget(): { branch: string; folder?: string } | string {
    if (naming === 'issue') {
      if (!issue) return `Pick a ${TRACKER_NAME[tracker]} issue.`
      return { branch: issueBranch(issue) }
    }
    if (naming === 'draft') return { branch: `draft/${dragonSlug}`, folder: dragonSlug }
    if (!branch.trim()) return 'Name the branch for the new holding.'
    return { branch: branch.trim() }
  }

  async function summon() {
    if (!project) return
    setError(null)
    if (runIt) {
      if (!issue) {
        setError(`Pick a ${TRACKER_NAME[tracker]} issue.`)
        return
      }
      setBusy(true)
      try {
        await api.runs.start(project.id, issue)
        onSummoned()
      } catch (err) {
        setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      } finally {
        setBusy(false)
      }
      return
    }
    if (specIt) {
      setBusy(true)
      try {
        // A spec is files to commit, so it gets a holding of its own where the realm can have one.
        const target: SpawnRequest['target'] = project.isGit ? { kind: 'new', branch: `spec/${dragonSlug}`, folder: dragonSlug } : { kind: 'main' }
        const session = await api.sessions.spawn({ projectId: project.id, target, skill: 'write-spec', name: name.trim() || undefined })
        onSummoned(session.id)
      } catch (err) {
        setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      } finally {
        setBusy(false)
      }
      return
    }
    let target: SpawnRequest['target']
    if (mode === 'new') {
      const t = newTarget()
      if (typeof t === 'string') {
        setError(t)
        return
      }
      target = { kind: 'new', ...t }
    } else if (mode === 'existing') {
      if (!existingPath) {
        setError('No existing holding to use.')
        return
      }
      target = { kind: 'existing', path: existingPath }
    } else {
      target = { kind: 'main' }
    }
    if (background && !prompt.trim()) {
      setError('A background dragon needs a first quest: there is no terminal to type it in.')
      return
    }
    setBusy(true)
    try {
      await api.sessions.spawn({
        projectId: project.id,
        target,
        prompt: prompt.trim() || undefined,
        name: name.trim() || undefined,
        background: background || undefined
      })
      onSummoned()
    } catch (err) {
      setError((err as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, ''))
    } finally {
      setBusy(false)
    }
  }

  const preview = mode === 'new' ? newTarget() : null

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Summon a dragon</h2>

        <label>
          Realm
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.path}
                {p.tracker && p.tracker.kind !== 'none' ? ` · ${TRACKER_NAME[p.tracker.kind]}` : ''}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend>What is it for?</legend>
          <label className="radio">
            <input type="radio" checked={!specIt} onChange={() => setPurpose('quest')} />
            <span>
              <b>A quest</b> — you say where it works and what it does
            </span>
          </label>
          <label className="radio">
            <input type="radio" checked={specIt} onChange={() => setPurpose('spec')} />
            <span>
              <b>Write a spec</b> — from an idea to tickets
              <span className="hint block">
                Nothing to type here: it asks what your idea is. You approve the spec, then the tickets.
                {project?.isGit ? ' It works in a new holding of its own.' : ''}
              </span>
            </span>
          </label>
        </fieldset>

        {specIt ? null : (
        <fieldset>
          <legend>Where does it roost?</legend>
          <label className="radio">
            <input type="radio" checked={mode === 'main'} onChange={() => setMode('main')} />
            <span>
              <b>Inside the castle</b> — the repo folder itself, as it is right now
              {project?.isGit ? (mainBranch ? ` (on ${mainBranch})` : '') : ' (not a git repo)'}
              <span className="hint block">No worktree, no fetch. Same as opening a terminal in the folder. Shares files with anything else working there.</span>
            </span>
          </label>
          <label className="radio">
            <input type="radio" checked={mode === 'existing'} disabled={worktrees.length === 0} onChange={() => setMode('existing')} />
            <span>
              <b>An existing holding</b> — a worktree you already have
              <span className="hint block">Its own folder and branch, already on disk.</span>
            </span>
            {mode === 'existing' ? (
              <select value={existingPath} onChange={(e) => setExistingPath(e.target.value)}>
                {worktrees.map((w) => (
                  <option key={w.path} value={w.path}>
                    {w.branch} — {w.path}
                  </option>
                ))}
              </select>
            ) : worktrees.length === 0 ? (
              <span className="hint"> (none yet)</span>
            ) : null}
          </label>
          <label className="radio">
            <input type="radio" checked={mode === 'new'} disabled={!project?.isGit} onChange={() => setMode('new')} />
            <span>
              <b>A new holding</b> — create a worktree on a new branch
              <span className="hint block">
                {remoteBase
                  ? `Fetches origin first, then branches from the latest ${remoteBase}, not your local copy.`
                  : `No remote found, so the branch starts from the castle's current ${mainBranch || 'HEAD'}.`}{' '}
                Own folder, so this dragon never collides with others.
              </span>
            </span>
          </label>
        </fieldset>
        )}

        {mode === 'new' && !specIt ? (
          <fieldset>
            <legend>What is the holding called?</legend>
            <label className="radio">
              <input type="radio" checked={naming === 'issue'} disabled={!trackerReady} onChange={() => setNaming('issue')} />
              <span>
                <b>From {tracker === 'none' ? 'an issue' : `a ${TRACKER_NAME[tracker]} issue`}</b>
                {!trackerReady ? <span className="hint block">This realm has no tracker. Set one in Realms.</span> : null}
              </span>
              {naming === 'issue' && trackerReady && project ? (
                <IssuePicker projectId={project.id} tracker={tracker} selected={issue} onSelect={setIssue} onLoaded={setIssuesState} />
              ) : null}
            </label>
            {naming === 'issue' && trackerReady ? (
              <label className="radio">
                <input type="checkbox" checked={asRun} onChange={(e) => setAsRun(e.target.checked)} />
                <span>
                  <b>Run the implement workflow</b> — the driver takes the ticket through build, checks, review and pull request
                  <span className="hint block">
                    The ticket must be <code>factory:ready</code> with an owner, and the realm needs a contract. One dragon stands for the whole run. On a
                    human-owned ticket it waits for you to build, then runs the checks and reviews on your work.
                  </span>
                </span>
              </label>
            ) : null}
            <label className="radio">
              <input type="radio" checked={naming === 'manual'} onChange={() => setNaming('manual')} />
              <span>
                <b>Name it myself</b>
              </span>
              {naming === 'manual' ? (
                <input type="text" placeholder="branch name, e.g. 42-add-login" value={branch} onChange={(e) => setBranch(e.target.value)} autoFocus />
              ) : null}
            </label>
            <label className="radio">
              <input type="radio" checked={naming === 'draft'} onChange={() => setNaming('draft')} />
              <span>
                <b>Draft, name it later</b> — talk it through first
                <span className="hint block">
                  Folder and branch are named after the dragon. When the idea is clear the dragon files the issue and renames its own branch; the map
                  follows along.
                </span>
              </span>
            </label>
            {typeof preview === 'object' && preview ? (
              <div className="hint">
                Branch <code>{preview.branch}</code> in folder <code>{preview.folder ?? preview.branch}</code>
              </div>
            ) : null}
            {issuesState?.error && naming !== 'issue' ? <div className="hint">{issuesState.error}</div> : null}
          </fieldset>
        ) : null}

        {runIt ? null : (
          <>
        <label>
          Dragon name
          <span className="row">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="ghost" onClick={() => void api.names.random().then(setName)} title="Another name">
              🎲
            </button>
          </span>
        </label>

        {specIt ? null : (
          <>
        <label>
          First quest (optional opening prompt)
          <textarea
            rows={5}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={background ?'What should it do? A background dragon starts on this right away.' : 'Leave empty to start idle and type in the terminal.'}
          />
        </label>

        <label className="radio">
          <input type="checkbox" checked={background} onChange={(e) => setBackground(e.target.checked)} />
          <span>
            <b>Background</b> — keeps flying after Botalot quits
            <span className="hint block">Runs as a Claude Code background session (claude --bg). Click it to attach; Slay stops it, Bury removes it.</span>
          </span>
        </label>
          </>
        )}
          </>
        )}

        {error ? <div className="error">{error}</div> : null}

        <div className="actions">
          <button className="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="primary" onClick={() => void summon()} disabled={busy || !project}>
            {busy ? (runIt ? 'Starting…' : 'Summoning…') : runIt ? 'Start run' : 'Summon'}
          </button>
        </div>
      </div>
    </div>
  )
}
