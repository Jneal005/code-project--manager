import type { GoogleGenAI } from '@google/genai'
import { AllModelsBusy, HttpError, POST, ask, parseSummary, summarize, withFallback, cleanNewProjects, cleanSuggestions, parseRequest, rateLimited } from '../api/assistant'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const status = (f: () => unknown) => { try { f(); return 200 } catch (e) { return e instanceof HttpError ? e.status : -1 } }
const env = { apiKey: 'sk-test' }
const msg = [{ role: 'user', content: 'hi' }]

eq(status(() => parseRequest({ messages: msg }, {})), 503, 'missing key is a setup error')
eq(status(() => parseRequest({ messages: msg }, env)), 200, 'no passcode needed')
eq(status(() => parseRequest({ messages: [] }, env)), 400, 'empty chat refused')
eq(status(() => parseRequest({ messages: [{ role: 'system', content: 'x' }] }, env)), 400, 'only user/assistant roles')
eq(status(() => parseRequest({ messages: [...msg, { role: 'assistant', content: 'yo' }] }, env)), 400, 'last turn must be the user')
eq(status(() => parseRequest({ messages: msg, context: 'x'.repeat(130000) }, env)), 413, 'oversized data refused')
eq(parseRequest({ messages: [{ role: 'user', content: 'y'.repeat(9000) }] }, env).messages[0].content.length, 4000, 'long message trimmed')

const ids = new Set(['p1'])
eq(cleanSuggestions([
  { project_id: 'p1', title: ' Ship login ', is_milestone: true, priority: 3, due_date: '2026-12-30', why: 'Unblocks testing.' },
  { project_id: 'nope', title: 'Ghost', is_milestone: false, priority: 1, due_date: null, why: '' },
  { project_id: 'p1', title: 'Bad fields', is_milestone: 'yes', priority: 9, due_date: 'soon', why: 1 },
], ids), [
  { project_id: 'p1', title: 'Ship login', is_milestone: true, priority: 3, due_date: '2026-12-30', why: 'Unblocks testing.', asked: false },
  { project_id: 'p1', title: 'Bad fields', is_milestone: false, priority: 2, due_date: null, why: '', asked: false },
], 'suggestions cleaned, unknown projects dropped')

// ask() with a fake client: checks the request shape and reply parsing without using the real API.
let sent: Record<string, unknown> & { contents?: { role: string }[] } = {}
const fake = { models: { generateContent: async (p: typeof sent) => { sent = p; return {
  text: JSON.stringify({ reply: 'Do the login.', suggestions: [{ project_id: 'p1', title: 'Add login', is_milestone: false, priority: 2, due_date: null, why: 'Next.' }] }),
} } } } as unknown as GoogleGenAI
const r = await ask(fake, [{ role: 'user', content: 'what next?' }], JSON.stringify({ projects: [{ id: 'p1', name: 'Burrow' }] }))
eq(r.reply, 'Do the login.', 'reply parsed')
eq(r.suggestions.length, 1, 'suggestion kept')
eq(sent.model, 'gemini-3.5-flash-lite', 'default model')
eq(sent.contents!.map(c => c.role), ['user', 'model', 'user'], 'data turn + chat, Gemini roles')
const bad = { models: { generateContent: async () => ({ text: 'not json' }) } } as unknown as GoogleGenAI
eq((await ask(bad, [{ role: 'user', content: 'x' }], '')).suggestions, [], 'garbled reply is safe')

// Whole handler, with no key configured: a clear setup message, never a crash.
delete process.env.GEMINI_API_KEY
// The site isn't locked here (see tests/owner.test.ts for a locked one).
const realFetch = globalThis.fetch
globalThis.fetch = (async () => new Response('"open"')) as typeof fetch
const res = await POST(new Request('http://x/api/assistant', { method: 'POST', body: JSON.stringify({ messages: msg }) }))
globalThis.fetch = realFetch
eq(res.status, 503, 'handler reports missing setup')
eq(((await res.json()) as { error: string }).error.includes('GEMINI_API_KEY'), true, 'setup message names the variable')

// Request limits: 40 per 10 minutes.
const t0 = Date.parse('2026-12-22T12:00:00Z')
let blocked = 0
for (let i = 0; i < 45; i++) if (rateLimited(t0 + i)) blocked++
eq(blocked, 5, '41st message in 10 minutes is refused')
eq(rateLimited(t0 + 11 * 60 * 1000), false, 'allowed again after the window')

// Busy model: one quick retry, then the lighter models. Wrong key: stop at once.
const { ApiError } = await import('@google/genai')
const err = (status: number) => new ApiError({ status, message: 'x' })
const opts = { models: ['main', 'lite', 'lite2'], attemptMs: 20000, budgetMs: 50000, waitMs: 1 }
const tried: string[] = []
const r1 = await withFallback(async m => { tried.push(m); if (m !== 'lite') throw err(503); return 'ok' }, opts)
eq([r1.value, r1.model], ['ok', 'lite'], 'falls back to the lighter model')
eq(tried, ['main', 'main', 'lite'], 'a fast "busy" gets one quick retry first')
const tried2: string[] = []
eq((await withFallback(async m => { tried2.push(m); if (tried2.length === 1) throw err(503); return m }, opts)).value, 'main', 'a second try on the main model can succeed')
let busy: unknown
try { await withFallback(async () => { throw err(503) }, opts) } catch (e) { busy = e }
eq(busy instanceof AllModelsBusy && busy.status, 503, 'all busy gives a plain busy error')
let quota: unknown
try { await withFallback(async m => { throw err(m.startsWith('lite') ? 429 : 503) }, opts) } catch (e) { quota = e }
eq((quota as AllModelsBusy).status, 429, 'out of quota is reported as the limit')
const tried3: string[] = []
let keyErr: unknown
try { await withFallback(async m => { tried3.push(m); throw err(403) }, opts) } catch (e) { keyErr = e }
eq([tried3.length, (keyErr as { status: number }).status], [1, 403], 'a bad key is not retried')
const tried4: string[] = []
eq((await withFallback(async m => { tried4.push(m); if (m === 'main') throw err(503); if (m === 'lite') throw err(404); return m }, opts)).value, 'lite2', 'a missing fallback model is skipped')

// A model that hangs: no retry of the same model, and every wait fits inside the budget.
const timeouts: number[] = []
const tried5: string[] = []
const hang = async (m: string, ms: number) => { tried5.push(m); timeouts.push(ms); if (m !== 'lite2') { await new Promise(r => setTimeout(r, Math.min(ms, 40))); throw Object.assign(new Error('t'), { name: 'TimeoutError' }) } return m }
const r5 = await withFallback(hang, { models: ['main', 'lite', 'lite2'], attemptMs: 40, budgetMs: 3200, waitMs: 1 })
eq([r5.value, tried5], ['lite2', ['main', 'lite', 'lite2']], 'a timed-out model is not retried')
eq(r5.attempts.map(a => a.status), [504, 504, 200], 'attempts are recorded')
let late: unknown
const t1 = Date.now()
try { await withFallback(async (_m, ms) => { await new Promise(r => setTimeout(r, ms)); throw Object.assign(new Error('t'), { name: 'TimeoutError' }) }, { models: ['a', 'b', 'c'], attemptMs: 5000, budgetMs: 3300, waitMs: 1 }) } catch (e) { late = e }
eq([(late as AllModelsBusy).status, Date.now() - t1 < 3400], [504, true], 'never runs past the time budget')

// Summaries of a description.
eq(status(() => parseSummary({ text: ' ' }, env)), 400, 'nothing to summarize')
eq(status(() => parseSummary({ text: 'x' }, {})), 503, 'summary needs the key too')
eq(parseSummary({ name: 'A', text: 'y'.repeat(9000), tags: ['Game', 5] }, env).tags, ['Game'], 'tags in use cleaned')
const answering = (text: string) => ({ models: { generateContent: async () => ({ text }) } }) as unknown as GoogleGenAI
const req = { name: 'A', text: 'A long description', tags: [] }
eq(await summarize(answering(JSON.stringify({ summary: ' Short\n one. ', tags: ['Game', 7, 'AI', 'Bot', 'Extra'] })), req), { summary: 'Short one.', tags: ['Game', 'AI', 'Bot'] }, 'summary cleaned')
eq((await summarize(answering(JSON.stringify({ summary: 'word '.repeat(80), tags: null })), req)).summary.length <= 160, true, 'long summary shortened')
let garbled: unknown
try { await summarize(answering('nope'), req) } catch (e) { garbled = e }
eq((garbled as HttpError).status, 502, 'a garbled summary is an error')

// New projects: names already in the library (any case) and duplicates are dropped, bad stages become idea.
eq(cleanNewProjects([
  { name: ' Vocab ', description: '', stage: 'idea', why: 'You asked.' },
  { name: 'burrow', description: 'dup', stage: 'idea', why: '' },
  { name: 'VOCAB', description: 'again', stage: 'idea', why: '' },
  { name: 'Recipe box', description: 'Saves recipes.', stage: 'rocket', why: '' },
  { name: '', description: '', stage: 'idea', why: '' },
], new Set(['burrow'])), [
  { name: 'Vocab', description: '', stage: 'idea', why: 'You asked.' },
  { name: 'Recipe box', description: 'Saves recipes.', stage: 'idea', why: '' },
], 'new projects cleaned')
const fake2 = { models: { generateContent: async () => ({ text: JSON.stringify({ reply: 'Ready to add.', suggestions: [], new_projects: [{ name: 'Vocab', description: '', stage: 'idea', why: 'You asked for it.' }] }) }) } } as unknown as GoogleGenAI
eq((await ask(fake2, [{ role: 'user', content: 'add a project called Vocab' }], JSON.stringify({ projects: [{ id: 'p1', name: 'Burrow' }] }))).new_projects.map(p => p.name), ['Vocab'], 'new project proposal returned')
eq((await ask(fake2, [{ role: 'user', content: 'add Vocab' }], JSON.stringify({ projects: [{ id: 'p1', name: 'vocab' }] }))).new_projects, [], 'existing project not proposed again')
