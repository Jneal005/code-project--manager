import { POST, readRepo, severityOf, stepsIn, validRepo } from '../api/github'
import { askFrom, dueForSync, parseRepo, startOf, syncText } from '../src/lib/github'
import { emptyDb, type Db, type Project } from '../src/lib/types'
import { stats } from '../src/lib/util'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }

eq(['https://github.com/Me/my-app', 'github.com/Me/my-app.git', ' Me/my-app ', 'https://github.com/Me/my-app/pulls?q=1', 'git@github.com:Me/my-app.git'].map(parseRepo), Array(5).fill('Me/my-app'), 'reads a repo however it is pasted')
eq(['my-app', 'https://evil.com/a/b/c', 'a/..', '', 'a b/c'].map(parseRepo), Array(5).fill(null), 'refuses what is not a repo')
eq(['a/..', 'a/b/c', 'a/b?x=1', '../x', 7].map(validRepo), Array(5).fill(null), 'the server refuses addresses in disguise')

eq(stepsIn('Adds it.\r\n\r\nStep: Phase 2: Core gameplay\r\n- **Completes step:** AI roadmap\nThe next step: is not this one\nSteps: no'), ['Phase 2: Core gameplay', '** AI roadmap'], 'finds the steps a pull request names')
eq([severityOf([{ name: 'priority: high' }]), severityOf([{ name: 'highlight' }]), severityOf(null)], ['high', 'medium', 'medium'], 'severity from labels')

// A pretend GitHub.
const pr = (n: number, merged: string | null, more = {}) => ({ number: n, title: 'PR ' + n, html_url: 'https://github.com/Me/app/pull/' + n, merged_at: merged, updated_at: merged ?? '2026-12-20T00:00:00Z', body: null, ...more })
const asked: { url: string; auth?: string }[] = []
const hub = (over: Record<string, unknown> = {}) => (async (url: string, init: RequestInit) => {
  asked.push({ url, auth: (init.headers as Record<string, string>).authorization })
  const path = url.replace('https://api.github.com', '')
  const rows = path.includes('/pulls?') ? [pr(3, '2026-12-20T10:00:00Z', { body: 'Step: Sign-up' }), pr(2, null), pr(1, '2026-12-01T10:00:00Z')]
    : path.includes('state=open') ? [{ number: 9, title: 'Broken', html_url: 'https://github.com/Me/app/issues/9', state: 'open', updated_at: '2026-12-20T00:00:00Z', labels: [{ name: 'critical' }] }, { number: 4, title: 'x', state: 'open', updated_at: '2026-12-20T00:00:00Z', pull_request: {} }]
    : path.includes('state=closed') ? [] : { id: 5, full_name: 'Me/app', private: false, pushed_at: '2026-12-21T00:00:00Z', has_issues: true, ...over }
  return new Response(JSON.stringify(rows), { status: 200 })
}) as unknown as typeof fetch
const fails = (status: number, headers = {}) => (async () => new Response('{}', { status, headers })) as unknown as typeof fetch
const why = (p: Promise<unknown>) => p.then(() => 'no error', (e: Error) => e.message)

const out = await readRepo('Me/app', '2026-12-10T00:00:00Z', { token: 'k' }, hub())
eq([out.repo_id, out.pushed_at, out.prs.map(p => [p.number, p.steps]), out.issues.map(i => [i.number, i.severity])], [5, '2026-12-21T00:00:00Z', [[3, ['Sign-up']]], [[9, 'critical']]], 'keeps merged work since the start, and real issues only')
eq(asked.every(a => a.url.startsWith('https://api.github.com/repos/Me/app') && a.auth === 'Bearer k'), true, 'the key goes only to GitHub')

asked.length = 0
const hidden = await why(readRepo('Me/app', null, { token: 'k' }, hub({ private: true })))
eq([hidden === await why(readRepo('Me/nope', null, {}, fails(404))), asked.length], [true, 1], 'a private repo looks like a missing one, and its work is never read')
eq((await readRepo('Me/app', null, { token: 'k', allowPrivate: true }, hub({ private: true }))).prs.length, 2, 'the owner can read a private repo')
eq([(await why(readRepo('a/b', null, { token: 'old' }, fails(401)))).includes('expired'), (await why(readRepo('a/b', null, {}, fails(403, { 'x-ratelimit-remaining': '0' })))).includes('GITHUB_TOKEN')], [true, true], 'says when the key expired or is needed')
// The whole request, with a pretend sign-in check in front of the pretend GitHub.
const real = globalThis.fetch
const as = async (access: string | null, repo = 'Me/app') => {
  const gh = hub({ private: true })
  globalThis.fetch = ((url: string, init: RequestInit) => url.includes('/rpc/site_access')
    ? Promise.resolve(access ? new Response(JSON.stringify(access)) : new Response('{}', { status: 500 })) : gh(url, init)) as typeof fetch
  try { return (await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ repo }) }))).status } finally { globalThis.fetch = real }
}
eq([await as('owner'), await as('open'), await as('signed_out'), await as('other'), await as(null)], [200, 404, 401, 401, 503], 'only the signed-in owner of a locked site gets a private repo')
eq(await as('owner', 'a/../..'), 400, 'refuses a bad repo')

const now = Date.parse('2026-12-30T12:00:00Z')
const p = (o: Partial<Project>) => ({ id: 'a', name: 'A', stage: 'building', archived: false, updated_at: '2026-12-01T00:00:00Z', ...o }) as Project
const db = { ...emptyDb(), updates: [{ project_id: 'a', created_at: '2026-12-29T23:01:13Z', date: '2026-12-29' }] } as unknown as Db
eq([startOf(db, 'a', now), startOf(db, 'b', now)], ['2026-12-29T23:01:13.000Z', '2026-10-01T12:00:00.000Z'], 'starts after what is already written, else 90 days back')
eq([askFrom({ github_since: '2026-12-01T00:00:00Z', github_synced_at: '2026-12-20T00:00:00Z' }), askFrom({ github_since: '2026-12-20T00:00:00Z', github_synced_at: '2026-12-20T01:00:00Z' })], ['2026-12-19T00:00:00.000Z', '2026-12-20T00:00:00.000Z'], 'asks from a day before the last sync, never before the start')
const list = [p({ id: 'new', github_repo: 'a/b' }), p({ id: 'none' }), p({ id: 'fresh', github_repo: 'a/b', github_synced_at: '2026-12-30T11:50:00Z' }), p({ id: 'old', github_repo: 'a/b', github_synced_at: '2026-12-30T01:00:00Z' }), p({ id: 'arch', github_repo: 'a/b', archived: true })]
eq(dueForSync({ ...emptyDb(), projects: list }, now).map(x => x.id), ['new', 'old'], 'checks only linked projects that are due')
eq(stats(emptyDb(), p({ github_pushed_at: '2026-12-28T00:00:00Z' })).last?.toISOString(), '2026-12-28T00:00:00.000Z', 'a push counts as the last activity')
eq([syncText({ updates: 2, steps: 1, problems: 0, solved: 0 }), syncText({ updates: 0, steps: 0, problems: 0, solved: 0 })], ['Synced: 2 new updates, 1 step ticked off.', 'Synced. Nothing new.'], 'says what changed')
