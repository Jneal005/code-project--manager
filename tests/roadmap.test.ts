import { nextStep, ordered } from '../src/lib/roadmap'
import type { RoadmapItem } from '../src/lib/types'

const base: RoadmapItem = { id: '', project_id: 'p', title: '', status: 'todo', is_milestone: false, priority: 0, position: 0, due_date: null }
const mk = (o: Partial<RoadmapItem>): RoadmapItem => ({ ...base, ...o })
const now = new Date(2026, 11, 21)
const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }

eq(nextStep([], now), null, 'empty')
eq(nextStep([mk({ id: 'a', status: 'done' })], now), null, 'all done')
eq(nextStep([mk({ id: 'a', position: 1 }), mk({ id: 'b', position: 0 })], now)!.item.id, 'b', 'order wins when tied')
eq(nextStep([mk({ id: 'a', priority: 3 }), mk({ id: 'b', status: 'doing' })], now)!.item.id, 'b', 'in progress first')
eq(nextStep([mk({ id: 'a', priority: 3 }), mk({ id: 'b', due_date: '2026-12-01' })], now)!.item.id, 'b', 'overdue beats priority')
eq(nextStep([mk({ id: 'a', due_date: '2026-12-30' }), mk({ id: 'b', priority: 2 })], now)!.item.id, 'b', 'priority beats due date')
eq(nextStep([mk({ id: 'a', due_date: '2026-12-30' }), mk({ id: 'b', due_date: '2026-12-25' })], now)!.item.id, 'b', 'soonest due')
eq(nextStep([mk({ id: 'a', due_date: '2026-12-21' })], now)!.overdue, false, 'due today is not overdue')
eq(ordered([mk({ id: 'a', position: 2 }), mk({ id: 'b', position: 1 })])[0].id, 'b', 'ordered')
