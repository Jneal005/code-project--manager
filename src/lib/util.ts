import { LANES, ROLES, STAGES, type Db, type Lane, type Project, type Role, type Stage } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

/** Date-only strings are read as local dates, not UTC. */
export function toDate(s?: string | null): Date | null {
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
  const d = new Date(s); return isNaN(+d) ? null : d
}
export function fmtDate(d: Date | null) {
  if (!d) return '—'
  const o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric'
  return d.toLocaleDateString(undefined, o)
}
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
export const stageLabel = (k: Stage) => STAGES.find(s => s.key === k)?.label ?? 'Idea'
export const laneLabel = (k?: Lane | null) => LANES.find(s => s.key === k)?.label ?? ''
export const roleLabel = (k?: Role | null) => ROLES.find(s => s.key === k)?.label ?? ''
/** "Next · #1 (suggested)" */
export const laneText = (p: Project) => !p.lane ? '' :
  laneLabel(p.lane) + (p.lane_position ? ` · #${p.lane_position}` : '') + (p.lane_suggested ? ' (suggested)' : '')
/** Short text for cards and lists: the summary when there is one, else the description. */
export const cardText = (p: Project) => p.summary || p.description
export const featureList = (p: Project) => (p.key_features ?? '').split('\n').map(s => s.trim()).filter(Boolean)
/** True once migration 0003 has run (rows carry the lane column). */
export const hasLanes = (db: Db) => db.projects.some(p => 'lane' in p)

/** What deleting a project takes with it, and what stays, from the rows that exist now. */
export function deleteEffects(db: Db, id: string) {
  const n = (rows: { project_id: string | null }[]) => rows.filter(r => r.project_id === id).length
  const counts: [number, string][] = [
    [n(db.roadmap_items), 'roadmap step'], [n(db.updates), 'update'], [n(db.problems), 'problem'],
    [db.comments.filter(c => c.parent_type === 'project' && c.parent_id === id).length, 'comment'], [n(db.focus_blocks), 'focus block'],
  ]
  const todos = n(db.todos)
  return {
    lost: counts.filter(([c]) => c).map(([c, w]) => plural(c, w)),
    kept: [
      ...(todos ? [`${plural(todos, 'linked to-do')} will stay on your To-do page.`] : []),
      ...(db.ideas.some(i => i.promoted_project_id === id) ? ['The idea it came from goes back to your idea inbox.'] : []),
    ],
  }
}

/** Everything on a card comes from real rows: nothing is typed in by hand. */
export function stats(db: Db, p: Project) {
  const ms = db.roadmap_items.filter(r => r.project_id === p.id && r.is_milestone)
  const done = ms.filter(r => r.status === 'done').length
  const open = db.problems.filter(r => r.project_id === p.id && r.status !== 'solved').length
  let last = toDate(p.updated_at)
  for (const u of db.updates) if (u.project_id === p.id) { const d = toDate(u.date); if (d && (!last || d > last)) last = d }
  const pushed = toDate(p.github_pushed_at)
  if (pushed && (!last || pushed > last)) last = pushed
  const comments = db.comments.filter(c => c.parent_type === 'project' && c.parent_id === p.id).length
  // No milestones: an idea is honestly at 0%. Anything past Idea has unmeasured work, so no number is shown.
  const measured = ms.length > 0 || p.stage === 'idea'
  return { total: ms.length, done, pct: ms.length ? Math.round((done / ms.length) * 100) : 0, measured, open, last, comments }
}
