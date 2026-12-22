import type { Actions } from '../App'
import type { Db, Project } from '../lib/types'
import { nextStep } from '../lib/roadmap'
import { fmtDate, laneText, plural, roleLabel, stageLabel, stats } from '../lib/util'
import { Pipeline } from './Pipeline'

export function ProjectCard({ db, p, act }: { db: Db; p: Project; act: Actions }) {
  const s = stats(db, p)
  const nx = nextStep(db.roadmap_items.filter(r => r.project_id === p.id))
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn() }
  return (
    <article className={'card' + (p.archived ? ' arch' : '')} onClick={() => act.open(p.id)}>
      <div className="ch">
        <h3><a href={`#p/${p.id}`} onClick={e => e.stopPropagation()}>{p.name}</a></h3>
        <button type="button" className="like" aria-pressed={p.liked} aria-label={(p.liked ? 'Unlike ' : 'Like ') + p.name}
          onClick={stop(() => act.update(p.id, { liked: !p.liked }, false))}>{p.liked ? '♥' : '♡'}</button>
      </div>
      {(p.lane || p.focus_role || p.archived) && <div className="row tags">
        {p.lane && <span className={'tag lane lane-' + p.lane} title={p.lane_suggested ? 'Suggested order, not confirmed yet' : undefined}>{laneText(p)}</span>}
        {p.focus_role && <span className="tag">{roleLabel(p.focus_role)} project</span>}
        {p.archived && <span className="tag">Archived</span>}
      </div>}
      <p className="desc">{p.description || 'No description yet'}</p>
      {p.status_note && <p className="status"><b>Status:</b> {p.status_note}</p>}
      {nx && <p className="status"><b>Next:</b> {nx.item.title}</p>}
      <Pipeline stage={p.stage} onSet={stage => act.update(p.id, { stage })} />
      <div className="prog">
        <div className="track" aria-hidden="true"><i style={{ width: s.pct + '%' }} /></div>
        <span>{s.total ? `${s.pct}% · ${s.done}/${s.total} milestones` : s.measured ? '0% · no milestones yet' : 'Progress not set yet'}</span>
      </div>
      <div className="meta">
        <span className="stage-name">{stageLabel(p.stage)}</span>
        <span className={s.open ? 'warn' : ''}>{plural(s.open, 'open problem')}</span>
        <span>Updated {fmtDate(s.last)}</span>
        <span>{plural(s.comments, 'comment')}</span>
      </div>
      <div className="acts">
        <button type="button" onClick={stop(() => act.edit(p))}>Edit</button>
        <button type="button" onClick={stop(() => act.playlists(p.id))}>Playlists</button>
        <button type="button" onClick={stop(() => act.update(p.id, { archived: !p.archived }))}>{p.archived ? 'Restore' : 'Archive'}</button>
      </div>
    </article>
  )
}
