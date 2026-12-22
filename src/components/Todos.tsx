import { useState, type FormEvent } from 'react'
import type { Actions } from '../App'
import type { Db, Todo } from '../lib/types'
import { groupTodos, openTodos } from '../lib/todos'
import { fmtDate, plural, toDate, today } from '../lib/util'
import { SetupPanel } from './SetupPanel'
import setupSql from '../../supabase/migrations/0005_todos.sql?raw'
import './todos.css'

export type TodoFields = Pick<Todo, 'title' | 'project_id' | 'due_date'>
const BLANK = { title: '', project: '', due: '' }

/** The To-do page: quick tasks across every project, or for none. */
export function TodoPage({ db, ready, loaded, act }: { db: Db; ready: boolean; loaded: boolean; act: Actions }) {
  const g = groupTodos(db.todos, today())
  const left = db.todos.length - g.done.length
  const sections = [
    { title: 'Overdue', items: g.overdue }, { title: 'Today', items: g.today },
    { title: 'Coming up', items: g.upcoming }, { title: 'No date', items: g.undated },
  ].filter(s => s.items.length)
  const list = (ts: Todo[]) => <ul className="steps">{ts.map(t => <Row key={t.id} t={t} db={db} act={act} />)}</ul>

  return (
    <main className="band">
      <div className="in">
        <button type="button" className="ghost back" onClick={() => act.go('')}>← Library</button>
        <div className="tdhead">
          <h2>To-do</h2>
          <p className="muted">Quick tasks and errands. Steps that build a project go on its roadmap.</p>
        </div>
        {!loaded ? <p className="muted">Loading…</p> : !ready ? (
          <SetupPanel sql={setupSql} recheck={() => act.refresh(['todos'])} notYet="Not there yet. If you just ran it, wait a few seconds and check again.">
            The to-do list needs one new table in your database. Your projects are not changed.
          </SetupPanel>
        ) : <>
          <TodoForm db={db} label="Add" onSave={act.addTodo} />
          {!left && <p className="muted tdempty">{g.done.length ? 'All done. Nothing left on your list.' : 'Nothing on your list yet. Add your first task above.'}</p>}
          {sections.map(s => <section key={s.title} className="tdgroup"><h3>{s.title} <span className="muted">{s.items.length}</span></h3>{list(s.items)}</section>)}
          {g.done.length > 0 && <details className="tdgroup"><summary>Done ({g.done.length})</summary>{list(g.done)}</details>}
        </>}
      </div>
    </main>
  )
}

/** Open to-dos linked to one project, on that project's page. Hidden when there are none. */
export function ProjectTodos({ db, projectId, act }: { db: Db; projectId: string; act: Actions }) {
  const mine = openTodos(db.todos.filter(t => t.project_id === projectId))
  if (!mine.length) return null
  return (
    <section className="roadmap">
      <div className="rm-head"><h3>To-dos</h3><span className="muted">{plural(mine.length, 'quick task')} left</span><a href="#todo">Open to-do list</a></div>
      <ul className="steps">{mine.map(t => <Row key={t.id} t={t} db={db} act={act} hideProject />)}</ul>
    </section>
  )
}

function TodoForm({ db, todo, label, onSave, onCancel }: { db: Db; todo?: Todo; label: string; onSave: (f: TodoFields) => Promise<boolean>; onCancel?: () => void }) {
  const [f, setF] = useState(todo ? { title: todo.title, project: todo.project_id ?? '', due: todo.due_date ?? '' } : BLANK)
  const [busy, setBusy] = useState(false)
  const id = 'td-' + (todo?.id ?? 'new')
  const projects = db.projects.filter(p => !p.archived || p.id === f.project).sort((a, b) => a.name.localeCompare(b.name))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const title = f.title.trim(); if (!title) return
    setBusy(true)
    const ok = await onSave({ title, project_id: f.project || null, due_date: f.due || null })
    setBusy(false)
    if (ok && !todo) setF(BLANK)
  }
  return (
    <form className="addstep" onSubmit={submit}>
      <div className="grow"><label htmlFor={id}>{todo ? 'Task' : 'New task'}</label>
        <input id={id} required maxLength={140} autoFocus={!!todo} placeholder="Renew the domain name" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
      <div className="tdproject"><label htmlFor={id + '-p'}>Project (optional)</label>
        <select id={id + '-p'} value={f.project} onChange={e => setF({ ...f, project: e.target.value })}>
          <option value="">No project</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></div>
      <div><label htmlFor={id + '-d'}>Due (optional)</label>
        <input id={id + '-d'} type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} /></div>
      <button type="submit" className="pri" disabled={busy}>{label}</button>
      {onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}
    </form>
  )
}

function Row({ t, db, act, hideProject }: { t: Todo; db: Db; act: Actions; hideProject?: boolean }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const project = db.projects.find(p => p.id === t.project_id)
  const day = today()
  const late = !t.done_at && t.due_date && t.due_date < day
  if (editing) return <li><TodoForm db={db} todo={t} label="Save" onCancel={() => setEditing(false)}
    onSave={async f => { const ok = await act.updateTodo(t.id, f); if (ok) setEditing(false); return ok }} /></li>
  return (
    <li className={'step' + (t.done_at ? ' done' : '')}>
      <input type="checkbox" aria-label={`Mark "${t.title}" done`} checked={!!t.done_at} disabled={busy}
        onChange={async e => { setBusy(true); await act.checkTodo(t, e.target.checked); setBusy(false) }} />
      <div className="step-main">
        <span className="step-title">{t.title}</span>
        {((project && !hideProject) || t.due_date) && <div className="meta">
          {project && !hideProject && <a href={'#p/' + project.id}>{project.name}</a>}
          {t.due_date && <span className={late ? 'warn' : ''}>{late ? 'Was due ' : 'Due '}{t.due_date === day ? 'today' : fmtDate(toDate(t.due_date))}</span>}
        </div>}
      </div>
      <div className="step-acts">
        {project && !t.done_at && <button type="button" className="ghost" disabled={busy} title={`Turn this into a step on ${project.name}'s roadmap`}
          onClick={async () => { setBusy(true); await act.todoToRoadmap(t, project.id, db); setBusy(false) }}>Move to roadmap</button>}
        <button type="button" className="ghost" onClick={() => setEditing(true)}>Edit</button>
        <button type="button" className="ghost" aria-label={`Delete "${t.title}"`} onClick={() => confirm(`Delete the task "${t.title}"?`) && act.deleteTodo(t.id)}>✕</button>
      </div>
    </li>
  )
}
