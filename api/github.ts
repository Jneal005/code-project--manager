// Vercel server function: POST /api/github  { repo: "owner/name", since?: ISO date }
//
// Reads one repo from GitHub for the sync (src/lib/github.ts saves the result).
// It only ever reads. The key, GITHUB_TOKEN, lives in Vercel and never reaches
// the browser or this public repo. Without it, public repos still work, but
// GitHub allows very few requests.
//
// Private repos are read only for the signed-in owner of a locked site
// (api/_owner.ts). While the site is open, a private repo gets the same answer
// as one that doesn't exist, because anyone could read what it syncs.
import { siteAccess, type Access } from './_owner.js'

const API = 'https://api.github.com'
const TIMEOUT_MS = 8000
const MAX_PAGES = 3
const MAX_TITLE = 200
const WINDOW_MS = 10 * 60 * 1000
const LIMIT_PER_WINDOW = 120

export interface GitHubPr { number: number; title: string; url: string; merged_at: string; steps: string[] }
export interface GitHubIssue { number: number; title: string; url: string; state: 'open' | 'closed'; severity: 'low' | 'medium' | 'high' | 'critical' }
export interface RepoActivity { repo: string; repo_id: number; pushed_at: string | null; prs: GitHubPr[]; issues: GitHubIssue[] }

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

/** "owner/name", or null. Strict, because it becomes part of an address. */
export function validRepo(repo: unknown): string | null {
  if (typeof repo !== 'string') return null
  const m = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/.exec(repo.trim())
  return m && !/^\.+$/.test(m[2]) ? m[0] : null
}

/** Lines such as "Step: Build the sign-up page" or "- **Completes step:** ..." in a pull request's description. */
export function stepsIn(body: string | null | undefined): string[] {
  const found = (body ?? '').matchAll(/^[ \t>*_-]*(?:completes[ \t]+|finishes[ \t]+)?(?:roadmap[ \t]+)?step[*_]*[ \t]*:[ \t]*(.+)$/gim)
  return [...found].map(m => m[1].trim().slice(0, MAX_TITLE)).slice(0, 20)
}

export function severityOf(labels: unknown): GitHubIssue['severity'] {
  const names = (Array.isArray(labels) ? labels : []).map(l => String((typeof l === 'string' ? l : l?.name) ?? '').toLowerCase())
  return (['critical', 'high', 'low'] as const).find(s => names.some(n => n.split(/[^a-z]+/).includes(s))) ?? 'medium'
}

type Raw = Record<string, any>

const NOT_FOUND = 'No repo with that name can be read. Check the spelling. A private repo works only once the site is locked to you, with a GitHub key that can read it.'

export async function readRepo(repo: string, since: string | null, env: { token?: string; allowPrivate?: boolean }, get: typeof fetch = fetch): Promise<RepoActivity> {
  const call = async (path: string): Promise<any> => {
    let res: Response
    try {
      res = await get(API + path, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'code-project-manager', ...(env.token ? { authorization: `Bearer ${env.token}` } : {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch { throw new HttpError(502, 'GitHub did not answer. Try again in a minute.') }
    if (res.ok) return res.json()
    if (res.status === 401) throw new HttpError(503, 'GitHub refused the key. It may have expired: create a new one and replace GITHUB_TOKEN in Vercel, then redeploy.')
    if (res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after'))))
      throw new HttpError(429, env.token ? 'GitHub’s hourly limit is used up. Try again later.' : 'GitHub’s limit for visitors without a key is used up. Add GITHUB_TOKEN in Vercel, or try again in an hour.')
    if (res.status === 404 || res.status === 451) throw new HttpError(404, NOT_FOUND)
    if (res.status === 403) throw new HttpError(403, 'The GitHub key can’t read this repo’s pull requests or issues. Give it read access to both.')
    throw new HttpError(502, `GitHub had a problem (code ${res.status}). Try again in a minute.`)
  }

  const info = await call(`/repos/${repo}`)
  if (info.private !== false && !env.allowPrivate) throw new HttpError(404, NOT_FOUND)
  const base = `/repos/${validRepo(info.full_name)}`

  // Newest activity first, stopping once everything left is older than `since`.
  const recent = async (path: string) => {
    const out: Raw[] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const rows: Raw[] = await call(`${base}${path}&sort=updated&direction=desc&per_page=100&page=${page}`)
      out.push(...rows)
      if (rows.length < 100 || (since && Date.parse(rows[rows.length - 1].updated_at) < Date.parse(since))) break
    }
    return out
  }
  const [pulls, open, closed] = await Promise.all([
    recent('/pulls?state=closed'),
    info.has_issues === false ? [] : recent('/issues?state=open'),
    info.has_issues === false ? [] : recent('/issues?state=closed'),
  ])
  const cut = (t: unknown) => String(t ?? '').trim().slice(0, MAX_TITLE) || 'Untitled'
  return {
    repo: info.full_name, repo_id: info.id, pushed_at: info.pushed_at ?? null,
    prs: pulls.filter(p => p.merged_at && (!since || Date.parse(p.merged_at) >= Date.parse(since)))
      .map(p => ({ number: p.number, title: cut(p.title), url: p.html_url, merged_at: p.merged_at, steps: stepsIn(p.body) })).reverse(),
    // GitHub lists pull requests as issues too.
    issues: [...open, ...closed].filter(i => !i.pull_request)
      .map(i => ({ number: i.number, title: cut(i.title), url: i.html_url, state: i.state === 'closed' ? 'closed' as const : 'open' as const, severity: severityOf(i.labels) })),
  }
}

let hits: number[] = []
function rateLimited(now = Date.now()) {
  hits = hits.filter(t => now - t < WINDOW_MS)
  if (hits.length >= LIMIT_PER_WINDOW) return true
  hits.push(now)
  return false
}

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(request: Request): Promise<Response> {
  try {
    let access: Access
    try { access = await siteAccess(request) } catch { throw new HttpError(503, 'Could not check who is signed in. Try again in a minute.') }
    if (access !== 'owner' && access !== 'open') throw new HttpError(401, 'Sign in as the owner to sync.')
    let b: { repo?: unknown; since?: unknown } | null
    try { b = await request.json() } catch { throw new HttpError(400, 'The request was not valid JSON.') }
    const repo = validRepo(b?.repo)
    if (!repo) throw new HttpError(400, 'Write the repo as owner/name, like Jneal005/my-app.')
    const since = typeof b?.since === 'string' && !isNaN(Date.parse(b.since)) ? b.since : null
    if (rateLimited()) throw new HttpError(429, 'Too many syncs for now. Try again in a few minutes.')
    return json(200, await readRepo(repo, since, { token: process.env.GITHUB_TOKEN?.trim() || undefined, allowPrivate: access === 'owner' }))
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message })
    console.error('GitHub sync failed', (e as Error).message)
    return json(500, { error: 'The sync hit a problem. Try again in a minute.' })
  }
}
