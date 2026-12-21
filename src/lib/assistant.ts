import type { Db } from './types'

export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface Suggestion { project_id: string; title: string; is_milestone: boolean; priority: number; due_date: string | null; why: string }
export interface AssistantReply { reply: string; suggestions: Suggestion[] }

const PASS_KEY = 'cpm.assistant.passcode'
export const savedPasscode = () => { try { return localStorage.getItem(PASS_KEY) || '' } catch { return '' } }
export const savePasscode = (p: string) => { try { p ? localStorage.setItem(PASS_KEY, p) : localStorage.removeItem(PASS_KEY) } catch { /* ignore */ } }

/**
 * A compact snapshot of J's real data for Claude to read. Archived projects
 * are left out, and long lists are trimmed so a request stays small.
 */
export function buildContext(db: Db, focusId: string | null) {
  const projects = db.projects.filter(p => !p.archived || p.id === focusId).map(p => ({
    id: p.id,
    name: p.name,
    stage: p.stage,
    description: p.description,
    where_left_off: p.where_left_off,
    last_updated: p.updated_at.slice(0, 10),
    roadmap: db.roadmap_items.filter(r => r.project_id === p.id).sort((a, b) => a.position - b.position).slice(0, 60)
      .map(r => ({ title: r.title, status: r.status, priority: r.priority, milestone: r.is_milestone, due: r.due_date })),
    recent_updates: db.updates.filter(u => u.project_id === p.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
      .map(u => ({ date: u.date, version: u.version, title: u.title, body: u.body.slice(0, 400) })),
    open_problems: db.problems.filter(x => x.project_id === p.id && x.status !== 'solved')
      .map(x => ({ title: x.title, severity: x.severity, status: x.status })),
  }))
  return JSON.stringify({ looking_at_project_id: focusId, projects })
}

export class AssistantError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export async function askAssistant(passcode: string, messages: ChatMessage[], context: string): Promise<AssistantReply> {
  let res: Response
  try {
    res = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode, messages, context }) })
  } catch { throw new AssistantError(0, 'Could not reach the assistant. Check your connection.') }
  const data = await res.json().catch(() => null) as (AssistantReply & { error?: string }) | null
  if (!res.ok || !data) throw new AssistantError(res.status, data?.error || (res.status === 404 ? 'The assistant server is not deployed yet.' : `The assistant failed (${res.status}).`))
  return { reply: data.reply ?? '', suggestions: Array.isArray(data.suggestions) ? data.suggestions : [] }
}
