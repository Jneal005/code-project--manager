import { STAGES, type Db, type Project, type Stage } from './types'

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

/** Everything on a card comes from real rows: nothing is typed in by hand. */
export function stats(db: Db, p: Project) {
  const ms = db.roadmap_items.filter(r => r.project_id === p.id && r.is_milestone)
  const done = ms.filter(r => r.status === 'done').length
  const open = db.problems.filter(r => r.project_id === p.id && r.status !== 'solved').length
  let last = toDate(p.updated_at)
  for (const u of db.updates) if (u.project_id === p.id) { const d = toDate(u.date); if (d && (!last || d > last)) last = d }
  const comments = db.comments.filter(c => c.parent_type === 'project' && c.parent_id === p.id).length
  return { total: ms.length, done, pct: ms.length ? Math.round((done / ms.length) * 100) : 0, open, last, comments }
}
