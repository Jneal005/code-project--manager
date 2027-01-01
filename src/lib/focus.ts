import type { FocusBlock } from './types'

export const MIN = 60_000
const pad = (n: number) => String(n).padStart(2, '0')

export type BlockState = 'upcoming' | 'live' | 'ended' | 'done' | 'skipped'
export const start = (b: FocusBlock) => Date.parse(b.starts_at)
export const end = (b: FocusBlock) => Date.parse(b.ends_at)

/** 'ended' means the time ran out and J hasn't said how it went yet. */
export function blockState(b: FocusBlock, now: number): BlockState {
  if (b.status !== 'planned') return b.status
  return now < start(b) ? 'upcoming' : now < end(b) ? 'live' : 'ended'
}

const SOON = 10 * MIN
const RECENT = 12 * 60 * MIN

/** Early alert choices, in minutes before the start. */
export const ALERTS = [5, 10, 15, 30, 60]
/** False until migration 0008 has added the column. */
export const hasAlerts = (blocks: FocusBlock[]) => !blocks.length || blocks.some(b => b.alert_minutes !== undefined)

/** The one block the timer bar should show: running now, else just finished, else about to start. */
export function barBlock(blocks: FocusBlock[], now: number): { block: FocusBlock; state: 'live' | 'ended' | 'upcoming' } | null {
  const of = (s: BlockState) => blocks.filter(b => blockState(b, now) === s)
  const live = of('live').sort((a, b) => start(b) - start(a))[0]
  if (live) return { block: live, state: 'live' }
  const ended = of('ended').filter(b => now - end(b) < RECENT).sort((a, b) => end(b) - end(a))[0]
  if (ended) return { block: ended, state: 'ended' }
  const soon = of('upcoming').filter(b => start(b) - now <= SOON).sort((a, b) => start(a) - start(b))[0]
  return soon ? { block: soon, state: 'upcoming' } : null
}

/** The next time the block's own clock times come around, same length. A missed 5pm block moves to the next 5pm. */
export function nextSlot(b: FocusBlock, now: number): { from: Date; to: Date } {
  const from = new Date(now), was = new Date(b.starts_at)
  from.setHours(was.getHours(), was.getMinutes(), 0, 0)
  if (+from <= now) from.setDate(from.getDate() + 1)
  return { from, to: new Date(+from + Math.max(MIN, end(b) - start(b))) }
}

/**
 * The block whose end the alarm is set for. One that just ended keeps the alarm for
 * `ringMs`, even when the next block has already started; then the running one that
 * ends first; then one that ended a little earlier, in case the computer was asleep.
 */
export function alarmBlock(blocks: FocusBlock[], now: number, ringMs: number) {
  const byEnd = blocks.filter(b => b.status === 'planned' && start(b) <= now).sort((a, b) => end(a) - end(b))
  return byEnd.find(b => end(b) <= now && now - end(b) < ringMs) ?? byEnd.find(b => end(b) > now)
    ?? byEnd.findLast(b => now - end(b) < SOON) ?? null
}

/** Minutes typed into the "Custom" box: a whole number from 1 to 600, else null. */
export function customMinutes(text: string) {
  const n = /^\d{1,3}$/.test(text.trim()) ? Number(text) : 0
  return n >= 1 && n <= 600 ? n : null
}

/** Planned blocks that share time with [from, to). Back-to-back blocks don't count. */
export const overlaps = (blocks: FocusBlock[], from: number, to: number, ignoreId?: string) =>
  blocks.filter(b => b.id !== ignoreId && b.status === 'planned' && start(b) < to && end(b) > from)

/** Local date + times to timestamps. An end at or before the start means the next day (11pm to 1am). */
export function toRange(date: string, from: string, to: string): { from: Date; to: Date } | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date), a = /^(\d{2}):(\d{2})/.exec(from), z = /^(\d{2}):(\d{2})/.exec(to)
  if (!d || !a || !z) return null
  const at = (t: RegExpExecArray, plus = 0) => new Date(+d[1], +d[2] - 1, +d[3] + plus, +t[1], +t[2])
  const s = at(a)
  let e = at(z)
  if (e <= s) e = at(z, 1)
  return { from: s, to: e }
}

export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const timeKey = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** 5025000 -> "1:23:45", 62000 -> "1:02". Rounds up so it reads 0:00 only when time is up. */
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
  return (h ? `${h}:${pad(m)}` : String(m)) + ':' + pad(s % 60)
}

/** 5400000 -> "1h 30m" */
export function span(ms: number) {
  const m = Math.round(ms / MIN), h = Math.floor(m / 60)
  return !h ? `${m}m` : m % 60 ? `${h}h ${m % 60}m` : `${h}h`
}

const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
export const timeRange = (b: FocusBlock) => {
  const s = new Date(b.starts_at), e = new Date(b.ends_at)
  return `${time(s)} – ${time(e)}${dateKey(s) === dateKey(e) ? '' : ' (next day)'}`
}

export function dayLabel(key: string, now: Date) {
  const [y, m, d] = key.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  const text = day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(y === now.getFullYear() ? {} : { year: 'numeric' }) })
  const off = (n: number) => dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n))
  return key === off(0) ? `Today, ${text}` : key === off(1) ? `Tomorrow, ${text}` : key === off(-1) ? `Yesterday, ${text}` : text
}

/** Time in blocks J marked done, optionally only those that started at or after `since`. */
export const focusedMs = (blocks: FocusBlock[], since = -Infinity) =>
  blocks.filter(b => b.status === 'done' && start(b) >= since).reduce((n, b) => n + end(b) - start(b), 0)

/** Monday 00:00 of the current week, local time. */
export const weekStart = (now: Date) => +new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
