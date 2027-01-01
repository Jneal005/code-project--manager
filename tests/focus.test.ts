import { alarmBlock, customMinutes, barBlock, hasAlerts, blockState, clock, dateKey, dayLabel, focusedMs, nextSlot, overlaps, span, timeKey, toRange, weekStart } from '../src/lib/focus'
import type { FocusBlock } from '../src/lib/types'

const at = (h: number, m = 0, d = 22) => new Date(2026, 11, d, h, m)
const mk = (id: string, from: Date, to: Date, status: FocusBlock['status'] = 'planned'): FocusBlock =>
  ({ id, project_id: 'p', task: '', starts_at: from.toISOString(), ends_at: to.toISOString(), status })
const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }

const b = mk('a', at(17), at(18))
eq(blockState(b, +at(16, 59)), 'upcoming', 'before start')
eq(blockState(b, +at(17)), 'live', 'live at the start minute')
eq(blockState(b, +at(18)), 'ended', 'ended at the end minute')
eq(blockState({ ...b, status: 'done' }, +at(17, 30)), 'done', 'done wins over the clock')

eq(hasAlerts([b]), false, 'early alerts hidden before the column exists')
eq(hasAlerts([{ ...b, alert_minutes: null }]), true, 'early alerts shown once it does')

eq(barBlock([b], +at(16, 49)), null, 'nothing 11 minutes before')
eq(barBlock([b], +at(16, 50))!.state, 'upcoming', 'shows 10 minutes before')
eq(barBlock([b, mk('b', at(18), at(19))], +at(18, 1))!.block.id, 'b', 'running beats finished')
eq(barBlock([b], +at(18, 1))!.state, 'ended', 'asks how it went')
eq(barBlock([b], +at(9, 0, 23)), null, 'stops asking in the bar after 12 hours')

eq(overlaps([b], +at(18), +at(19)).length, 0, 'back to back is fine')
eq(overlaps([b], +at(17, 30), +at(19)).length, 1, 'overlap found')
eq(overlaps([b], +at(17, 30), +at(19), 'a').length, 0, 'ignores itself when editing')

const same = nextSlot(b, +at(15, 52, 23)), next = nextSlot(b, +at(18, 5))
eq(+same.from, +at(17, 0, 23), 'reschedule: later today when that time is still ahead'); eq(+same.to, +at(18, 0, 23), 'reschedule keeps the length')
eq(+next.from, +at(17, 0, 23), 'reschedule: tomorrow when that time has passed')
eq(+nextSlot(mk('n', at(23), at(1, 0, 23)), +at(2, 0, 23)).to, +at(1, 0, 24), 'reschedule past midnight')

const r = toRange('2026-12-22', '17:00', '18:00')!
eq(+r.from, +at(17), 'range start is local time'); eq(+r.to, +at(18), 'range end')
eq(+toRange('2026-12-31', '23:00', '01:00')!.to, +new Date(2027, 0, 1, 1), 'past midnight goes to the next day')
eq(toRange('', '17:00', '18:00'), null, 'missing date')
eq(dateKey(at(17)) + ' ' + timeKey(at(9, 5)), '2026-12-22 09:05', 'keys')

eq(clock(3_600_000), '1:00:00', 'clock hour'); eq(clock(61_500), '1:02', 'clock rounds up'); eq(clock(-5), '0:00', 'clock floor')
eq(span(5_400_000), '1h 30m', 'span'); eq(span(3_600_000), '1h', 'span hour'); eq(span(1_500_000), '25m', 'span minutes')
eq(dayLabel('2026-12-22', at(8)).startsWith('Today'), true, 'today label')

eq(weekStart(at(12)), +at(0, 0, 21), 'week starts Monday'); eq(weekStart(at(12, 0, 27)), +at(0, 0, 21), 'Sunday belongs to that week')
eq(focusedMs([{ ...b, status: 'done' }, b, mk('c', at(1), at(2), 'skipped')]), 3_600_000, 'only done blocks count')
eq(focusedMs([{ ...b, status: 'done' }], +at(0, 0, 23)), 0, 'since filter')

const nx = mk('b', at(18), at(19))
eq(alarmBlock([b], +at(16), 60_000), null, 'no alarm before the block starts')
eq(alarmBlock([nx, b], +at(17, 30), 60_000)!.id, 'a', 'alarm set for the running block')
eq(alarmBlock([b, nx], +at(18) + 30_000, 60_000)!.id, 'a', 'alarm stays with the block that just ended, back to back')
eq(alarmBlock([b, nx], +at(18, 2), 60_000)!.id, 'b', 'then moves to the next one')
eq(alarmBlock([{ ...b, status: 'done' }, nx], +at(18) + 30_000, 60_000)!.id, 'b', 'answering moves on at once')
eq(alarmBlock([b], +at(18, 5), 60_000)!.id, 'a', 'still set shortly after, for a computer that slept')
eq(alarmBlock([b], +at(18, 11), 60_000), null, 'not long after')
eq(customMinutes('7'), 7, 'custom minutes'); eq(customMinutes(' 600 '), 600, 'custom max')
eq([customMinutes(''), customMinutes('0'), customMinutes('601'), customMinutes('-5'), customMinutes('1.5')].every(x => x === null), true, 'custom rejects')
