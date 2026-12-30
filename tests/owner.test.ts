import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SUPABASE_KEY, SUPABASE_URL, siteAccess } from '../api/_owner'
import { POST } from '../api/assistant'

const app = readFileSync('src/lib/supabase.ts', 'utf8')
assert.ok(app.includes(`'${SUPABASE_URL}'`) && app.includes(`'${SUPABASE_KEY}'`), 'the server asks the same database as the site')

const req = (auth?: string) => new Request('http://x/api/assistant', { method: 'POST', body: '{}', headers: auth ? { authorization: auth } : {} })
let sent: Headers
const answer = (status: number, body: unknown) => (async (_u: unknown, init?: RequestInit) => { sent = new Headers(init?.headers); return new Response(JSON.stringify(body), { status }) }) as typeof fetch

assert.equal(await siteAccess(req('Bearer a.b.c'), answer(200, 'owner')), 'owner')
assert.equal(sent!.get('authorization'), 'Bearer a.b.c')
assert.equal(await siteAccess(req('nonsense'), answer(200, 'signed_out')), 'signed_out')
assert.equal(sent!.get('authorization'), null)
assert.equal(await siteAccess(req(), answer(404, { code: 'PGRST202' })), 'open')
assert.equal(await siteAccess(req('Bearer a.b.c'), answer(401, { code: 'PGRST301' })), 'signed_out')
// Anything unexpected is an error, never "open".
await assert.rejects(siteAccess(req(), answer(404, {})))
await assert.rejects(siteAccess(req(), answer(500, {})))
await assert.rejects(siteAccess(req(), answer(200, 'yes')))

// The assistant refuses strangers before it does anything else.
const real = globalThis.fetch
for (const [status, body, want] of [[200, 'signed_out', 401], [200, 'other', 401], [500, {}, 503]] as const) {
  globalThis.fetch = answer(status, body)
  assert.equal((await POST(req())).status, want)
}
globalThis.fetch = real
console.log('owner tests passed')
