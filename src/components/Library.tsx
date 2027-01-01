import { useState } from 'react'
import type { Actions } from '../App'
import { LANES, STAGES, type Db } from '../lib/types'
import { allTags } from '../lib/tags'
import { stats } from '../lib/util'
import { ProjectCard } from './ProjectCard'
import { StageIcon } from './StageIcon'
import { StageTabs, type StageTab } from './StageTabs'
import type { Stage } from '../lib/types'

export function Library({ db, loaded, view, act }: { db: Db; loaded: boolean; view: 'grid' | 'board'; act: Actions }) {
  const [pl, setPl] = useState('all')
  const [q, setQ] = useState('')
  const [arch, setArch] = useState(false)
  const [tagPick, setTag] = useState('')
  const [idea, setIdea] = useState('')
  const [stage, setStage] = useState<StageTab>('all')

  const tags = allTags(db)
  const tag = tags.includes(tagPick) ? tagPick : null
  const playlist = pl === 'all' ? null : db.playlists.find(l => l.id === pl) ?? null
  // Lane playlists first, in lane order; then J's own playlists, oldest first.
  const laneIdx = (name: string) => { const i = LANES.findIndex(l => l.label === name); return i < 0 ? 99 : i }
  const pls = [...db.playlists].sort((a, b) => laneIdx(a.name) - laneIdx(b.name) || a.created_at.localeCompare(b.created_at))
  let ps = db.projects.filter(p => arch || !p.archived)
  if (playlist) { const ids = new Set(db.playlist_projects.filter(x => x.playlist_id === playlist.id).map(x => x.project_id)); ps = ps.filter(p => ids.has(p.id)) }
  if (tag) ps = ps.filter(p => p.tags?.includes(tag))
  const term = q.trim().toLowerCase()
  if (term) ps = ps.filter(p => [p.name, p.description, p.key_features, p.status_note, p.notes, ...(p.tags ?? [])].join(' ').toLowerCase().includes(term))
  if (playlist) {
    // Inside a playlist, keep its order (lane order for Now, Next, ...).
    const pos = new Map(db.playlist_projects.filter(x => x.playlist_id === playlist.id).map(x => [x.project_id, Number(x.position)]))
    ps = [...ps].sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0) || a.name.localeCompare(b.name))
  } else ps = ps.map(p => ({ p, t: +(stats(db, p).last ?? 0) })).sort((a, b) => b.t - a.t).map(x => x.p)
  const ideas = db.ideas.filter(i => !i.promoted_project_id).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const counts = Object.fromEntries(STAGES.map(s => [s.key, ps.filter(p => p.stage === s.key).length])) as Record<Stage, number>
  const shown = stage === 'all' ? ps : ps.filter(p => p.stage === stage)
  const stageInfo = STAGES.find(s => s.key === stage)

  return (
    <>
      <section className="band tools">
        <div className="in ctl">
          <input type="search" id="q" placeholder="Search projects" aria-label="Search projects" value={q} onChange={e => setQ(e.target.value)} />
          <div className="tog" role="group" aria-label="View">
            <button type="button" aria-pressed={view === 'grid'} onClick={() => act.go('library')}>Grid</button>
            <button type="button" aria-pressed={view === 'board'} onClick={() => act.go('board')}>Board</button>
          </div>
          <select aria-label="Playlist" value={playlist?.id ?? 'all'} onChange={async e => {
            if (e.target.value === 'manage') return act.playlists()
            if (e.target.value !== 'new') return setPl(e.target.value)
            const n = prompt('Name for the new playlist')?.trim()
            if (n) { const id = await act.newPlaylist(n); if (id) setPl(id) }
          }}>
            <option value="all">All playlists</option>
            {pls.map(l => <option key={l.id} value={l.id}>{l.name} ({db.playlist_projects.filter(x => x.playlist_id === l.id).length})</option>)}
            <option value="new">+ New playlist…</option>
            {pls.length > 0 && <option value="manage">Manage or delete playlists…</option>}
          </select>
          {tags.length > 0 && <select aria-label="Tag" value={tag ?? ''} onChange={e => setTag(e.target.value)}>
            <option value="">All tags</option>
            {tags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>}
          {(arch || db.projects.some(p => p.archived)) && <label className="chk"><input type="checkbox" checked={arch} onChange={e => setArch(e.target.checked)} /> Show archived</label>}
          {playlist && <button type="button" className="ghost" onClick={() => act.askDeletePlaylist(playlist.id)}>Delete this playlist</button>}
          <form className="addrow idea-add" onSubmit={async e => { e.preventDefault(); const t = idea.trim(); if (t && await act.addIdea(t)) setIdea('') }}>
            <input id="idea" maxLength={200} placeholder="Capture a one-line idea" aria-label="New idea" autoComplete="off" value={idea} onChange={e => setIdea(e.target.value)} />
            <button type="submit">Add idea</button>
          </form>
        </div>
        {ideas.length > 0 && <details className="in inbox">
          <summary>Idea inbox: {ideas.length} waiting</summary>
          <ul className="ideas">
            {ideas.map(i => (
              <li key={i.id}><span>{i.text}</span>
                <button type="button" onClick={() => act.promote(i)}>Promote</button>
                <button type="button" className="ghost" aria-label="Delete idea" onClick={() => confirm(`Delete the idea "${i.text}"?`) && act.deleteIdea(i.id)}>✕</button>
              </li>
            ))}
          </ul>
        </details>}
      </section>
      <section className="band">
        <div className="in">
          {!loaded ? <p className="muted">Loading your projects…</p>
            : !db.projects.length ? (
              <div className="empty"><h2>Your library is empty</h2><p className="muted">Add your first project, or capture an idea above and promote it later.</p>
                <button type="button" className="pri" onClick={() => act.create()}>+ New project</button></div>
            ) : <>
              <StageTabs value={stage} counts={counts} total={ps.length} onChange={setStage} />
              {stage === 'all' && view === 'board' ? (
                <div className="board">
                  {STAGES.map(s => { const c = ps.filter(p => p.stage === s.key); return (
                    <section key={s.key} className="col" aria-label={s.label}>
                      <button type="button" className="col-head" title={`Show all ${s.label} projects`} onClick={() => setStage(s.key)}>
                        <span className="ch3"><StageIcon stage={s.key} size={18} /> {s.label} <span className="n">{c.length}</span></span>
                        <span className="more">Expand</span>
                      </button>
                      {c.map(p => <ProjectCard key={p.id} db={db} p={p} act={act} onTag={setTag} />)}
                      {!c.length && <p className="muted">Nothing here yet</p>}
                    </section>) })}
                </div>
              ) : shown.length ? <>
                {stageInfo && <div className="stage-head"><StageIcon stage={stageInfo.key} size={24} /><h2>{stageInfo.label}</h2><span className="muted">{shown.length} project{shown.length === 1 ? '' : 's'}</span></div>}
                <div className="grid">{shown.map(p => <ProjectCard key={p.id} db={db} p={p} act={act} onTag={setTag} />)}</div>
              </> : stage !== 'all'
                ? <div className="empty"><h2>No {stageInfo?.label} projects</h2><p className="muted">Pick another tab, or click All.</p></div>
                : <div className="empty"><h2>No matches</h2><p className="muted">Try another search, playlist or tag.</p></div>}
            </>}
        </div>
      </section>
    </>
  )
}
