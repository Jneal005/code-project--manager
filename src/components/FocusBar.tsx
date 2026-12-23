import { useEffect, useRef } from 'react'
import { Timer } from 'lucide-react'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { MIN, barBlock, clock, end, start } from '../lib/focus'
import { useNow } from '../lib/useNow'
import { chime } from '../lib/chime'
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

  // Chime when a block starts or runs out while the page is open, not on page load.
  const key = cur ? cur.block.id + ':' + cur.state : ''
  const prev = useRef<string | null>(null)
  useEffect(() => {
    const was = prev.current
    prev.current = key
    if (!was) return
    const [id, state] = key.split(':')
    if ((state === 'live' || state === 'ended') && was.startsWith(id + ':')) chime(state === 'live' ? 'start' : 'end')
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
          {cur.state === 'upcoming' ? <button type="button" onClick={() => act.startBlock(b)}>Start now</button> : <>
            <button type="button" onClick={() => act.finishBlock(b, 'done')}>{live ? 'Finish early' : 'Yes, done'}</button>
            {!live && <button type="button" className="quiet" onClick={() => setDraft({ block: b, reschedule: true })}>No, reschedule</button>}
            {/* Long after the end, extending would count the gap as focus time. */}
            {(live || now - end(b) < 10 * MIN) && <button type="button" className="quiet" onClick={() => act.extendBlock(b, 15)}>+15 min</button>}
          </>}
        </div>
        {live && <div className="fbar-track" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>}
      </section>
    )}
    {modal}
  </>
}
