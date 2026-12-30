import { useEffect, useState } from 'react'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { featureList, fmtDate, laneText, roleLabel, stageLabel, stats, toDate, today } from '../lib/util'
import { health, HEALTH_LABEL } from '../lib/health'
import './health.css'
import { Pipeline } from './Pipeline'
import { Roadmap } from './Roadmap'
import { ProjectProblems } from './Problems'
import { ProjectTodos } from './Todos'
import { ProjectFocus } from './Focus'
import { GitHubPanel } from './GitHub'
import { hasGitHub } from '../lib/github'

export function ProjectPage({ db, id, loaded, act, focusReady }: { db: Db; id: string; loaded: boolean; act: Actions; focusReady: boolean }) {
  const p = db.projects.find(x => x.id === id)
  const [wlo, setWlo] = useState('')
  const [up, setUp] = useState({ date: today(), version: '', title: '', body: '' })
  const [cm, setCm] = useState('')
  useEffect(() => { setWlo(p?.where_left_off ?? '') }, [p?.id, p?.where_left_off])

  if (!p) return <main className="band"><div className="in"><button type="button" className="ghost" onClick={() => act.go('library')}>← Library</button>
    <p className="muted">{loaded ? 'This project was not found.' : 'Loading…'}</p></div></main>

  const s = stats(db, p)
  const h = health(db, p)
  const inPl = db.playlist_projects.filter(x => x.project_id === p.id).map(x => db.playlists.find(l => l.id === x.playlist_id)).filter(Boolean)
  const ups = db.updates.filter(u => u.project_id === p.id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  const cms = db.comments.filter(c => c.parent_type === 'project' && c.parent_id === p.id).sort((a, b) => a.created_at.localeCompare(b.created_at))

  const source = (updateId: string) => db.github_items.find(g => g.update_id === updateId && g.url.startsWith('https://github.com/'))

  return (
    <main className="band">
      <div className="in">
        <button type="button" className="ghost back" onClick={() => act.go('library')}>← Library</button>
        <div className="ph">
          <div className="row"><span className="tag">{stageLabel(p.stage)}</span>
            {p.lane && <span className={'tag lane lane-' + p.lane}>{laneText(p)}</span>}
            {p.focus_role && <span className="tag">{roleLabel(p.focus_role)} project</span>}{p.archived && <span className="tag">Archived</span>}
            {(p.tags ?? []).map(t => <span key={'t-' + t} className="tag topic">{t}</span>)}
            {inPl.map(l => <span key={l!.id} className="tag">{l!.name}</span>)}</div>
          <h2>{p.name}</h2>
          <p className="desc lead">{p.description || 'No description yet'}</p>
          <div className="row">
            <button type="button" className="like" aria-pressed={p.liked} aria-label={p.liked ? 'Unlike' : 'Like'} onClick={() => act.update(p.id, { liked: !p.liked }, false)}>{p.liked ? '♥' : '♡'}</button>
            <button type="button" onClick={() => act.edit(p)}>Edit</button>
            <button type="button" onClick={() => act.playlists(p.id)}>Playlists</button>
            <button type="button" onClick={() => act.update(p.id, { archived: !p.archived })}>{p.archived ? 'Restore' : 'Archive'}</button>
          </div>
          <Pipeline big stage={p.stage} onSet={stage => act.update(p.id, { stage })} />
          <div className="figs">
            <div className="fig"><b>{s.measured ? s.pct + '%' : '—'}</b><span>{s.total ? `${s.done} of ${s.total} milestones done` : s.measured ? 'No milestones yet' : 'Not set yet: add milestones to measure it'}</span>
              <div className="track" aria-hidden="true"><i style={{ width: s.pct + '%' }} /></div></div>
            <div className="fig"><b className={'health-fig ' + (h.health ?? '')}>{h.health ? HEALTH_LABEL[h.health] : '—'}</b><span>{h.health ? h.why : 'No health label: ' + h.why}</span></div>
            <div className="fig"><b className={s.open ? 'warn' : ''}>{s.open}</b><span>Open problems</span></div>
            <div className="fig"><b>{fmtDate(s.last)}</b><span>Last updated</span></div>
          </div>
        </div>
        {(p.status_note || featureList(p).length > 0 || p.notes) && <div className="details">
          {p.status_note && <section><h3>Status</h3><p>{p.status_note}</p></section>}
          {featureList(p).length > 0 && <section><h3>Key features</h3><ul>{featureList(p).map((f, i) => <li key={i}>{f}</li>)}</ul></section>}
          {p.notes && <section><h3>Notes</h3><p>{p.notes}</p></section>}
        </div>}
        <Roadmap db={db} projectId={p.id} act={act} />
        <ProjectProblems key={'pb-' + p.id} db={db} projectId={p.id} act={act} />
        <ProjectTodos db={db} projectId={id} act={act} />
        <ProjectFocus key={p.id} db={db} ready={loaded && focusReady} act={act} projectId={p.id} />
        {hasGitHub(db) && <GitHubPanel key={'gh-' + p.id} db={db} p={p} act={act} />}
        <div className="cols">
          <section>
            <h3>Where I left off</h3>
            <div className="stackf">
              <textarea id="wlo" aria-label="Where I left off" placeholder="What were you in the middle of? What's the very next step?" value={wlo} onChange={e => setWlo(e.target.value)} />
              <div><button type="button" className="pri" disabled={wlo.trim() === p.where_left_off} onClick={() => act.update(p.id, { where_left_off: wlo.trim() })}>Save note</button></div>
            </div>
            <h3 className="gap">Updates</h3>
            <form className="stackf" onSubmit={async e => {
              e.preventDefault(); if (!up.title.trim()) return
              if (await act.addUpdate({ project_id: p.id, date: up.date || today(), version: up.version.trim(), title: up.title.trim(), body: up.body.trim() }))
                setUp({ date: up.date, version: '', title: '', body: '' })
            }}>
              <div className="two">
                <div><label htmlFor="u-date">Date</label><input type="date" id="u-date" required value={up.date} onChange={e => setUp({ ...up, date: e.target.value })} /></div>
                <div><label htmlFor="u-ver">Version (optional)</label><input id="u-ver" maxLength={40} placeholder="v0.2" value={up.version} onChange={e => setUp({ ...up, version: e.target.value })} /></div>
              </div>
              <div><label htmlFor="u-title">What changed</label><input id="u-title" required maxLength={140} placeholder="Added search to the home screen" value={up.title} onChange={e => setUp({ ...up, title: e.target.value })} /></div>
              <div><label htmlFor="u-body">Details (optional)</label><textarea id="u-body" value={up.body} onChange={e => setUp({ ...up, body: e.target.value })} /></div>
              <div><button type="submit" className="pri">Add update</button></div>
            </form>
            <ul className="feed">
              {ups.map(u => <li key={u.id}><div className="when">{fmtDate(toDate(u.date))}{u.version && ' · ' + u.version}</div><div className="t">{u.title}</div>{u.body && <div className="b">{u.body}</div>}
                {source(u.id) && <a className="src" href={source(u.id)!.url} target="_blank" rel="noreferrer">Pull request #{source(u.id)!.number}</a>}</li>)}
              {!ups.length && <li className="muted">No updates yet. Each dated update becomes part of the version history.</li>}
            </ul>
          </section>
          <section>
            <h3>Comments</h3>
            <form className="stackf" onSubmit={async e => { e.preventDefault(); const t = cm.trim(); if (t && await act.addComment(p.id, t)) setCm('') }}>
              <textarea id="c-body" required aria-label="Comment" placeholder="Write a comment" value={cm} onChange={e => setCm(e.target.value)} />
              <div><button type="submit" className="pri">Post comment</button></div>
            </form>
            <ul className="feed">
              {cms.map(c => <li key={c.id} className="c"><div><div className="when">{fmtDate(toDate(c.created_at))}</div><div className="b">{c.body}</div></div>
                <button type="button" className="ghost" aria-label="Delete comment" onClick={() => confirm('Delete this comment?') && act.deleteComment(c.id)}>✕</button></li>)}
              {!cms.length && <li className="muted c">No comments yet.</li>}
            </ul>
            <p className="note">Reminders and the AI roadmap come in the next steps.</p>
          </section>
        </div>
      </div>
    </main>
  )
}
