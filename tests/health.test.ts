import { health } from '../src/lib/health'
import { fmtDate } from '../src/lib/util'
import { emptyDb, type Db, type Project, type RoadmapItem } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const now = new Date(2026, 11, 30, 9)
const at = (day: number, month = 11) => new Date(2026, month, day, 12).toISOString()
const proj = (o: Partial<Project> = {}): Project => ({ id: 'p', user_id: '', name: 'P', description: '', stage: 'building', where_left_off: '', liked: false, archived: false,
  created_at: at(1), updated_at: at(28), lane: 'now', ...o })
const step = (o: Partial<RoadmapItem> = {}): RoadmapItem => ({ id: 's', project_id: 'p', title: 'S', status: 'todo', is_milestone: false, priority: 0, position: 0, due_date: null, ...o })
const run = (p: Partial<Project>, steps: RoadmapItem[] = [], more: Partial<Db> = {}) => health({ ...emptyDb(), roadmap_items: steps, ...more }, proj(p), now)
const label = (...a: Parameters<typeof run>) => run(...a).health
const late = step({ due_date: '2026-12-29' })
const old = { updated_at: at(16) }

eq(label({}, [step()]), 'on_track', 'recent work and an open step')
eq(label({}, []), null, 'recent work but no steps: no label')
eq(label({}, [late]), 'at_risk', 'overdue step')
eq(label({}, [step({ due_date: '2026-12-30' })]), 'on_track', 'due today is not overdue')
eq(label({}, [{ ...late, status: 'done' }]), null, 'a finished step is never overdue')
eq(label({}, [{ ...late, project_id: 'other' }]), null, "another project's step is ignored")
eq(label(old, [step()]), 'stalled', 'quiet for 14 days')
eq(label({ updated_at: at(17) }, [step()]), 'on_track', 'quiet for 13 days')
eq(label(old, []), 'stalled', 'quiet without steps')
eq(label(old, [late]), 'at_risk', 'overdue wins over quiet')
eq(label(old, [step()], { updates: [{ id: 'u', project_id: 'p', date: '2026-12-25', version: '', title: '', body: '', created_at: '' }] }), 'on_track', 'a dated update counts as activity')
for (const lane of ['parked', 'dropped'] as const) eq(label({ lane, ...old }, [late]), null, `${lane} is never judged`)
eq(label({ archived: true }, [late]), null, 'archived is never judged')
for (const lane of ['next', 'later'] as const) {
  eq(label({ lane, ...old }, [step()]), null, `${lane} is waiting, not stalled`)
  eq(label({ lane }, [late]), 'at_risk', `${lane} with an overdue step`)
}
eq(label({ lane: null, stage: 'idea', ...old }), null, 'an idea with no lane is not stalled')
eq(label({ stage: 'idea', ...old }), 'stalled', 'an idea in Now can stall')
eq(label({ lane: undefined, ...old }), 'stalled', 'works before lanes are set up')
eq(label({ stage: 'public', ...old }), null, 'public and finished is not stalled')
eq(label({ stage: 'public', ...old }, [step()]), 'stalled', 'public with open steps can stall')
eq(run({}, [step({ due_date: '2026-11-02' }), late]).why, `2 steps are overdue, the oldest since ${fmtDate(new Date(2026, 10, 2))}`, 'reason counts overdue steps')
