import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Actions } from '../App'
import { LANES, type Db, type Lane, type Project } from '../lib/types'
import { nextStep } from '../lib/roadmap'
import { hasLanes, roleLabel, stageLabel, stats } from '../lib/util'
import { baseUrl, supabase } from '../lib/supabase'
import setupSql from '../../supabase/seed_2026-12-21_lanes.sql?raw'
import './priority.css'

const HINT: Record<Lane, string> = {
  now: 'One main, one side, one background project. Everything else waits.',
  next: 'Up next when a Now spot opens.',
  later: 'Good ideas, not yet.',
  parked: 'Waiting. Not being worked on.',
  dropped: 'Decided against.',
}

/** The priority list: every project grouped by lane, in J's order. */
export function PriorityPage({ db, loaded, act }: { db: Db; loaded: boolean; act: Actions }) {
  const ready = hasLanes(db)
  const live = db.projects.filter(p => !p.archived)
  const inLane = (l: Lane) => live.filter(p => p.lane === l)
    .sort((a, b) => (a.lane_position ?? 999) - (b.lane_position ?? 999) || a.name.localeCompare(b.name))
  const unsorted = live.filter(p => !p.lane).sort((a, b) => a.name.localeCompare(b.name))

  return (
    <main className="band">
      <div className="in">
        <button type="button" className="ghost back" onClick={() => act.go('')}>← Library</button>
        <div className="prhead">
          <h2>Priority list</h2>
          <p className="muted">Judge new ideas on three questions: does it fit my values, is it useful, is it entertaining?</p>
        </div>
        {!loaded ? <p className="muted">Loading…</p> : !ready ? <Setup act={act} /> : <>
          {LANES.map(l => {
            const ps = inLane(l.key)
            const suggested = ps.some(p => p.lane_suggested)
            const save = (ids: string[]) => act.reorderLane(l.key, ids, db)
            return (
              <section key={l.key} className={'plane plane-' + l.key} aria-labelledby={'lane-' + l.key}>
                <div className="plane-h">
                  <h3 id={'lane-' + l.key}>{l.label} <span className="plane-n">{ps.length}</span></h3>
                  {suggested && <span className="tag">Suggested order</span>}
                  {suggested && ps.length > 1 && <button type="button" className="ghost" onClick={() => save(ps.map(p => p.id))}>Confirm this order</button>}
                </div>
                <p className="muted plane-hint">{HINT[l.key]}</p>
                {ps.length ? <ol className="prows">{ps.map((p, i) => (
                  <Row key={p.id} p={p} n={i + 1} db={db} act={act}
                    up={i > 0 ? () => save(swap(ps, i, i - 1)) : undefined}
                    down={i < ps.length - 1 ? () => save(swap(ps, i, i + 1)) : undefined} />
                ))}</ol> : <p className="muted">Nothing here.</p>}
              </section>
            )
          })}
          {unsorted.length > 0 && <section className="plane" aria-labelledby="lane-none">
            <div className="plane-h"><h3 id="lane-none">Not in a lane yet <span className="plane-n">{unsorted.length}</span></h3></div>
            <ol className="prows">{unsorted.map(p => <Row key={p.id} p={p} db={db} act={act} />)}</ol>
          </section>}
          <p className="note">Move a project with its lane menu. It goes to the bottom of that lane. Use the arrows to change the order inside a lane.</p>
        </>}
      </div>
    </main>
  )
}

const swap = (ps: Project[], a: number, b: number) => { const ids = ps.map(p => p.id); [ids[a], ids[b]] = [ids[b], ids[a]]; return ids }

function Row({ p, n, db, act, up, down }: { p: Project; n?: number; db: Db; act: Actions; up?: () => void; down?: () => void }) {
  const s = stats(db, p)
  const nx = nextStep(db.roadmap_items.filter(r => r.project_id === p.id))
  return (
    <li className="prow">
      <span className="prow-n" aria-hidden="true">{n ?? '·'}</span>
      <div className="prow-main">
        <div className="row">
          <a href={`#p/${p.id}`} className="prow-name">{p.name}</a>
          {p.focus_role && <span className="tag">{roleLabel(p.focus_role)}</span>}
          <span className="tag">{stageLabel(p.stage)}</span>
          {p.lane_suggested && <span className="tag" title="Suggested order, not confirmed yet">suggested</span>}
        </div>
        {p.description && <p className="desc">{p.description}</p>}
        <p className="status">
          {nx ? <><b>Next:</b> {nx.item.title}</> : <span className="muted">No next step yet</span>}
          {' · '}{s.total ? `${s.pct}% (${s.done}/${s.total} milestones)` : s.measured ? '0%' : 'Progress not set yet'}
        </p>
      </div>
      <div className="prow-acts">
        {n !== undefined && <>
          <button type="button" className="ghost icon" aria-label={`Move ${p.name} up`} disabled={!up} onClick={up}><ArrowUp size={18} /></button>
          <button type="button" className="ghost icon" aria-label={`Move ${p.name} down`} disabled={!down} onClick={down}><ArrowDown size={18} /></button>
        </>}
        <select aria-label={`Lane for ${p.name}`} value={p.lane ?? ''} onChange={e => act.moveLane(p, (e.target.value || null) as Lane | null, db)}>
          <option value="">No lane</option>
          {LANES.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
        </select>
      </div>
    </li>
  )
}

function Setup({ act }: { act: Actions }) {
  const [msg, setMsg] = useState('')
  const url = (supabase as unknown as { supabaseUrl?: string } | null)?.supabaseUrl ?? ''
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(baseUrl(url))?.[1]
  return (
    <div className="panel fsetup">
      <h2>One-time setup</h2>
      <p>The priority list needs your lanes loaded: this adds the lane columns, your 24 projects and the Now / Next / Later / Parked / Dropped playlists. Nothing is deleted.</p>
      <ol>
        <li><button type="button" className="pri" onClick={() => navigator.clipboard.writeText(setupSql).then(() => setMsg('Copied. Now open the SQL editor.'), () => setMsg('Copying was blocked. Open "Show the code" and copy it by hand.'))}>Copy the setup code</button></li>
        <li><a href={ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : 'https://supabase.com/dashboard'} target="_blank" rel="noreferrer">Open the Supabase SQL editor</a>, paste, and click Run.</li>
        <li><button type="button" onClick={async () => { setMsg('Checking…'); await act.refresh(['projects', 'playlists', 'playlist_projects', 'roadmap_items']); setMsg('If the list still doesn\u2019t show, wait a few seconds and check again.') }}>Check again</button></li>
      </ol>
      {msg && <p role="status">{msg}</p>}
      <details><summary>Show the code</summary><pre>{setupSql}</pre></details>
    </div>
  )
}
