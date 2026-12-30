import { dateKey } from './focus'
import type { Db, Project, RoadmapItem, Stage } from './types'
import { groupProblems } from './problems'
import { openTodos } from './todos'

export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface Suggestion { project_id: string; title: string; is_milestone: boolean; priority: number; due_date: string | null; why: string; asked?: boolean }
/** A change to a step that already exists. null leaves that part alone; due_date '' removes the deadline. */
export interface StepChange { step_id: string; status: RoadmapItem['status'] | null; due_date: string | null; is_milestone: boolean | null; why: string; asked?: boolean }
/** What J reported in a check-in. left_off replaces the project's "where I left off" note; '' leaves it alone. */
export interface ProgressNote { project_id: string; title: string; details: string; left_off: string }
export interface NewProject { name: string; description: string; stage: Stage; why: string }
export interface AssistantReply { reply: string; suggestions: Suggestion[]; stepChanges: StepChange[]; newProjects: NewProject[]; notes: ProgressNote[] }

/** Must stay under the server's cap (MAX_CONTEXT_CHARS in api/assistant.ts). */
export const CONTEXT_BUDGET = 100000

const LANE_ORDER: Record<string, number> = { now: 0, next: 1, later: 2, parked: 3, dropped: 4 }
const ROLE_ORDER: Record<string, number> = { main: 0, side: 1, background: 2 }
const cut = (s: string | undefined | null, n: number) => { const t = (s ?? '').trim(); return t.length > n ? t.slice(0, n) + '…' : t }

/**
 * A compact snapshot of J's real data for the AI to read, most important
 * projects first (Now lane, then main / side / background, then the other
 * lanes). Archived projects are left out. Parked and Dropped projects get a
 * short summary. If the snapshot is still too big, projects at the end of the
 * list are shortened until it fits CONTEXT_BUDGET.
 */
export function buildContext(db: Db, focusId: string | null, now = new Date()) {
  const lanesReady = db.projects.some(p => 'lane' in p)
  const rank = (p: Project) => [LANE_ORDER[p.lane ?? ''] ?? 5, ROLE_ORDER[p.focus_role ?? ''] ?? 3, p.lane_position ?? 999]
  const list = db.projects.filter(p => !p.archived || p.id === focusId).sort((a, b) => {
    const x = rank(a), y = rank(b)
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || a.name.localeCompare(b.name)
  })
  const today = dateKey(now) // J's own date: late evening is already tomorrow in UTC

  const short = (p: Project) => ({
    id: p.id, name: p.name, stage: p.stage,
    ...(lanesReady ? { lane: p.lane ?? null, lane_position: p.lane_position ?? null, lane_order_suggested: !!p.lane_suggested, focus_role: p.focus_role ?? null } : {}),
    description: cut(p.description, 200),
    status_note: cut(p.status_note, 200),
    ...(p.tags?.length ? { tags: p.tags } : {}),
  })
  const full = (p: Project) => {
    const items = db.roadmap_items.filter(r => r.project_id === p.id).sort((a, b) => a.position - b.position)
    const open = items.filter(r => r.status !== 'done')
    const done = items.filter(r => r.status === 'done')
    return {
      ...short(p),
      description: cut(p.description, 500),
      status_note: cut(p.status_note, 800),
      key_features: cut(p.key_features, 1000),
      notes: cut(p.notes, 1200),
      where_left_off: cut(p.where_left_off, 800),
      last_updated: p.updated_at.slice(0, 10),
      roadmap_open: open.slice(0, 40).map(r => ({ id: r.id, title: r.title, status: r.status, priority: r.priority, milestone: r.is_milestone, due: r.due_date })),
      roadmap_done_count: done.length,
      roadmap_done_recent: done.slice(-5).map(r => r.title),
      recent_updates: db.updates.filter(u => u.project_id === p.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
        .map(u => ({ date: u.date, version: u.version, title: u.title, body: cut(u.body, 300) })),
      open_problems: db.problems.filter(x => x.project_id === p.id && x.status !== 'solved')
        .map(x => ({ title: x.title, severity: x.severity, status: x.status, since: x.created_at.slice(0, 10),
          latest_comments: db.comments.filter(c => c.parent_type === 'problem' && c.parent_id === x.id)
            .sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-2).map(c => cut(c.body, 300)) })),
      solved_problems_recent: groupProblems(db.problems.filter(x => x.project_id === p.id)).solved.slice(0, 5)
        .map(x => ({ title: x.title, solution: cut(x.solution, 300) })),
      focus_blocks_upcoming: db.focus_blocks.filter(b => b.project_id === p.id && b.status === 'planned' && b.ends_at.slice(0, 10) >= today)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 3).map(b => ({ starts: b.starts_at, ends: b.ends_at, task: b.task })),
    }
  }
  const brief = (p: Project) => p.id !== focusId && (p.lane === 'parked' || p.lane === 'dropped')
  const rows: object[] = list.map(p => brief(p) ? short(p) : full(p))
  const todos_open = openTodos(db.todos).slice(0, 40).map(t => ({ title: t.title, project_id: t.project_id, due: t.due_date }))
  const pack = () => JSON.stringify({ today, lanes_set_up: lanesReady, looking_at_project_id: focusId, todos_open, projects: rows })
  let out = pack()
  // Too big: shorten from the least important end, never the project J is looking at.
  for (let k = list.length - 1; out.length > CONTEXT_BUDGET && k >= 0; k--) {
    if (list[k].id === focusId) continue
    rows[k] = short(list[k]); out = pack()
  }
  return out
}

export class AssistantError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

/** The server gives up after about 50 seconds; this is the browser's backstop. */
const CLIENT_TIMEOUT_MS = 70000

async function post<T>(body: object): Promise<T> {
  let res: Response
  try {
    const { authHeaders } = await import('./supabase') // here, so the tests can load this file without a browser
    res = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json', ...await authHeaders() }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS) })
  } catch (e) {
    if ((e as Error)?.name === 'TimeoutError') throw new AssistantError(504, 'No answer came back in time. The free AI may be busy. Try again in a minute.')
    throw new AssistantError(0, 'Could not reach the assistant. Check your connection.')
  }
  const data = await res.json().catch(() => null) as (T & { error?: string }) | null
  if (!res.ok || !data) throw new AssistantError(res.status, data?.error || (res.status === 404 ? 'The assistant server is not deployed yet.'
    : res.status === 504 ? 'No answer came back in time. The free AI may be busy. Try again in a minute.' : `The assistant failed (${res.status}).`))
  return data
}

/** checkin: J is answering a question the app asked, so what they state is saved without a tap. */
export async function askAssistant(messages: ChatMessage[], context: string, checkin = false): Promise<AssistantReply> {
  const data = await post<Partial<AssistantReply>>({ messages, context, checkin })
  const raw = data as unknown as { new_projects?: NewProject[]; step_changes?: StepChange[]; progress_notes?: ProgressNote[] }
  return { reply: data.reply ?? '', suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
    stepChanges: Array.isArray(raw.step_changes) ? raw.step_changes : [],
    newProjects: Array.isArray(raw.new_projects) ? raw.new_projects : [],
    notes: Array.isArray(raw.progress_notes) ? raw.progress_notes : [] }
}

export interface Summary { summary: string; tags: string[] }

/** A one-line version of a project description, plus tag ideas. */
export async function summarize(name: string, text: string, tags: string[]): Promise<Summary> {
  const data = await post<Partial<Summary>>({ summarize: { name, text, tags } })
  if (!data.summary) throw new AssistantError(502, 'No summary came back. Try again.')
  return { summary: data.summary, tags: Array.isArray(data.tags) ? data.tags : [] }
}
