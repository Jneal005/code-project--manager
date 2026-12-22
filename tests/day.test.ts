import { dayLine, todayTodos, nowProjects, todayBlocks } from '../src/lib/day'
import type { FocusBlock, Project, Todo } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const at = (day: number, h: number) => new Date(2026, 11, day, h)
const block = (id: string, from: Date, to: Date, status: FocusBlock['status'] = 'planned'): FocusBlock =>
  ({ id, project_id: 'p', task: '', starts_at: from.toISOString(), ends_at: to.toISOString(), status })
const project = (name: string, o: Partial<Project>) => ({ name, archived: false, lane: 'now', ...o }) as Project
const todo = (id: string, due_date: string | null, done_at: string | null = null): Todo => ({ id, title: id, project_id: null, due_date, done_at, created_at: '2026-12-01' })
const ids = (xs: { id: string }[]) => xs.map(x => x.id)

eq(nowProjects([
  project('extra', { lane_position: 1 }), project('back', { focus_role: 'background' }), project('main', { focus_role: 'main', lane_position: 9 }),
  project('side', { focus_role: 'side' }), project('old', { archived: true }), project('later', { lane: 'later' }),
]).map(p => p.name), ['main', 'side', 'back', 'extra'], 'Now lane only: main, side, background, then the rest')

const all = [
  block('pm', at(22, 18), at(22, 21)), block('am', at(22, 9), at(22, 12), 'done'), block('tomorrow', at(23, 9), at(23, 10)),
  block('overnight', at(21, 23), at(22, 1)), block('yesterday', at(21, 9), at(21, 10)),
]
eq(ids(todayBlocks(all, +at(22, 15))), ['am', 'pm'], "today's blocks in time order")
eq(ids(todayBlocks(all, +new Date(2026, 11, 22, 0, 30))), ['overnight', 'am', 'pm'], 'last night\'s block counts while it still runs')

const line = dayLine(todayBlocks(all, +at(22, 15)), +at(22, 15))
eq([line.now, line.ticks.length, Math.round(line.bars[1].left)], [50, 6, 67], 'the line runs 6 AM to midnight')
const night = dayLine([all[3]], +new Date(2026, 11, 22, 0, 30))
eq([night.bars[0].left, night.ticks.length], [0, 8], 'a block from last night is cut off at midnight')

const todos = [todo('none', null), todo('soon', '2026-12-24'), todo('today', '2026-12-22'), todo('late', '2026-12-20'), todo('done', '2026-12-20', 'x')]
eq(ids(todayTodos(todos, '2026-12-22').items), ['late', 'today'], 'only due to-dos, overdue first')
eq(ids(todayTodos(todos.slice(0, 2), '2026-12-22', 1).items), ['soon'], 'nothing due: the next ones, up to the limit')
