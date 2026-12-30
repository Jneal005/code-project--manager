import { useState } from 'react'
import type { Db, FocusBlock } from '../lib/types'
import { ALERTS, MIN, dateKey, hasAlerts, nextSlot, overlaps, span, timeKey, timeRange, toRange } from '../lib/focus'
import { ordered } from '../lib/roadmap'

/** reschedule: the block was missed, so suggest a new time for it. date: the day to plan a new block on. */
export type FocusDraft = { block?: FocusBlock; projectId?: string; startNow?: boolean; reschedule?: boolean; date?: string }
export type FocusFields = Pick<FocusBlock, 'project_id' | 'task' | 'starts_at' | 'ends_at' | 'alert_minutes'> & { status?: FocusBlock['status'] }

const LENGTHS = [25, 50, 60, 90]

// New blocks start with the alert picked last time on this device, 10 minutes at first.
const LAST_ALERT = 'cpm.alert'
function lastAlert() {
  try { const v = localStorage.getItem(LAST_ALERT); return v === null ? 10 : Number(v) } catch { return 10 }
}

function initial({ block, projectId, startNow, reschedule, date }: FocusDraft) {
  let from: Date, to: Date
  if (block && reschedule) ({ from, to } = nextSlot(block, Date.now()))
  else if (block) { from = new Date(block.starts_at); to = new Date(block.ends_at) }
  else {
    from = new Date(); from.setSeconds(0, 0)
    // Another day starts at 9 AM; today starts at the next full hour.
    if (date && date !== dateKey(from)) from = toRange(date, '09:00', '10:00')?.from ?? from
    else if (!startNow) from.setHours(from.getHours() + 1, 0)
    to = new Date(+from + 60 * MIN)
  }
  return { project: block?.project_id ?? projectId ?? '', task: block?.task ?? '', date: dateKey(from), from: timeKey(from), to: timeKey(to), alert: block ? block.alert_minutes ?? 0 : lastAlert() }
}

/** Mount it fresh for each block (the parent sets a key), so it always opens with the right values. */
export function FocusForm({ db, draft, onSave, onSkip, onClose }: { db: Db; draft: FocusDraft; onSave: (f: FocusFields) => Promise<boolean>; onSkip?: () => Promise<boolean>; onClose: () => void }) {
  const [f, setF] = useState(() => initial(draft))
  const [busy, setBusy] = useState(false)
  const projects = db.projects.filter(p => !p.archived || p.id === f.project).sort((a, b) => a.name.localeCompare(b.name))
  const steps = ordered(db.roadmap_items.filter(r => r.project_id === f.project && r.status !== 'done'))
  const range = toRange(f.date, f.from, f.to)
  const length = range ? +range.to - +range.from : 0
  const clash = range ? overlaps(db.focus_blocks, +range.from, +range.to, draft.block?.id) : []

  // A block that starts right now has nothing to warn about.
  const alerts = hasAlerts(db.focus_blocks) && !draft.startNow

  const setLength = (min: number, from = f.from) => {
    const r = toRange(f.date, from, from)
    return r ? timeKey(new Date(+r.from + min * MIN)) : f.to
  }

  return (
    <form className="stackf" onSubmit={async e => {
      e.preventDefault()
      if (!range || !f.project) return
      // Keep the exact seconds of an untouched time, such as a block that was started early.
      const keep = (iso: string | undefined, d: Date) => iso && Math.floor(Date.parse(iso) / MIN) * MIN === +d ? iso : d.toISOString()
      setBusy(true)
      const ok = await onSave({ project_id: f.project, task: f.task.trim(), starts_at: keep(draft.block?.starts_at, range.from), ends_at: keep(draft.block?.ends_at, range.to), ...(draft.reschedule && { status: 'planned' }), ...(alerts && { alert_minutes: f.alert || null }) })
      setBusy(false)
      if (ok) onClose()
    }}>
      <div><label htmlFor="fb-project">Project</label>
        <select id="fb-project" required value={f.project} onChange={e => setF({ ...f, project: e.target.value })}>
          <option value="">Pick a project</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></div>
      <div><label htmlFor="fb-task">Feature or task (optional)</label>
        <input id="fb-task" list="fb-steps" maxLength={200} autoComplete="off" placeholder="Edit and upgrade CSS layout" value={f.task} onChange={e => setF({ ...f, task: e.target.value })} />
        <datalist id="fb-steps">{steps.map(s => <option key={s.id} value={s.title} />)}</datalist>
        {steps.length > 0 && <p className="note">Type your own, or pick one of this project's roadmap steps.</p>}</div>
      <div><label htmlFor="fb-date">Date</label>
        <input id="fb-date" type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div>
      <div className="two">
        <div><label htmlFor="fb-from">Start</label>
          <input id="fb-from" type="time" required value={f.from} onChange={e => setF({ ...f, from: e.target.value, to: length && e.target.value ? setLength(length / MIN, e.target.value) : f.to })} /></div>
        <div><label htmlFor="fb-to">End</label>
          <input id="fb-to" type="time" required value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></div>
      </div>
      <div className="chips" role="group" aria-label="Length">
        {LENGTHS.map(m => <button key={m} type="button" className="chip" aria-pressed={length === m * MIN} onClick={() => setF({ ...f, to: setLength(m) })}>{span(m * MIN)}</button>)}
      </div>
      {alerts && <div><label htmlFor="fb-alert">Alert before it starts</label>
        <select id="fb-alert" value={f.alert} onChange={e => {
          setF({ ...f, alert: Number(e.target.value) })
          try { localStorage.setItem(LAST_ALERT, e.target.value) } catch { /* not remembered */ }
        }}>
          <option value={0}>None</option>
          {[...new Set([...ALERTS, ...(f.alert ? [f.alert] : [])])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{m === 60 ? '1 hour' : `${m} minutes`} before</option>)}
        </select></div>}
      {range && <p className="muted" aria-live="polite">{span(length)} long{dateKey(range.from) === dateKey(range.to) ? '' : ', ends the next day'}.</p>}
      {clash.length > 0 && <p className="warn" role="status">Overlaps with {db.projects.find(p => p.id === clash[0].project_id)?.name ?? 'another block'}, {timeRange(clash[0])}. You can still save it.</p>}
      <div className="dacts">
        {onSkip && <button type="button" className="ghost" disabled={busy} onClick={async () => { setBusy(true); const ok = await onSkip(); setBusy(false); if (ok) onClose() }}>Skip it instead</button>}
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="pri" disabled={busy}>{draft.reschedule ? 'Reschedule' : 'Save'}</button>
      </div>
    </form>
  )
}
