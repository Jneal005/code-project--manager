import type { Db, Project } from './types'
import { plural } from './util'

/** What api/github.ts answers. Same shape as RepoActivity there. */
interface GitHubPr { number: number; title: string; url: string; merged_at: string; steps: string[] }
interface GitHubIssue { number: number; title: string; url: string; state: 'open' | 'closed'; severity: string }
interface RepoActivity { repo: string; repo_id: number; pushed_at: string | null; prs: GitHubPr[]; issues: GitHubIssue[] }

const DAY = 86_400_000
/** Opening the site checks a repo again only after this long. */
export const FRESH_MS = 15 * 60_000

/** True once migration 0012 has run (rows carry the column). */
export const hasGitHub = (db: Db) => db.projects.some(p => 'github_repo' in p)

/** Accepts "owner/name" or anything copied from GitHub's address bar. */
export function parseRepo(text: string): string | null {
  const t = text.trim().replace(/^git@github\.com:/i, '').replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
  const m = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/.exec(t)
  const name = m?.[2].replace(/\.git$/i, '')
  return m && name && !/^\.+$/.test(name) ? `${m[1]}/${name}` : null
}

/** Where a newly linked repo's history starts: after the newest update already written, so nothing is told twice. Else 90 days back. */
export function startOf(db: Db, projectId: string, now = Date.now()): string {
  const written = db.updates.filter(u => u.project_id === projectId).map(u => Date.parse(u.created_at))
  return new Date(written.length ? Math.max(...written) : now - 90 * DAY).toISOString()
}

/** How far back to ask GitHub: a day before the last sync, as overlap is harmless, but never before the start. */
export function askFrom(p: Pick<Project, 'github_since' | 'github_synced_at'>): string | null {
  const times = [p.github_since, p.github_synced_at && new Date(Date.parse(p.github_synced_at) - DAY).toISOString()].filter(Boolean) as string[]
  return times.length ? new Date(Math.max(...times.map(t => Date.parse(t)))).toISOString() : null
}

/** Linked projects worth checking when the site opens, longest ago first. */
export const dueForSync = (db: Db, now = Date.now()) => db.projects
  .filter(p => p.github_repo && !p.archived && !(p.github_synced_at && now - Date.parse(p.github_synced_at) < FRESH_MS))
  .sort((a, b) => (a.github_synced_at ?? '').localeCompare(b.github_synced_at ?? ''))

export async function fetchRepo(repo: string, since: string | null): Promise<{ data: RepoActivity; error: null } | { data: null; error: string }> {
  try {
    const { authHeaders } = await import('./supabase') // here, so the tests can load this file without a browser
    const res = await fetch('/api/github', { method: 'POST', headers: { 'content-type': 'application/json', ...await authHeaders() }, body: JSON.stringify({ repo, since }), signal: AbortSignal.timeout(30_000) })
    const data = await res.json().catch(() => null)
    if (res.ok && data) return { data, error: null }
    return { data: null, error: data?.error ?? 'The sync did not answer. Try again in a minute.' }
  } catch { return { data: null, error: 'Could not reach the sync. Check your connection and try again.' } }
}

/** The day it was merged, where J is. */
export function prRow(pr: GitHubPr) {
  const d = new Date(pr.merged_at), pad = (n: number) => String(n).padStart(2, '0')
  return { number: pr.number, title: pr.title, url: pr.url, steps: pr.steps, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
}

export interface SyncCounts { updates: number; steps: number; problems: number; solved: number }
export function syncText(c: SyncCounts): string {
  const parts = [c.updates && plural(c.updates, 'new update'), c.steps && `${plural(c.steps, 'step')} ticked off`,
    c.problems && plural(c.problems, 'new problem'), c.solved && `${plural(c.solved, 'problem')} solved`].filter(Boolean)
  return parts.length ? `Synced: ${parts.join(', ')}.` : 'Synced. Nothing new.'
}
