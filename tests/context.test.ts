import { CONTEXT_BUDGET, buildContext } from '../src/lib/assistant'
import { emptyDb, type Db, type Project } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const base: Project = { id: '', user_id: '', name: '', description: '', stage: 'idea', where_left_off: '', liked: false, archived: false, created_at: '2026-12-01', updated_at: '2026-12-20T00:00:00Z',
  lane: null, lane_position: null, lane_suggested: false, focus_role: null, key_features: '', status_note: '', notes: '' }
const mk = (o: Partial<Project>): Project => ({ ...base, ...o })
const parse = (db: Db, focus: string | null = null) => JSON.parse(buildContext(db, focus, new Date('2026-12-22T12:00:00Z')))

// Order: Now lane by role (main, side, background), then other lanes, then no lane.
const db = emptyDb()
db.projects = [
  mk({ id: 'park', name: 'Pong', lane: 'parked', lane_position: 1, notes: 'x'.repeat(500) }),
  mk({ id: 'bg', name: 'Bible', lane: 'now', lane_position: 3, focus_role: 'background' }),
  mk({ id: 'none', name: 'Loose' }),
  mk({ id: 'next', name: 'Jobpilot', lane: 'next', lane_position: 1, lane_suggested: true }),
  mk({ id: 'side', name: 'Type', lane: 'now', lane_position: 2, focus_role: 'side' }),
  mk({ id: 'main', name: 'Bot', lane: 'now', lane_position: 1, focus_role: 'main', status_note: 'Has been run.', key_features: 'Strategies' }),
  mk({ id: 'arch', name: 'Old', archived: true, lane: 'now' }),
]
const c = parse(db)
eq(c.projects.map((p: { id: string }) => p.id), ['main', 'side', 'bg', 'next', 'park', 'none'], 'most important first, archived left out')
eq(c.lanes_set_up, true, 'lanes flagged as set up')
eq([c.projects[0].focus_role, c.projects[0].status_note, c.projects[0].key_features], ['main', 'Has been run.', 'Strategies'], 'lane details sent')
eq(c.projects[3].lane_order_suggested, true, 'suggested order flagged')
eq('notes' in c.projects[4], false, 'parked project is a short summary')
eq('notes' in parse(db, 'park').projects[4], true, 'unless J is looking at it')

// Before the lanes SQL has run: rows have no lane columns at all.
const old = emptyDb()
old.projects = [{ id: 'a', user_id: '', name: 'A', description: '', stage: 'idea', where_left_off: '', liked: false, archived: false, created_at: '', updated_at: '2026-12-20T00:00:00Z' }]
const o = parse(old)
eq([o.lanes_set_up, 'lane' in o.projects[0], o.projects[0].status_note], [false, false, ''], 'works before migration 0003')

// Worst case: 24 active projects with every field full and long roadmaps.
const big = emptyDb()
for (let i = 0; i < 24; i++) {
  const id = 'p' + i
  big.projects.push(mk({ id, name: 'Project ' + i, lane: i < 3 ? 'now' : i < 10 ? 'next' : 'later', lane_position: i, focus_role: i < 3 ? (['main', 'side', 'background'] as const)[i] : null,
    description: 'd'.repeat(600), status_note: 's'.repeat(900), key_features: 'k'.repeat(1200), notes: 'n'.repeat(1500), where_left_off: 'w'.repeat(900) }))
  for (let j = 0; j < 50; j++) big.roadmap_items.push({ id: id + j, project_id: id, title: 'Step title number ' + j + ' for this project', status: j < 10 ? 'done' : 'todo', is_milestone: j % 5 === 0, priority: 2, position: j, due_date: '2027-01-15' })
  for (let j = 0; j < 8; j++) big.updates.push({ id: id + 'u' + j, project_id: id, date: '2026-12-1' + j, version: '0.' + j, title: 'Update ' + j, body: 'b'.repeat(500), created_at: '' })
}
const s = buildContext(big, 'p23')
console.log('  worst case size:', s.length, 'chars, budget', CONTEXT_BUDGET)
eq(s.length <= CONTEXT_BUDGET, true, 'worst case fits the budget')
const w = JSON.parse(s)
eq(['notes' in w.projects[0], 'notes' in w.projects[23]], [true, true], 'Now main and the viewed project keep full detail')
