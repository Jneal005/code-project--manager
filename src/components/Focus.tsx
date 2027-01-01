import { useState } from 'react'
import type { Actions } from '../App'
import type { Db, FocusBlock } from '../lib/types'
import { MIN, blockState, clock, dateKey, dayLabel, end, focusedMs, span, start, timeRange, weekStart } from '../lib/focus'
import { useNow } from '../lib/useNow'
import { testAlarm } from '../lib/chime'
import { SetupPanel } from './SetupPanel'
import { FocusForm, type FocusDraft } from './FocusForm'
import { Modal } from './Modal'
import { Daily } from './Daily'
import { Notify } from './Notify'
import { Telegram } from './Telegram'
import './focus.css'

type Props = { db: Db; ready: boolean; act: Actions }

export function useEditor(db: Db, act: Actions) {
  const [draft, setDraft] = useState<FocusDraft | null>(null)
  const close = () => setDraft(null)
  const modal = (
    <Modal open={!!draft} onClose={close} title={draft?.reschedule ? 'Reschedule focus block' : draft?.block ? 'Edit focus block' : draft?.startNow ? 'Start focusing' : 'Plan a focus block'}>
      {draft && <FocusForm db={db} draft={draft} onClose={close} onSave={f => act.saveBlock(f, draft.block)}
        onSkip={draft.reschedule && draft.block?.status === 'planned' ? () => act.finishBlock(draft.block!, 'skipped') : undefined} />}
    </Modal>
  )
  return { setDraft, modal }
}

/** The Focus page: plan blocks, see each day, and check in on finished ones. */
export function FocusPage({ db, ready, todosReady, loaded, act }: Props & { todosReady: boolean; loaded: boolean }) {
  const now = useNow()
  const { setDraft, modal } = useEditor(db, act)
  const today = new Date(now), todayKey = dateKey(today)
  const blocks = [...db.focus_blocks].sort((a, b) => start(a) - start(b))
  const waiting = blocks.filter(b => blockState(b, now) === 'ended')
  const rest = blocks.filter(b => blockState(b, now) !== 'ended')
  const keyOf = (b: FocusBlock) => dateKey(new Date(b.starts_at))
  // A block from last night that is still running stays with today.
  const isPast = (b: FocusBlock) => keyOf(b) < todayKey && blockState(b, now) !== 'live'
  const ahead = rest.filter(b => !isPast(b)), past = rest.filter(isPast).reverse()
  const days = [...new Set([todayKey, ...ahead.map(keyOf)])].sort()
  const planned = blocks.filter(b => keyOf(b) === todayKey && b.status !== 'skipped').reduce((n, b) => n + end(b) - start(b), 0)
  const list = (bs: FocusBlock[], date = false) => (
    <ul className="fblocks">{bs.map(b => <Block key={b.id} b={b} db={db} now={now} date={date} act={act} onEdit={() => setDraft({ block: b })} onReschedule={() => setDraft({ block: b, reschedule: true })} />)}</ul>
  )

  return (
    <main className="band">
      <div className="in mid">
        <div className="fhead">
          <h2>Focus</h2>
          {ready && loaded && <div className="row">
            <button type="button" className="pri" onClick={() => setDraft({})}>+ Plan a block</button>
            <button type="button" onClick={() => setDraft({ startNow: true })}>Start now</button>
          </div>}
        </div>
        {!loaded ? <p className="muted">Loading…</p> : !ready ? <SetupPanel db={db} act={act}>
          Focus blocks need a new table in your database.
        </SetupPanel> : <>
          <Notify db={db} act={act} todosReady={todosReady} />
          <Telegram />
          <Daily db={db} act={act} />
          <div className="figs">
            <div className="fig"><b>{span(planned)}</b><span>Planned today</span></div>
            <div className="fig"><b>{span(focusedMs(blocks, weekStart(today)))}</b><span>Done this week</span></div>
          </div>
          {waiting.length > 0 && <section className="fday"><h3>How did these go?</h3>{list(waiting, true)}</section>}
          {days.map(k => {
            const bs = ahead.filter(b => keyOf(b) === k || (k === todayKey && keyOf(b) < k))
            return <section key={k} className="fday"><h3>{dayLabel(k, today)}</h3>
              {bs.length ? list(bs) : <p className="muted">{waiting.some(b => keyOf(b) === k) ? 'Nothing else planned today.' : 'Nothing planned today. Plan a block to set time aside for a project.'}</p>}
            </section>
          })}
          {past.length > 0 && <details className="fday"><summary>Earlier ({past.length})</summary>{list(past, true)}</details>}
          <p className="note">The timer starts by itself at the start time. When time is up, an alarm rings for up to a minute while this site is open in a tab. <button type="button" className="ghost inline" onClick={testAlarm}>Test the alarm</button></p>
        </>}
        {modal}
      </div>
    </main>
  )
}

/** The same blocks on one project's page. */
export function ProjectFocus({ db, ready, act, projectId }: Props & { projectId: string }) {
  const now = useNow()
  const { setDraft, modal } = useEditor(db, act)
  if (!ready) return null
  const mine = db.focus_blocks.filter(b => b.project_id === projectId).sort((a, b) => start(a) - start(b))
  const open = mine.filter(b => b.status === 'planned')
  const done = focusedMs(mine)
  return (
    <section className="roadmap">
      <div className="rm-head"><h3>Focus time</h3><span className="muted">{done ? `${span(done)} done so far` : 'No finished blocks yet'}</span></div>
      {open.length > 0 && <ul className="fblocks">{open.map(b => <Block key={b.id} b={b} db={db} now={now} date hideProject act={act} onEdit={() => setDraft({ block: b })} onReschedule={() => setDraft({ block: b, reschedule: true })} />)}</ul>}
      <div className="row">
        <button type="button" onClick={() => setDraft({ projectId })}>+ Plan a block</button>
        <button type="button" className="ghost" onClick={() => setDraft({ projectId, startNow: true })}>Start now</button>
      </div>
      {modal}
    </section>
  )
}

export function Block({ b, db, now, date, hideProject, act, onEdit, onReschedule }: { b: FocusBlock; db: Db; now: number; date?: boolean; hideProject?: boolean; act: Actions; onEdit: () => void; onReschedule: () => void }) {
  const s = blockState(b, now)
  const name = db.projects.find(p => p.id === b.project_id)?.name ?? 'Project'
  return (
    <li className={'fblock ' + s}>
      <div className="fb-time">
        {date && <span>{dayLabel(dateKey(new Date(b.starts_at)), new Date(now))}</span>}
        <b>{timeRange(b)}</b>
        <span className="muted">{s === 'live' ? clock(end(b) - now) + ' left' : span(end(b) - start(b))}</span>
      </div>
      <div className="fb-what">
        {!hideProject && <a href={'#p/' + b.project_id}>{name}</a>}
        {(b.task || hideProject) && <span>{b.task || 'No task written'}</span>}
        {s === 'upcoming' && b.alert_minutes && <span className="muted">Alert {span(b.alert_minutes * MIN)} before</span>}
      </div>
      <div className="row">
        {(s === 'done' || s === 'skipped') && <span className="tag">{s === 'done' ? '✓ Done' : 'Skipped'}</span>}
        {s === 'upcoming' && <button type="button" onClick={() => act.startBlock(b)}>Start now</button>}
        {s === 'live' && <button type="button" onClick={() => act.finishBlock(b, 'done')}>Finish early</button>}
        {s === 'ended' && <>
          <button type="button" className="pri" onClick={() => act.finishBlock(b, 'done')}>Done</button>
          <button type="button" onClick={onReschedule}>No, reschedule</button>
        </>}
        {s === 'skipped' && <button type="button" onClick={onReschedule}>Reschedule</button>}
        <button type="button" className="ghost" onClick={onEdit}>Edit</button>
        <button type="button" className="ghost" aria-label={`Delete focus block for ${name}`} onClick={() => confirm('Delete this focus block?') && act.deleteBlock(b.id)}>✕</button>
      </div>
    </li>
  )
}
