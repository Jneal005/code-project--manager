import { useState } from 'react'
import type { Actions } from '../App'
import type { Db, RoadmapItem } from '../lib/types'
import { PRIORITIES, nextStep, ordered, priorityLabel } from '../lib/roadmap'
import { fmtDate, toDate } from '../lib/util'

const STATUS = [
  { value: 'todo', label: 'To do' },
  { value: 'doing', label: 'In progress' },
  { value: 'done', label: 'Done' },
] as const

export function Roadmap({ db, projectId, act }: { db: Db; projectId: string; act: Actions }) {
  const items = ordered(db.roadmap_items.filter(r => r.project_id === projectId))
  const next = nextStep(items)
  const milestones = items.filter(i => i.is_milestone)
  const [f, setF] = useState({ title: '', is_milestone: false, priority: 2, due_date: '' })
  const [busy, setBusy] = useState(false)

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= items.length) return
    act.swapRoadmap(items[i], items[j], i, j)
  }

  return (
    <section className="roadmap">
      <div className="rm-head">
        <h3>Roadmap</h3>
        <span className="muted">{items.filter(i => i.status === 'done').length} of {items.length} steps done</span>
      </div>

      {next ? (
        <div className="next">
          <span className="next-label">Next up</span>
          <b>{next.item.title}</b>
          <span className="muted">{next.why}.{next.item.due_date && (next.overdue ? ` Was due ${fmtDate(toDate(next.item.due_date))}.` : ` Due ${fmtDate(toDate(next.item.due_date))}.`)}</span>
          {next.item.status === 'todo' && <button type="button" onClick={() => act.updateRoadmap(next.item, { status: 'doing' })}>Start it</button>}
          {next.item.status === 'doing' && <button type="button" className="pri" onClick={() => act.updateRoadmap(next.item, { status: 'done' })}>Mark done</button>}
        </div>
      ) : items.length ? <div className="next done-all"><b>Every step is done.</b><span className="muted">Add the next milestone below.</span></div> : null}

      {milestones.length > 0 && (
        <ol className="timeline" aria-label="Milestones">
          {milestones.map(m => (
            <li key={m.id} className={m.status}>
              <span className="dot" aria-hidden="true" />
              <span className="tl-title">{m.title}</span>
              <span className="tl-date">{m.status === 'done' ? 'Done' : m.due_date ? fmtDate(toDate(m.due_date)) : 'No date'}</span>
            </li>
          ))}
        </ol>
      )}

      <ul className="steps">
        {items.map((it, i) => <Step key={it.id} it={it} first={i === 0} last={i === items.length - 1} isNext={next?.item.id === it.id}
          onMove={d => move(i, d)} act={act} />)}
        {!items.length && <li className="muted empty-li">No steps yet. Add the first milestone below. Milestones fill the progress bar.</li>}
      </ul>

      <form className="addstep" onSubmit={async e => {
        e.preventDefault()
        const title = f.title.trim(); if (!title) return
        setBusy(true)
        const pos = items.length ? Math.max(...items.map(x => x.position)) + 1 : 0
        const ok = await act.addRoadmap({ project_id: projectId, title, is_milestone: f.is_milestone, priority: f.priority, due_date: f.due_date || null, position: pos })
        setBusy(false)
        if (ok) setF({ ...f, title: '', due_date: '' })
      }}>
        <div className="grow"><label htmlFor="rm-title">New step</label>
          <input id="rm-title" maxLength={140} placeholder="Build the sign-up page" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
        <div><label htmlFor="rm-pri">Priority</label>
          <select id="rm-pri" value={f.priority} onChange={e => setF({ ...f, priority: Number(e.target.value) })}>
            {PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select></div>
        <div><label htmlFor="rm-due">Due (optional)</label>
          <input id="rm-due" type="date" value={f.due_date} onChange={e => setF({ ...f, due_date: e.target.value })} /></div>
        <label className="chk"><input type="checkbox" checked={f.is_milestone} onChange={e => setF({ ...f, is_milestone: e.target.checked })} /> Milestone</label>
        <button type="submit" className="pri" disabled={busy}>Add step</button>
      </form>
    </section>
  )
}

function Step({ it, first, last, isNext, onMove, act }: { it: RoadmapItem; first: boolean; last: boolean; isNext: boolean; onMove: (d: -1 | 1) => void; act: Actions }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(it.title)
  const due = toDate(it.due_date)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const overdue = it.status !== 'done' && due && due < today
  return (
    <li className={'step ' + it.status + (isNext ? ' is-next' : '')}>
      <input type="checkbox" aria-label={`Mark "${it.title}" done`} checked={it.status === 'done'}
        onChange={e => act.updateRoadmap(it, { status: e.target.checked ? 'done' : 'todo' })} />
      <div className="step-main">
        {editing ? (
          <form className="addrow" onSubmit={async e => { e.preventDefault(); const t = title.trim(); if (t && await act.updateRoadmap(it, { title: t }, false)) setEditing(false) }}>
            <input aria-label="Step title" value={title} maxLength={140} onChange={e => setTitle(e.target.value)} autoFocus />
            <button type="submit">Save</button>
            <button type="button" className="ghost" onClick={() => { setTitle(it.title); setEditing(false) }}>Cancel</button>
          </form>
        ) : <span className="step-title">{it.is_milestone && <span className="star" title="Milestone">★ </span>}{it.title}</span>}
        <div className="step-meta">
          <select aria-label="Status" value={it.status} onChange={e => act.updateRoadmap(it, { status: e.target.value as RoadmapItem['status'] })}>
            {STATUS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <select aria-label="Priority" value={it.priority} onChange={e => act.updateRoadmap(it, { priority: Number(e.target.value) }, false)}>
            {PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.label} priority</option>)}
          </select>
          <input type="date" aria-label="Due date" value={it.due_date ?? ''} onChange={e => act.updateRoadmap(it, { due_date: e.target.value || null }, false)} />
          {overdue && <span className="warn">Overdue</span>}
          {!overdue && it.priority >= 3 && it.status !== 'done' && <span className="tag">{priorityLabel(it.priority)}</span>}
        </div>
      </div>
      <div className="step-acts">
        <button type="button" className="ghost" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}>↑</button>
        <button type="button" className="ghost" aria-label="Move down" disabled={last} onClick={() => onMove(1)}>↓</button>
        <button type="button" className="ghost" aria-pressed={it.is_milestone} title="Milestones fill the progress bar"
          onClick={() => act.updateRoadmap(it, { is_milestone: !it.is_milestone })}>{it.is_milestone ? 'Unmark milestone' : 'Make milestone'}</button>
        <button type="button" className="ghost" onClick={() => setEditing(true)}>Rename</button>
        <button type="button" className="ghost" aria-label="Delete step" onClick={() => confirm(`Delete the step "${it.title}"?`) && act.deleteRoadmap(it.id)}>✕</button>
      </div>
    </li>
  )
}
