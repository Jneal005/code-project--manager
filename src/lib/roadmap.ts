import type { RoadmapItem } from './types'
import { toDate } from './util'

export const PRIORITIES = [
  { value: 3, label: 'High' },
  { value: 2, label: 'Medium' },
  { value: 1, label: 'Low' },
  { value: 0, label: 'None' },
] as const

export const priorityLabel = (p: number) => PRIORITIES.find(x => x.value === p)?.label ?? 'None'

/** Items in the order J arranged them. */
export const ordered = (items: RoadmapItem[]) =>
  [...items].sort((a, b) => a.position - b.position || a.title.localeCompare(b.title))

/**
 * The single best next step, and why. Ranking: already in progress first,
 * then overdue, then highest priority, then soonest due date, then J's order.
 */
export function nextStep(items: RoadmapItem[], now = new Date()) {
  const open = ordered(items).filter(i => i.status !== 'done')
  if (!open.length) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const due = (i: RoadmapItem) => toDate(i.due_date)?.getTime() ?? Infinity
  const overdue = (i: RoadmapItem) => due(i) < +today
  const pick = [...open].sort((a, b) =>
    Number(b.status === 'doing') - Number(a.status === 'doing') ||
    Number(overdue(b)) - Number(overdue(a)) ||
    b.priority - a.priority ||
    due(a) - due(b) ||
    a.position - b.position)[0]
  const why = pick.status === 'doing' ? 'You already started it'
    : overdue(pick) ? 'It is past its due date'
    : pick.priority >= 3 ? 'It is high priority'
    : due(pick) !== Infinity ? 'It has the nearest due date'
    : 'It is next in your order'
  return { item: pick, why, overdue: overdue(pick) }
}
