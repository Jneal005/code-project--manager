import { useEffect, useReducer, useRef, useState } from 'react'
import { Timer } from 'lucide-react'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { MIN, alarmBlock, barBlock, clock, customMinutes, end, start } from '../lib/focus'
import { useNow } from '../lib/useNow'
import { RING_MS, chime, isRinging, listenForTaps, setAlarm, soundReady, stopAlarm } from '../lib/chime'
import { useEditor } from './Focus'

/** The running timer, shown on every page while a block is live, just finished or about to start. */
export function FocusBar({ db, act }: { db: Db; act: Actions }) {
  const now = useNow()
  const { setDraft, modal } = useEditor(db, act)
  const cur = barBlock(db.focus_blocks, now)
  const b = cur?.block
  const project = db.projects.find(p => p.id === b?.project_id)?.name ?? 'Project'
  const live = cur?.state === 'live'
  const left = live ? clock(end(b!) - now) : ''

  // The alarm follows the block's end time, so adding time moves it.
  useEffect(listenForTaps, [])
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const due = alarmBlock(db.focus_blocks, now, RING_MS)
  const dueKey = due && due.id + '@' + due.ends_at, dueAt = due ? end(due) : 0
  useEffect(() => { setAlarm(dueKey, dueAt) }, [now, dueKey, dueAt])
  useEffect(() => () => setAlarm(null), [])
  const ringing = isRinging()
  const quiet = () => { if (isRinging()) stopAlarm(); redraw() }

  // Chime when a block starts while the page is open, not on page load.
  const key = cur ? cur.block.id + ':' + cur.state : ''
  const prev = useRef<string | null>(null)
  useEffect(() => {
    const was = prev.current
    prev.current = key
    if (!was) return
    const [id, state] = key.split(':')
    if (state === 'live' && was === id + ':upcoming') chime()
  }, [key])

  // The countdown also shows in the browser tab.
  useEffect(() => {
    if (!left) return
    const old = document.title
    return () => { document.title = old }
  }, [Boolean(left)]) // eslint-disable-line react/exhaustive-deps
  useEffect(() => { if (left) document.title = `${left} · ${project}` }, [left, project])

  const pct = live && b ? Math.min(100, ((now - start(b)) / (end(b) - start(b))) * 100) : 0
  // The dialog stays in the same place in the tree, so it keeps what was typed when the bar moves on.
  return <>
    {cur && b && (
      <section className={'fbar ' + cur.state} aria-label="Focus timer">
        <Timer size={24} aria-hidden="true" />
        <div className="fbar-what">
          <span className="fbar-label">{live ? 'Focusing now' : cur.state === 'ended' ? "Time's up. Did you do it?" : 'Starting soon'}</span>
          <span><a href={'#p/' + b.project_id}>{project}</a>{b.task && ': ' + b.task}</span>
        </div>
        {cur.state !== 'ended' && <span className="fbar-clock" role="timer">{live ? left : 'in ' + clock(start(b) - now)}</span>}
        <div className="fbar-acts">
          {ringing && <button type="button" className="fbar-stop" onClick={quiet}>Stop alarm</button>}
          {live && !soundReady() && <button type="button" className="quiet" onClick={redraw}>Turn on alarm sound</button>}
          {cur.state === 'upcoming' ? <button type="button" onClick={() => act.startBlock(b)}>Start now</button> : <>
            <button type="button" onClick={() => { quiet(); act.finishBlock(b, 'done') }}>{live ? 'Finish early' : 'Yes, done'}</button>
            {!live && <button type="button" className="quiet" onClick={() => { quiet(); setDraft({ block: b, reschedule: true }) }}>No, reschedule</button>}
            {/* Long after the end, extending would count the gap as focus time. */}
            {(live || now - end(b) < 10 * MIN) && <AddTime key={b.id} onAdd={m => { quiet(); return act.extendBlock(b, m) }} />}
          </>}
        </div>
        {live && <div className="fbar-track" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>}
      </section>
    )}
    {modal}
  </>
}

/** "+15 min", or any number of minutes J types. */
function AddTime({ onAdd }: { onAdd: (minutes: number) => Promise<boolean> }) {
  const [text, setText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const minutes = customMinutes(text ?? '')
  if (text === null) return <>
    <button type="button" className="quiet" onClick={() => onAdd(15)}>+15 min</button>
    <button type="button" className="quiet" onClick={() => setText('')}>+ Custom</button>
  </>
  return (
    <form className="fbar-add" onSubmit={async e => {
      e.preventDefault()
      if (!minutes || busy) return
      setBusy(true)
      const ok = await onAdd(minutes)
      setBusy(false)
      if (ok) setText(null)
    }} onKeyDown={e => { if (e.key === 'Escape') setText(null) }}>
      <input type="number" inputMode="numeric" min={1} max={600} step={1} required autoFocus aria-label="Minutes to add" placeholder="Min" value={text} onChange={e => setText(e.target.value)} />
      <button type="submit" disabled={busy}>Add time</button>
      <button type="button" className="quiet" onClick={() => setText(null)}>Cancel</button>
    </form>
  )
}
