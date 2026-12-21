import { useState } from 'react'
import type { Actions } from '../App'
import { LANES, STAGES, type Db } from '../lib/types'
import { stats } from '../lib/util'
import { ProjectCard } from './ProjectCard'

export function Library({ db, loaded, view, act }: { db: Db; loaded: boolean; view: 'grid' | 'board'; act: Actions }) {
  const [pl, setPl] = useState('all')
  const [q, setQ] = useState('')
  const [arch, setArch] = useState(false)
  const [idea, setIdea] = useState('')

  const playlist = pl === 'all' ? null : db.playlists.find(l => l.id === pl) ?? null
  // Lane playlists first, in lane order; then J's own playlists, oldest first.
  const laneIdx = (name: string) => { const i = LANES.findIndex(l => l.label === name); return i < 0 ? 99 : i }
  const pls = [...db.playlists].sort((a, b) => laneIdx(a.name) - laneIdx(b.name) || a.created_at.localeCompare(b.created_at))
  let ps = db.projects.filter(p => arch || !p.archived)
  if (playlist) { const ids = new Set(db.playlist_projects.filter(x => x.playlist_id === playlist.id).map(x => x.project_id)); ps = ps.filter(p => ids.has(p.id)) }
  const term = q.trim().toLowerCase()
  if (term) ps = ps.filter(p => [p.name, p.description, p.key_features, p.status_note, p.notes].join(' ').toLowerCase().includes(term))
  if (playlist) {
    // Inside a playlist, keep its order (lane order for Now, Next, ...).
    const pos = new Map(db.playlist_projects.filter(x => x.playlist_id === playlist.id).map(x => [x.project_id, Number(x.position)]))
    ps = [...ps].sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0) || a.name.localeCompare(b.name))
  } else ps = ps.map(p => ({ p, t: +(stats(db, p).last ?? 0) })).sort((a, b) => b.t - a.t).map(x => x.p)
  const ideas = db.ideas.filter(i => !i.promoted_project_id).sort((a, b) => b.created_at.localeCompare(a.created_at))

  return (
    <>
      <section className="band tools">
        <div className="in ctl">
          <div className="tog" role="group" aria-label="View">
            <button type="button" aria-pressed={view === 'grid'} onClick={() => act.go('')}>Grid</button>
            <button type="button" aria-pressed={view === 'board'} onClick={() => act.go('board')}>Board</button>
          </div>
          <input type="search" id="q" placeholder="Search projects" aria-label="Search projects" value={q} onChange={e => setQ(e.target.value)} />
          <label className="chk"><input type="checkbox" checked={arch} onChange={e => setArch(e.target.checked)} /> Show archived</label>
        </div>
      </section>
      <section className="band zone">
        <div className="in">
          <div className="chips" aria-label="Playlists">
            <button type="button" className="chip" aria-pressed={!playlist} onClick={() => setPl('all')}>All projects</button>
            {pls.map(l => (
              <button key={l.id} type="button" className="chip" aria-pressed={playlist?.id === l.id} onClick={() => setPl(l.id)}>
                {l.name}<small>{db.playlist_projects.filter(x => x.playlist_id === l.id).length}</small>
              </button>
            ))}
            <button type="button" className="ghost" onClick={async () => {
              const n = prompt('Name for the new playlist')?.trim()
              if (n) { const id = await act.newPlaylist(n); if (id) setPl(id) }
            }}>+ Playlist</button>
            {playlist && <button type="button" className="ghost" onClick={async () => {
              if (confirm(`Delete the playlist "${playlist.name}"? The projects in it stay in your library.`) && await act.deletePlaylist(playlist.id)) setPl('all')
            }}>Delete this playlist</button>}
          </div>
          <div className="inbox">
            <h2>Idea inbox</h2>
            <form className="addrow" onSubmit={async e => { e.preventDefault(); const t = idea.trim(); if (t && await act.addIdea(t)) setIdea('') }}>
              <input id="idea" maxLength={200} placeholder="Capture a one-line idea" aria-label="New idea" autoComplete="off" value={idea} onChange={e => setIdea(e.target.value)} />
              <button type="submit" className="pri">Add</button>
            </form>
            <ul className="ideas">
              {ideas.map(i => (
                <li key={i.id}><span>{i.text}</span>
                  <button type="button" onClick={() => act.promote(i)}>Promote</button>
                  <button type="button" className="ghost" aria-label="Delete idea" onClick={() => confirm(`Delete the idea "${i.text}"?`) && act.deleteIdea(i.id)}>✕</button>
                </li>
              ))}
              {loaded && !ideas.length && <li className="muted empty-li">No ideas waiting. Type one above when it strikes.</li>}
            </ul>
          </div>
        </div>
      </section>
      <section className="band">
        <div className="in">
          {!loaded ? <p className="muted">Loading your projects…</p>
            : !db.projects.length ? (
              <div className="empty"><h2>Your library is empty</h2><p className="muted">Add your first project, or capture an idea above and promote it later.</p>
                <button type="button" className="pri" onClick={() => act.create()}>+ New project</button></div>
            ) : view === 'board' ? (
              <div className="board">
                {STAGES.map(s => { const c = ps.filter(p => p.stage === s.key); return (
                  <section key={s.key} className="col" aria-label={s.label}>
                    <h3>{s.label} <span>{c.length}</span></h3>
                    {c.map(p => <ProjectCard key={p.id} db={db} p={p} act={act} />)}
                    {!c.length && <p className="muted">Nothing here yet</p>}
                  </section>) })}
              </div>
            ) : ps.length ? (
              <div className="grid">{ps.map(p => <ProjectCard key={p.id} db={db} p={p} act={act} />)}</div>
            ) : <div className="empty"><h2>No matches</h2><p className="muted">Try another search or playlist, or show archived projects.</p></div>}
        </div>
      </section>
    </>
  )
}
