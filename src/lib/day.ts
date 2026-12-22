import type { FocusBlock, Project, Todo } from './types'
import { blockState, dateKey, end, start } from './focus'
import { groupTodos } from './todos'

const ROLE_ORDER: Record<string, number> = { main: 0, side: 1, background: 2 }

/** The Now lane: main, side, background, then anything else in lane order. */
export const nowProjects = (projects: Project[]) => projects.filter(p => p.lane === 'now' && !p.archived).sort((a, b) =>
  (ROLE_ORDER[a.focus_role ?? ''] ?? 3) - (ROLE_ORDER[b.focus_role ?? ''] ?? 3) ||
  (a.lane_position ?? 999) - (b.lane_position ?? 999) || a.name.localeCompare(b.name))

/** Blocks that start today, plus one from last night that is still running. */
export function todayBlocks(blocks: FocusBlock[], now: number) {
  const key = dateKey(new Date(now))
  return blocks.filter(b => dateKey(new Date(b.starts_at)) === key || blockState(b, now) === 'live').sort((a, b) => start(a) - start(b))
}

/** Overdue and due today. With nothing due, the next few open to-dos instead. */
export function todayTodos(todos: Todo[], today: string, max = 4) {
  const g = groupTodos(todos, today)
  const due = [...g.overdue, ...g.today], rest = [...g.upcoming, ...g.undated]
  return { due, items: due.length ? due : rest.slice(0, max), open: due.length + rest.length }
}

/** The day as a line: 6 AM (earlier if something is earlier) to midnight, with positions in percent. */
export function dayLine(blocks: FocusBlock[], now: number) {
  const d = new Date(now)
  const at = (h: number) => +new Date(d.getFullYear(), d.getMonth(), d.getDate(), h)
  const first = Math.min(now, ...blocks.map(start))
  const fromHour = first < at(0) ? 0 : Math.min(6, Math.floor(new Date(first).getHours() / 3) * 3)
  const from = at(fromHour), to = at(24)
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100))
  const ticks: { at: number; left: number }[] = []
  for (let h = fromHour; h < 24; h += 3) ticks.push({ at: at(h), left: pct(at(h)) })
  return { now: pct(now), ticks, bars: blocks.map(b => ({ block: b, left: pct(start(b)), width: pct(end(b)) - pct(start(b)) })) }
}
