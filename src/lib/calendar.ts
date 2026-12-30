import type { Db, FocusBlock, RoadmapItem, Todo, Update } from './types'
import { dateKey, start } from './focus'

/** What the calendar can show. All of it is read from the other pages' tables; the calendar stores nothing itself. */
export const KINDS = [
  { key: 'focus', label: 'Focus' },
  { key: 'step', label: 'Deadlines' },
  { key: 'todo', label: 'To-dos' },
  { key: 'update', label: 'Updates' },
] as const
export type Kind = (typeof KINDS)[number]['key']

export interface Day { focus: FocusBlock[]; step: RoadmapItem[]; todo: Todo[]; update: Update[] }
export const emptyDay = (): Day => ({ focus: [], step: [], todo: [], update: [] })
export const dayCount = (d: Day) => d.focus.length + d.step.length + d.todo.length + d.update.length

const parts = (key: string) => key.split('-').map(Number) as [number, number, number]

/** A real YYYY-MM-DD date, or null. Guards addresses typed by hand. */
export function validKey(key: string | undefined) {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
  const [y, m, d] = parts(key)
  return dateKey(new Date(y, m - 1, d)) === key ? key : null
}

export function shiftDay(key: string, n: number) {
  const [y, m, d] = parts(key)
  return dateKey(new Date(y, m - 1, d + n))
}

/** Same day of another month, or that month's last day when it is shorter (Jan 31 to Feb 28). */
export function shiftMonth(key: string, n: number) {
  const [y, m, d] = parts(key)
  const last = new Date(y, m + n, 0).getDate()
  return dateKey(new Date(y, m - 1 + n, Math.min(d, last)))
}

/** The full weeks, Sunday to Saturday, that cover the month of `key`. */
export function monthWeeks(key: string) {
  const [y, m] = parts(key)
  const lead = new Date(y, m - 1, 1).getDay()
  const weeks = Math.ceil((lead + new Date(y, m, 0).getDate()) / 7)
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => dateKey(new Date(y, m - 1, 1 - lead + w * 7 + d))))
}

/** Everything with a date, by local day. A block belongs to the day it starts. Deadlines of archived projects are left out. */
export function byDay(db: Pick<Db, 'projects' | 'focus_blocks' | 'roadmap_items' | 'todos' | 'updates'>) {
  const days = new Map<string, Day>()
  const at = (key: string) => {
    let d = days.get(key)
    if (!d) days.set(key, d = emptyDay())
    return d
  }
  const archived = new Set(db.projects.filter(p => p.archived).map(p => p.id))
  for (const b of [...db.focus_blocks].sort((a, b) => start(a) - start(b))) at(dateKey(new Date(b.starts_at))).focus.push(b)
  for (const r of [...db.roadmap_items].sort((a, b) => b.priority - a.priority || a.position - b.position)) if (r.due_date && !archived.has(r.project_id)) at(r.due_date).step.push(r)
  for (const t of [...db.todos].sort((a, b) => a.created_at.localeCompare(b.created_at))) if (t.due_date) at(t.due_date).todo.push(t)
  for (const u of [...db.updates].sort((a, b) => a.created_at.localeCompare(b.created_at))) at(u.date).update.push(u)
  return days
}
