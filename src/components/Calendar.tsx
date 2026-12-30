import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Flag, History, ListTodo, Timer, type LucideIcon } from 'lucide-react'
import type { Actions } from '../App'
import type { Db, RoadmapItem, Todo } from '../lib/types'
import { dateKey, dayLabel } from '../lib/focus'
import { KINDS, byDay, dayCount, emptyDay, monthWeeks, shiftDay, shiftMonth, validKey, type Day, type Kind } from '../lib/calendar'
import { openTodos } from '../lib/todos'
import { plural, toDate } from '../lib/util'
import { useNow } from '../lib/useNow'
import { Block, useEditor } from './Focus'
import { TodoRow } from './Todos'
import './calendar.css'

const ICONS: Record<Kind, LucideIcon> = { focus: Timer, step: Flag, todo: ListTodo, update: History }
const MAX = 3
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i)) // 2023-01-01 was a Sunday

type Chip = { id: string; kind: Kind; text: string; time?: string; cls: string }

/** The address holds the picked day (#calendar/2026-12-30), so coming back from a project returns to it. */
export function CalendarPage({ db, day, loaded, focusReady, todosReady, act }: { db: Db; day?: string; loaded: boolean; focusReady: boolean; todosReady: boolean; act: Actions }) {
  const now = useNow()
  const todayKey = dateKey(new Date(now))
  const picked = validKey(day) ?? todayKey
  const [hidden, setHidden] = useState<Kind[]>([])
  const { setDraft, modal } = useEditor(db, act)
  const table = useRef<HTMLTableElement>(null)
  const moveFocus = useRef(false)
  const all = useMemo(() => byDay(db), [db])
  const names = useMemo(() => new Map(db.projects.map(p => [p.id, p.name])), [db.projects])
  const weeks = monthWeeks(picked)
  const month = picked.slice(0, 7)

  // Replace, so the Back button leaves the calendar instead of stepping through every day looked at.
  const pick = (key: string) => location.replace('#calendar/' + key)
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    table.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }, [picked])

  const shown = (key: string): Day => {
    const d = all.get(key) ?? emptyDay()
    return { focus: hidden.includes('focus') ? [] : d.focus, step: hidden.includes('step') ? [] : d.step, todo: hidden.includes('todo') ? [] : d.todo, update: hidden.includes('update') ? [] : d.update }
  }
  const chips = (key: string): Chip[] => {
    const d = shown(key), late = key < todayKey
    return [
      ...d.focus.map(b => ({ id: b.id, kind: 'focus' as const, text: names.get(b.project_id) ?? 'Project', time: shortTime(b.starts_at), cls: b.status })),
      ...d.step.map(r => ({ id: r.id, kind: 'step' as const, text: r.title, cls: r.status === 'done' ? 'done' : late ? 'late' : '' })),
      ...d.todo.map(t => ({ id: t.id, kind: 'todo' as const, text: t.title, cls: t.done_at ? 'done' : late ? 'late' : '' })),
      ...d.update.map(u => ({ id: u.id, kind: 'update' as const, text: u.title || names.get(u.project_id) || 'Update', cls: '' })),
    ]
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const to = { ArrowLeft: () => shiftDay(picked, -1), ArrowRight: () => shiftDay(picked, 1), ArrowUp: () => shiftDay(picked, -7), ArrowDown: () => shiftDay(picked, 7), PageUp: () => shiftMonth(picked, -1), PageDown: () => shiftMonth(picked, 1) }[e.key]
    if (!to) return
    e.preventDefault()
    moveFocus.current = true
    pick(to())
  }

  return (
    <main className="band">
      <div className="in">
        <div className="cal-head">
          <h2 aria-live="polite">{toDate(picked)!.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <div className="row">
            <button type="button" className="cal-arrow" aria-label="Previous month" onClick={() => pick(shiftMonth(picked, -1))}><ChevronLeft size={20} aria-hidden="true" /></button>
            <button type="button" onClick={() => pick(todayKey)}>Today</button>
            <button type="button" className="cal-arrow" aria-label="Next month" onClick={() => pick(shiftMonth(picked, 1))}><ChevronRight size={20} aria-hidden="true" /></button>
          </div>
          <div className="chips cal-kinds" role="group" aria-label="Show on the calendar">
            {KINDS.map(({ key, label }) => {
              const Icon = ICONS[key], on = !hidden.includes(key)
              return <button key={key} type="button" className={'cal-kind k-' + key} aria-pressed={on} onClick={() => setHidden(on ? [...hidden, key] : hidden.filter(k => k !== key))}>
                <i aria-hidden="true"><Icon size={14} /></i>{label}</button>
            })}
          </div>
        </div>
        {!loaded ? <p className="muted">Loading…</p> : <div className="cal-body">
          <table className="cal" ref={table} onKeyDown={onKey} aria-label="Month. Arrow keys move between days.">
            <thead><tr>{WEEKDAYS.map(d => <th key={+d} scope="col" aria-label={d.toLocaleDateString(undefined, { weekday: 'long' })}>{d.toLocaleDateString(undefined, { weekday: 'short' })}</th>)}</tr></thead>
            <tbody>{weeks.map(w => <tr key={w[0]}>{w.map(key => {
              const cs = chips(key)
              // Showing "+1 more" would take the same room as the item itself.
              const fit = cs.length > MAX + 1 ? cs.slice(0, MAX) : cs
              return <td key={key}>
                <button type="button" className={'cal-day' + (key.startsWith(month) ? '' : ' out') + (key === todayKey ? ' today' : '')} tabIndex={key === picked ? 0 : -1}
                  aria-pressed={key === picked} aria-current={key === todayKey ? 'date' : undefined} onClick={() => pick(key)}
                  aria-label={`${toDate(key)!.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}, ${cs.length ? plural(cs.length, 'item') : 'nothing'}`}>
                  <span className="cal-n">{Number(key.slice(8))}</span>
                  {fit.map(c => {
                    const Icon = ICONS[c.kind]
                    return <span key={c.id} className={`cal-chip k-${c.kind} ${c.cls}`}><Icon size={13} aria-hidden="true" /><span>{c.time && <b>{c.time} </b>}{c.text}</span></span>
                  })}
                  {cs.length > fit.length && <span className="cal-more">+{cs.length - fit.length} more</span>}
                </button>
              </td>
            })}</tr>)}</tbody>
          </table>
          <DayPanel key={picked} day={picked} items={shown(picked)} hiddenCount={dayCount(all.get(picked) ?? emptyDay()) - dayCount(shown(picked))}
            db={db} now={now} names={names} todosReady={todosReady} act={act}
            onPlan={focusReady ? () => setDraft({ date: picked }) : undefined}
            onEdit={(block, reschedule) => setDraft({ block, reschedule })} />
        </div>}
        {modal}
      </div>
    </main>
  )
}

/** Everything on the picked day, with the same rows and buttons as the Focus and To-do pages. */
function DayPanel({ day, items, hiddenCount, db, now, names, todosReady, act, onPlan, onEdit }: {
  day: string; items: Day; hiddenCount: number; db: Db; now: number; names: Map<string, string>; todosReady: boolean; act: Actions
  onPlan?: () => void; onEdit: (b: Day['focus'][number], reschedule: boolean) => void
}) {
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const undated = openTodos(db.todos).filter(t => !t.due_date)
  const late = day < dateKey(new Date(now))
  const place = async (t: Todo) => {
    setBusy(true)
    await act.updateTodo(t.id, { title: t.title, project_id: t.project_id, due_date: day })
    setBusy(false)
  }
  return (
    <section className="cal-panel" aria-label="Picked day">
      <div className="cal-ph"><h3 aria-live="polite">{dayLabel(day, new Date(now))}</h3>
        {onPlan && <button type="button" className="pri" onClick={onPlan}>+ Plan a block</button>}</div>
      {!dayCount(items) && <p className="muted">{hiddenCount ? `${plural(hiddenCount, 'item')} hidden by the filters above.` : 'Nothing on this day.'}</p>}
      {items.focus.length > 0 && <div className="cal-group"><h4>Focus blocks</h4>
        <ul className="fblocks">{items.focus.map(b => <Block key={b.id} b={b} db={db} now={now} act={act} onEdit={() => onEdit(b, false)} onReschedule={() => onEdit(b, true)} />)}</ul></div>}
      {items.step.length > 0 && <div className="cal-group"><h4>Roadmap deadlines</h4>
        <ul className="steps">{items.step.map(r => <StepRow key={r.id} r={r} name={names.get(r.project_id) ?? 'Project'} late={late} act={act} />)}</ul></div>}
      {items.todo.length > 0 && <div className="cal-group"><h4>To-dos</h4>
        <ul className="steps">{items.todo.map(t => <TodoRow key={t.id} t={t} db={db} act={act} />)}</ul></div>}
      {items.update.length > 0 && <div className="cal-group"><h4>Updates</h4>
        <ul className="feed">{items.update.map(u => <li key={u.id}>
          <a className="when" href={'#p/' + u.project_id}>{names.get(u.project_id) ?? 'Project'}{u.version && ' ' + u.version}</a>
          {u.title && <p className="t">{u.title}</p>}{u.body && <p className="b">{u.body}</p>}
        </li>)}</ul></div>}
      {todosReady && <div className="cal-group cal-add">
        <form onSubmit={async e => {
          e.preventDefault()
          if (!title.trim()) return
          setBusy(true)
          const ok = await act.addTodo({ title: title.trim(), project_id: null, due_date: day })
          setBusy(false)
          if (ok) setTitle('')
        }}>
          <label htmlFor="cal-todo">Add a to-do for this day</label>
          <div className="addrow"><input id="cal-todo" required maxLength={140} autoComplete="off" value={title} onChange={e => setTitle(e.target.value)} />
            <button type="submit" disabled={busy}>Add</button></div>
        </form>
        {undated.length > 0 && <details><summary>Schedule one of your {plural(undated.length, 'undated to-do')}</summary>
          <ul className="cal-undated">{undated.map(t => <li key={t.id}><span>{t.title}</span>
            <button type="button" disabled={busy} aria-label={`Put "${t.title}" on this day`} onClick={() => place(t)}>Put here</button></li>)}</ul></details>}
      </div>}
    </section>
  )
}

function StepRow({ r, name, late, act }: { r: RoadmapItem; name: string; late: boolean; act: Actions }) {
  const [busy, setBusy] = useState(false)
  const done = r.status === 'done'
  return (
    <li className={'step' + (done ? ' done' : '')}>
      <input type="checkbox" aria-label={`Mark "${r.title}" done`} checked={done} disabled={busy}
        onChange={async e => { setBusy(true); await act.updateRoadmap(r, { status: e.target.checked ? 'done' : 'todo' }); setBusy(false) }} />
      <div className="step-main"><span className="step-title">{r.title}</span>
        <div className="meta"><a href={'#p/' + r.project_id}>{name}</a>{r.is_milestone && <span>Milestone</span>}{late && !done && <span className="warn">Past due</span>}</div></div>
    </li>
  )
}

function shortTime(iso: string) {
  const d = new Date(iso)
  return d.toLocaleTimeString(undefined, d.getMinutes() ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' })
}
