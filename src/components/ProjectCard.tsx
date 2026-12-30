import type { Actions } from '../App'
import { STAGES, type Db, type Project } from '../lib/types'
import { health } from '../lib/health'
import { nextStep } from '../lib/roadmap'
import { cardText, fmtDate, laneText, plural, roleLabel, stageLabel, stats } from '../lib/util'
import { CardMenu } from './CardMenu'
import { HealthTag } from './HealthTag'
import { StageIcon } from './StageIcon'

const TAGS_SHOWN = 3

/** Shows only what has something to say; the full description and status are on the project page. */
export function ProjectCard({ db, p, act, onTag }: { db: Db; p: Project; act: Actions; onTag: (tag: string) => void }) {
  const s = stats(db, p)
  const nx = nextStep(db.roadmap_items.filter(r => r.project_id === p.id))
  const tags = p.tags ?? []
  const text = cardText(p)
  const cur = STAGES.findIndex(x => x.key === p.stage)
  return (
    <article className={'card' + (p.archived ? ' arch' : '')} onClick={() => act.open(p.id)}>
      <div className="ch">
        <h3><a href={`#p/${p.id}`} onClick={e => e.stopPropagation()}>{p.name}</a></h3>
        <div className="ch-acts">
          <button type="button" className="like" aria-pressed={p.liked} aria-label={(p.liked ? 'Unlike ' : 'Like ') + p.name}
            onClick={e => { e.stopPropagation(); act.update(p.id, { liked: !p.liked }, false) }}>{p.liked ? '♥' : '♡'}</button>
          <CardMenu p={p} act={act} />
        </div>
      </div>
      {text && <p className="desc clamp">{text}</p>}
      {(p.lane || p.focus_role || p.archived || tags.length > 0 || health(db, p).health) && <div className="row tags">
        <HealthTag db={db} p={p} />
        {p.lane && <span className={'tag lane lane-' + p.lane} title={p.lane_suggested ? 'Suggested order, not confirmed yet' : undefined}>{laneText(p)}</span>}
        {p.focus_role && <span className="tag">{roleLabel(p.focus_role)} project</span>}
        {p.archived && <span className="tag">Archived</span>}
        {tags.slice(0, TAGS_SHOWN).map(t => <button key={t} type="button" className="tag topic" title={`Show all ${t} projects`} onClick={e => { e.stopPropagation(); onTag(t) }}>{t}</button>)}
        {tags.length > TAGS_SHOWN && <span className="tag" title={tags.slice(TAGS_SHOWN).join(', ')}>+{tags.length - TAGS_SHOWN}</span>}
      </div>}
      <div className="cf">
        {nx && <p className="cf-next"><b>Next:</b> {nx.item.title}</p>}
        {s.total > 0 && <div className="prog">
          <div className="track" aria-hidden="true"><i style={{ width: s.pct + '%' }} /></div>
          <span>{s.pct}% · {s.done}/{s.total} milestones</span>
        </div>}
        <div className="cf-row">
          <span className="cf-stage"><StageIcon stage={p.stage} size={16} /> {stageLabel(p.stage)}</span>
          <span className="cf-dots" aria-hidden="true">{STAGES.map((x, i) => <i key={x.key} className={i <= cur ? 'on' : ''} />)}</span>
          {s.open > 0 && <span className="warn">{plural(s.open, 'open problem')}</span>}
          {s.comments > 0 && <span>{plural(s.comments, 'comment')}</span>}
          <span className="cf-when">Updated {fmtDate(s.last)}</span>
        </div>
      </div>
    </article>
  )
}
