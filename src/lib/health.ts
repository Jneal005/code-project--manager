import type { Db, Project } from './types'
import { fmtDate, laneLabel, plural, stats, toDate } from './util'

export type Health = 'on_track' | 'at_risk' | 'stalled'
export const HEALTH_LABEL: Record<Health, string> = { on_track: 'On track', at_risk: 'At risk', stalled: 'Stalled' }

/** Days without any activity before a project J is working on counts as stalled. */
export const STALL_DAYS = 14

const DAY = 86_400_000
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/**
 * A project's health, worked out from saved rows, with the reason in words.
 * `health` is null when the data can't back a label: no label is better than a misleading one.
 *
 * - Set aside (archived, Parked, Dropped): never judged.
 * - At risk: an open roadmap step is past its due date.
 * - Next, Later, and ideas outside the Now lane are waiting on purpose, so being quiet is not a fault.
 * - Stalled: nothing happened for STALL_DAYS. Finished (Public, nothing open) is not stalled.
 * - On track: recent activity, and open steps to be on track with.
 */
export function health(db: Db, p: Project, now = new Date()): { health: Health | null; why: string } {
  if (p.archived) return { health: null, why: 'Archived, so not checked' }
  if (p.lane === 'parked' || p.lane === 'dropped') return { health: null, why: `${laneLabel(p.lane)}, so not checked` }

  const today = midnight(now)
  const open = db.roadmap_items.filter(r => r.project_id === p.id && r.status !== 'done')
  const due = open.map(r => ({ r, at: toDate(r.due_date) })).filter((x): x is { r: typeof x.r; at: Date } => !!x.at).sort((a, b) => +a.at - +b.at)
  const late = due.filter(x => x.at < today)
  if (late.length) return { health: 'at_risk', why: late.length === 1
    ? `"${late[0].r.title}" was due ${fmtDate(late[0].at)}`
    : `${late.length} steps are overdue, the oldest since ${fmtDate(late[0].at)}` }

  if (p.lane === 'next' || p.lane === 'later') return { health: null, why: `Waiting in ${laneLabel(p.lane)}, so only overdue steps count` }
  if (p.stage === 'idea' && p.lane !== 'now') return { health: null, why: 'Still an idea, so only overdue steps count' }
  if (p.stage === 'public' && !open.length) return { health: null, why: 'Public, with no open steps' }

  // The same date as "Updated" on the card. Rounded, because a day is 23 or 25 hours when the clocks change.
  const { last } = stats(db, p)
  const quiet = last ? Math.round((+today - +midnight(last)) / DAY) : 0
  if (quiet >= STALL_DAYS) return { health: 'stalled', why: `No activity for ${plural(quiet, 'day')}` }

  if (!open.length) return { health: null, why: 'Add a roadmap step to get a label' }
  return { health: 'on_track', why: due.length ? `Nothing overdue, next step due ${fmtDate(due[0].at)}` : 'Active lately. Add due dates for a firmer answer' }
}
