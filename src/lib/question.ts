import type { Db, Project } from './types'
import { health } from './health'
import { nextStep } from './roadmap'
import { fmtDate, toDate } from './util'

/** A question about one project, worked out from its saved rows. `quick` are one-tap answers. */
export interface Question { id: string; projectId: string; text: string; quick: string[]; urgent: boolean }

const DAY = 86_400_000
const SOON_DAYS = 3
const cut = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).trimEnd() + '…' : t }

/** Everything worth asking about a project, the most useful question first. There is always at least one. */
export function questionsFor(db: Db, p: Project, now = new Date()): Question[] {
  const out: Question[] = []
  const add = (kind: string, text: string, quick: string[], urgent = false) => out.push({ id: `${p.id}:${kind}`, projectId: p.id, text, quick, urgent })
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const open = db.roadmap_items.filter(r => r.project_id === p.id && r.status !== 'done').sort((a, b) => a.position - b.position)
  const finished = (title: string) => `I finished "${title}"`

  const due = open.map(r => ({ r, at: toDate(r.due_date) })).filter((x): x is { r: typeof x.r; at: Date } => !!x.at).sort((a, b) => +a.at - +b.at)[0]
  if (due && due.at < today) add('late:' + due.r.id, `"${due.r.title}" for ${p.name} was due ${fmtDate(due.at)}. Did it get done?`,
    [finished(due.r.title), `Give "${due.r.title}" one more week`, "I'm stuck on it"], true)
  else if (due && +due.at - +today <= SOON_DAYS * DAY) add('soon:' + due.r.id, `"${due.r.title}" for ${p.name} is due ${fmtDate(due.at)}. Are you on track?`,
    [finished(due.r.title), "Yes, I'm on track", 'I need more time'], true)

  const h = health(db, p, now)
  if (h.health === 'stalled') add('quiet', `${p.name} has been quiet for a while. What's holding it up?`, ["I'm stuck", "I've been busy with other things", 'Help me plan the next steps'])

  const doing = open.find(r => r.status === 'doing' && r.id !== due?.r.id)
  if (doing) add('doing:' + doing.id, `How far have you gotten with "${doing.title}" on ${p.name}?`, [finished(doing.title), 'About halfway', "I'm stuck on it"])

  const next = nextStep(open, now)?.item
  if (next && next.status === 'todo' && next.id !== due?.r.id) add('next:' + next.id, `Have you started "${next.title}" for ${p.name}?`, [`I started "${next.title}"`, finished(next.title), 'Not yet'])
  if (!open.length) add('plan', p.stage === 'public' ? `What would make ${p.name} better?` : `What does ${p.name} need next?`, ['Help me plan the next steps'])

  if (p.where_left_off.trim()) add('left', `You left off ${p.name} at "${cut(p.where_left_off, 90).replace(/[.\s]+$/, '')}". Where is it now?`, ["It's still there", 'Help me plan the next steps'])
  else add('where', `Where did you leave off on ${p.name}?`, ["I haven't started yet", 'Help me plan the next steps'])
  add('done', `What have you gotten done on ${p.name} lately?`, ['Nothing new', 'Help me plan the next steps'])
  return out
}

const ROLES = ['main', 'side', 'background']

/** The projects to ask about on our own: the Now lane, main first. Without one, active projects, the latest first. */
export function askable(db: Db): Project[] {
  const live = db.projects.filter(p => !p.archived)
  const rank = (p: Project) => { const i = ROLES.indexOf(p.focus_role ?? ''); return i < 0 ? 9 : i }
  const nowLane = live.filter(p => p.lane === 'now').sort((a, b) => rank(a) - rank(b) || (a.lane_position ?? 99) - (b.lane_position ?? 99))
  if (nowLane.length) return nowLane
  return live.filter(p => p.lane !== 'parked' && p.lane !== 'dropped').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 3)
}

/**
 * The question to show. Deadlines go first, then each project's best question before anyone's second.
 * `recent` holds the ids already shown, newest last: those wait until every other question had a turn.
 */
export function pickQuestion(db: Db, projectId: string | null, recent: string[], now = new Date()): Question | null {
  const chosen = projectId ? db.projects.filter(p => p.id === projectId) : askable(db)
  const all = chosen.flatMap(p => questionsFor(db, p, now).map((q, at) => ({ q, at })))
    .sort((a, b) => Number(b.q.urgent) - Number(a.q.urgent) || a.at - b.at).map(x => x.q)
  return all.find(q => !recent.includes(q.id)) ?? all.sort((a, b) => recent.lastIndexOf(a.id) - recent.lastIndexOf(b.id))[0] ?? null
}

const STORE = 'cpm.asked'
export function recentQuestions(): string[] {
  try { const x = JSON.parse(localStorage.getItem(STORE) || '[]'); return Array.isArray(x) ? x.filter(i => typeof i === 'string') : [] } catch { return [] }
}
export function rememberQuestion(id: string) {
  try { localStorage.setItem(STORE, JSON.stringify([...recentQuestions().filter(x => x !== id), id].slice(-30))) } catch { /* repeats sooner */ }
}
