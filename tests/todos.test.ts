import { groupTodos } from '../src/lib/todos'
import { buildContext } from '../src/lib/assistant'
import { emptyDb, type Todo } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const mk = (id: string, o: Partial<Todo> = {}): Todo => ({ id, title: id, project_id: null, due_date: null, done_at: null, created_at: '2026-12-01T00:00:00Z', ...o })
const ids = (ts: Todo[]) => ts.map(t => t.id)

const todos = [
  mk('new', { created_at: '2026-12-03T00:00:00Z' }), mk('old'),
  mk('far', { due_date: '2027-01-02' }), mk('soon', { due_date: '2026-12-23' }),
  mk('today', { due_date: '2026-12-22' }), mk('late', { due_date: '2026-12-21' }),
  mk('done1', { done_at: '2026-12-20T00:00:00Z', due_date: '2026-12-01' }), mk('done2', { done_at: '2026-12-21T00:00:00Z' }),
]
const g = groupTodos(todos, '2026-12-22')
eq(ids(g.overdue), ['late'], 'overdue is before today, and finished tasks are never overdue')
eq(ids(g.today), ['today'], 'due today')
eq(ids(g.upcoming), ['soon', 'far'], 'upcoming, soonest first, across the year end')
eq(ids(g.undated), ['old', 'new'], 'undated, oldest first')
eq(ids(g.done), ['done2', 'done1'], 'latest finished first')

const c = JSON.parse(buildContext({ ...emptyDb(), todos }, null, new Date('2026-12-22T12:00:00Z')))
eq(c.todos_open.map((t: { title: string }) => t.title), ['late', 'today', 'soon', 'far', 'old', 'new'], 'the assistant sees open to-dos only')
