import { groupProblems, statusPatch } from '../src/lib/problems'
import { buildContext } from '../src/lib/assistant'
import { emptyDb, type Problem, type Project } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const mk = (id: string, o: Partial<Problem> = {}): Problem => ({ id, project_id: 'p', title: id, severity: 'medium', status: 'open', solution: '', created_at: '2026-12-10T00:00:00Z', solved_at: null, ...o })
const ids = (ps: Problem[]) => ps.map(p => p.id)

const problems = [
  mk('low', { severity: 'low', created_at: '2026-12-01T00:00:00Z' }), mk('new'), mk('old', { created_at: '2026-12-02T00:00:00Z' }),
  mk('crit', { severity: 'critical' }), mk('high', { severity: 'high' }), mk('look', { status: 'investigating' }),
  mk('fixed1', { status: 'solved', solved_at: '2026-12-11T00:00:00Z', solution: 'Cleared the cache' }), mk('fixed2', { status: 'solved', solved_at: '2026-12-12T00:00:00Z' }),
]
const g = groupProblems(problems)
eq(ids(g.open), ['crit', 'high', 'old', 'new', 'low'], 'worst first, then longest waiting')
eq(ids(g.investigating), ['look'], 'investigating has its own group')
eq(ids(g.solved), ['fixed2', 'fixed1'], 'latest solved first')

eq(statusPatch(problems[0], 'solved', 'NOW'), { status: 'solved', solved_at: 'NOW' }, 'solving records when')
eq(statusPatch(problems[6], 'open', 'NOW'), { status: 'open', solved_at: null }, 'reopening clears the date and leaves the solution')
eq(statusPatch(problems[6], 'solved', 'NOW'), {}, 'solving twice keeps the first date')

const project = { id: 'p', name: 'P', description: '', stage: 'building', where_left_off: '', liked: false, archived: false, created_at: '2026-12-01', updated_at: '2026-12-01' } as Project
const comments = [{ id: 'c', parent_type: 'problem' as const, parent_id: 'crit', body: 'Only on phones', created_at: '2026-12-11' }]
const c = JSON.parse(buildContext({ ...emptyDb(), projects: [project], problems, comments }, null)).projects[0]
eq(c.open_problems.length, 6, 'the assistant sees unsolved problems')
eq(c.open_problems.find((x: { title: string }) => x.title === 'crit').latest_comments, ['Only on phones'], 'with their comments')
eq(c.solved_problems_recent[1], { title: 'fixed1', solution: 'Cleared the cache' }, 'and recent solutions')
