import { useState, type FormEvent } from 'react'
import type { Actions } from '../App'
import type { Db, Problem, Severity } from '../lib/types'
import { SEVERITIES, STATUSES, groupProblems, severityLabel } from '../lib/problems'
import { fmtDate, plural, toDate } from '../lib/util'
import './problems.css'

export type ProblemFields = Pick<Problem, 'title' | 'project_id' | 'severity'>

/** The Problems page: bugs and blockers across every project, with what fixed them. */
export function ProblemsPage({ db, loaded, act }: { db: Db; loaded: boolean; act: Actions }) {
  const [only, setOnly] = useState('')
  const withProblems = db.projects.filter(p => db.problems.some(x => x.project_id === p.id)).sort((a, b) => a.name.localeCompare(b.name))
  // The picked project's last problem may have been deleted since.
  const filter = withProblems.some(p => p.id === only) ? only : ''
  const shown = filter ? db.problems.filter(p => p.project_id === filter) : db.problems

  return (
    <main className="band">
      <div className="in mid">
        <div className="tdhead">
          <h2>Problems</h2>
          <p className="muted">Bugs and blockers in your projects, and what fixed them.</p>
        </div>
        {!loaded ? <p className="muted">Loading…</p> : <>
          <ProblemForm db={db} label="Add problem" onSave={act.addProblem} />
          {!db.problems.length && <p className="muted tdempty">No problems recorded. When something breaks or blocks you, add it above.</p>}
          {withProblems.length > 1 && <div className="pbtools">
            <label htmlFor="pb-filter">Show</label>
            <select id="pb-filter" value={filter} onChange={e => setOnly(e.target.value)}>
              <option value="">All projects</option>
              {withProblems.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>}
          <ProblemList db={db} problems={shown} act={act} />
        </>}
      </div>
    </main>
  )
}

/** One project's problems, on that project's page. */
export function ProjectProblems({ db, projectId, act }: { db: Db; projectId: string; act: Actions }) {
  const [adding, setAdding] = useState(false)
  const mine = db.problems.filter(p => p.project_id === projectId)
  const open = mine.filter(p => p.status !== 'solved').length
  return (
    <section className="roadmap">
      <div className="rm-head"><h3>Problems</h3>
        <span className="muted">{!mine.length ? 'None recorded' : open ? plural(open, 'open problem') : 'All solved'}</span>
        <a href="#problems">See all problems</a></div>
      {adding
        ? <ProblemForm db={db} projectId={projectId} label="Add problem" onCancel={() => setAdding(false)}
            onSave={async (f, d) => { const ok = await act.addProblem(f, d); if (ok) setAdding(false); return ok }} />
        : <div><button type="button" onClick={() => setAdding(true)}>Add a problem</button></div>}
      {mine.length > 0 && <ProblemList db={db} problems={mine} act={act} hideProject />}
    </section>
  )
}

/** One flat list with headings inside it, so a row keeps its half-typed text when a new status moves it. */
function ProblemList({ db, problems, act, hideProject }: { db: Db; problems: Problem[]; act: Actions; hideProject?: boolean }) {
  const [showSolved, setShowSolved] = useState(false)
  const g = groupProblems(problems)
  if (!problems.length) return null
  const head = (key: string, title: string, n: number) => <li key={'h-' + key} className="pbgroup"><h3>{title} <span className="muted">{n}</span></h3></li>
  const row = (p: Problem) => <ProblemRow key={p.id} p={p} db={db} act={act} hideProject={hideProject} />
  return (
    <ul className="pblist">
      {[
        ...(g.investigating.length ? [head('i', 'Investigating', g.investigating.length), ...g.investigating.map(row)] : []),
        ...(g.open.length ? [head('o', 'Open', g.open.length), ...g.open.map(row)] : []),
        ...(g.solved.length ? [
          <li key="h-s" className="pbgroup"><button type="button" aria-expanded={showSolved} onClick={() => setShowSolved(!showSolved)}>{showSolved ? 'Hide' : 'Show'} solved ({g.solved.length})</button></li>,
          ...(showSolved ? g.solved.map(row) : []),
        ] : []),
      ]}
    </ul>
  )
}

function ProblemForm({ db, problem, projectId, label, onSave, onCancel }: {
  db: Db; problem?: Problem; projectId?: string; label: string
  onSave: (f: ProblemFields, details: string) => Promise<boolean>; onCancel?: () => void
}) {
  const blank = { title: '', project: projectId ?? '', severity: 'medium' as Severity, details: '' }
  const [f, setF] = useState(problem ? { ...blank, title: problem.title, project: problem.project_id, severity: problem.severity } : blank)
  const [busy, setBusy] = useState(false)
  const id = 'pb-' + (problem?.id ?? 'new')
  const projects = db.projects.filter(p => !p.archived || p.id === f.project).sort((a, b) => a.name.localeCompare(b.name))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const title = f.title.trim(); if (!title || !f.project) return
    setBusy(true)
    const ok = await onSave({ title, project_id: f.project, severity: f.severity }, f.details.trim())
    setBusy(false)
    if (ok && !problem) setF({ ...blank, project: f.project })
  }
  return (
    <form className="addstep pbform" onSubmit={submit}>
      <div className="grow"><label htmlFor={id}>{problem ? 'Problem' : 'What is wrong?'}</label>
        <input id={id} required maxLength={140} autoFocus={!!problem || !!projectId} placeholder="Login page is blank on my phone" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
      {!projectId && <div className="pbproject"><label htmlFor={id + '-p'}>Project</label>
        <select id={id + '-p'} required value={f.project} onChange={e => setF({ ...f, project: e.target.value })}>
          <option value="">Choose a project</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></div>}
      <div><label htmlFor={id + '-s'}>Severity</label>
        <select id={id + '-s'} value={f.severity} onChange={e => setF({ ...f, severity: e.target.value as Severity })}>
          {SEVERITIES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select></div>
      {!problem && <div className="full"><label htmlFor={id + '-d'}>Details (optional)</label>
        <textarea id={id + '-d'} placeholder="What happened, and what did you expect? Saved as the first comment." value={f.details} onChange={e => setF({ ...f, details: e.target.value })} /></div>}
      <button type="submit" className="pri" disabled={busy}>{label}</button>
      {onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}
    </form>
  )
}

function ProblemRow({ p, db, act, hideProject }: { p: Problem; db: Db; act: Actions; hideProject?: boolean }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  /** The solution box: 'solve' also marks it solved. */
  const [writing, setWriting] = useState<'solve' | 'edit' | null>(null)
  const [solution, setSolution] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const project = db.projects.find(x => x.id === p.project_id)
  const cms = db.comments.filter(c => c.parent_type === 'problem' && c.parent_id === p.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const issue = db.github_items.find(g => g.problem_id === p.id && g.url.startsWith('https://github.com/'))
  const run = async (fn: () => Promise<boolean>) => { setBusy(true); const ok = await fn(); setBusy(false); return ok }
  const write = (mode: 'solve' | 'edit') => { setSolution(p.solution); setWriting(mode) }

  if (editing) return <li><ProblemForm db={db} problem={p} label="Save" onCancel={() => setEditing(false)}
    onSave={async f => { const ok = await act.updateProblem(p.id, f); if (ok) setEditing(false); return ok }} /></li>

  return (
    <li className={`pbrow ${p.severity} ${p.status}`}>
      <div className="pbtop">
        <div className="pbmain">
          <b>{p.title}</b>
          <div className="meta">
            <span className={'tag sev ' + p.severity}>{severityLabel(p.severity)}</span>
            {project && !hideProject && <a href={'#p/' + project.id}>{project.name}</a>}
            <span>{p.status === 'solved' && p.solved_at ? 'Solved ' + fmtDate(toDate(p.solved_at)) : 'Added ' + fmtDate(toDate(p.created_at))}</span>
            {issue && <a href={issue.url} target="_blank" rel="noreferrer">GitHub issue #{issue.number}</a>}
          </div>
        </div>
        <select aria-label={`Status of "${p.title}"`} value={writing === 'solve' ? 'solved' : p.status} disabled={busy} onChange={e => {
          const to = e.target.value as Problem['status']
          // Solving asks what fixed it first; nothing is saved until then.
          if (to === 'solved' && p.status !== 'solved') return write('solve')
          setWriting(null)
          if (to !== p.status) run(() => act.setProblemStatus(p, to))
        }}>{STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        <button type="button" className="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : cms.length ? plural(cms.length, 'comment') : 'Comment'}</button>
      </div>

      {writing ? (
        <form className="pbsol" onSubmit={async e => {
          e.preventDefault()
          const text = solution.trim()
          if (await run(() => writing === 'solve' ? act.setProblemStatus(p, 'solved', text) : act.updateProblem(p.id, { solution: text }))) setWriting(null)
        }}>
          <label htmlFor={'sol-' + p.id}>What fixed it?</label>
          <textarea id={'sol-' + p.id} autoFocus placeholder="Write it for yourself, for the next time this happens." value={solution} onChange={e => setSolution(e.target.value)} />
          <div className="row"><button type="submit" className="pri" disabled={busy}>{writing === 'solve' ? 'Mark solved' : 'Save solution'}</button>
            <button type="button" className="ghost" onClick={() => setWriting(null)}>Cancel</button></div>
        </form>
      ) : p.solution ? (
        <div className="pbsol"><h4>{p.status === 'solved' ? 'Solution' : 'Earlier solution'}</h4><p>{p.solution}</p>
          <div><button type="button" className="ghost inline small" onClick={() => write('edit')}>Edit solution</button></div></div>
      ) : p.status === 'solved' && <div><button type="button" className="ghost inline small" onClick={() => write('edit')}>Add the solution</button></div>}

      {open && <div className="pbmore">
        {cms.length > 0 && <ul className="feed">
          {cms.map(c => <li key={c.id} className="c"><div><div className="when">{fmtDate(toDate(c.created_at))}</div><div className="b">{c.body}</div></div>
            <button type="button" className="ghost" aria-label="Delete comment" onClick={() => confirm('Delete this comment?') && act.deleteComment(c.id)}>✕</button></li>)}
        </ul>}
        <form className="stackf" onSubmit={async e => { e.preventDefault(); const t = comment.trim(); if (t && await run(() => act.addComment(p.id, t, 'problem'))) setComment('') }}>
          <textarea required aria-label={`Comment on "${p.title}"`} placeholder="What have you tried or found out?" value={comment} onChange={e => setComment(e.target.value)} />
          <div className="row"><button type="submit" className="pri" disabled={busy}>Post comment</button>
            <button type="button" className="ghost" onClick={() => setEditing(true)}>Edit problem</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => confirm(`Delete "${p.title}", with its comments and solution?`) && run(() => act.deleteProblem(p.id))}>Delete problem</button></div>
        </form>
      </div>}
    </li>
  )
}
