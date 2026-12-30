import { byDay, dayCount, monthWeeks, shiftDay, shiftMonth, validKey } from '../src/lib/calendar'
import type { FocusBlock, Project, RoadmapItem, Todo, Update } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }

const dec = monthWeeks('2026-12-30')
eq([dec.length, dec[0][0], dec[4][6]], [5, '2026-11-29', '2027-01-02'], 'December 2026 fills five weeks, Sunday to Saturday')
eq([monthWeeks('2026-02-10').length, monthWeeks('2026-08-10').length], [4, 6], 'short and long months get the weeks they need')
eq(new Set(monthWeeks('2026-03-10').flat()).size, 35, 'no day repeats when the clocks change')
eq([shiftDay('2026-12-31', 1), shiftDay('2026-03-01', -1)], ['2027-01-01', '2026-02-28'], 'moving by days crosses months and years')
eq([shiftMonth('2026-01-31', 1), shiftMonth('2026-12-30', 1), shiftMonth('2027-01-15', -1)], ['2026-02-28', '2027-01-30', '2026-12-15'], 'moving by months stays inside the target month')
eq([validKey('2026-02-30'), validKey('nope'), validKey(undefined), validKey('2026-02-28')], [null, null, null, '2026-02-28'], 'bad dates in the address are ignored')

const block = (id: string, from: Date): FocusBlock => ({ id, project_id: 'p', task: '', starts_at: from.toISOString(), ends_at: new Date(+from + 7_200_000).toISOString(), status: 'planned' })
const step = (id: string, project_id: string, due_date: string | null) => ({ id, project_id, due_date, priority: 2, position: 0 }) as RoadmapItem
const todo = (id: string, due_date: string | null) => ({ id, due_date, created_at: '1' }) as Todo
const days = byDay({
  projects: [{ id: 'p', archived: false }, { id: 'old', archived: true }] as Project[],
  focus_blocks: [block('late', new Date(2026, 11, 22, 23)), block('early', new Date(2026, 11, 22, 9))],
  roadmap_items: [step('s', 'p', '2026-12-22'), step('hidden', 'old', '2026-12-22'), step('undated', 'p', null)],
  todos: [todo('t', '2026-12-22'), todo('undated', null)],
  updates: [{ id: 'u', date: '2026-12-21', created_at: '1' } as Update],
})
const d = days.get('2026-12-22')!
eq(d.focus.map(b => b.id), ['early', 'late'], 'blocks sit on their local start day, in time order')
eq([d.step.map(s => s.id), d.todo.map(t => t.id)], [['s'], ['t']], 'undated items and archived projects are left out')
eq([days.size, dayCount(d), days.has('2026-12-23')], [2, 4, false], 'a block past midnight counts once')
