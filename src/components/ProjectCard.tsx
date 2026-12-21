import type { Actions } from '../App'
import type { Db, Project } from '../lib/types'
import { fmtDate, plural, stageLabel, stats } from '../lib/util'
import { Pipeline } from './Pipeline'

export function ProjectCard({ db, p, act }: { db: Db; p: Project; act: Actions }) {
  const s = stats(db, p)
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn() }
  return (
    <article className={'card' + (p.archived ? ' arch' : '')} onClick={() => act.open(p.id)}>
      <div className="ch">
        <h3><a href={`#p/${p.id}`} onClick={e => e.stopPropagation()}>{p.name}</a></h3>
        <button type="button" className="like" aria-pressed={p.liked} aria-label={(p.liked ? 'Unlike ' : 'Like ') + p.name}
          onClick={stop(() => act.update(p.id, { liked: !p.liked }, false))}>{p.liked ? '♥' : '♡'}</button>
      </div>
      {p.archived && <div><span className="tag">Archived</span></div>}
      <p className="desc">{p.description || 'No description yet'}</p>
      <Pipeline stage={p.stage} onSet={stage => act.update(p.id, { stage })} />
      <div className="prog">
        <div className="track" aria-hidden="true"><i style={{ width: s.pct + '%' }} /></div>
        <span>{s.total ? `${s.done}/${s.total} milestones` : 'No roadmap yet'}</span>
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
