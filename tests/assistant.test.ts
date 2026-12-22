import type { GoogleGenAI } from '@google/genai'
import { AllModelsBusy, HttpError, POST, ask, withFallback, cleanSuggestions, parseRequest, rateLimited } from '../api/assistant'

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
  { project_id: 'p1', title: 'Ship login', is_milestone: true, priority: 3, due_date: '2026-12-30', why: 'Unblocks testing.' },
  { project_id: 'p1', title: 'Bad fields', is_milestone: false, priority: 2, due_date: null, why: '' },
], 'suggestions cleaned, unknown projects dropped')

// ask() with a fake client: checks the request shape and reply parsing without using the real API.
let sent: Record<string, unknown> & { contents?: { role: string }[] } = {}
const fake = { models: { generateContent: async (p: typeof sent) => { sent = p; return {
  text: JSON.stringify({ reply: 'Do the login.', suggestions: [{ project_id: 'p1', title: 'Add login', is_milestone: false, priority: 2, due_date: null, why: 'Next.' }] }),
} } } } as unknown as GoogleGenAI
const r = await ask(fake, [{ role: 'user', content: 'what next?' }], JSON.stringify({ projects: [{ id: 'p1', name: 'Burrow' }] }))
eq(r.reply, 'Do the login.', 'reply parsed')
eq(r.suggestions.length, 1, 'suggestion kept')
eq(sent.model, 'gemini-3.8-flash', 'default model')
eq(sent.contents!.map(c => c.role), ['user', 'model', 'user'], 'data turn + chat, Gemini roles')
const bad = { models: { generateContent: async () => ({ text: 'not json' }) } } as unknown as GoogleGenAI
eq((await ask(bad, [{ role: 'user', content: 'x' }], '')).suggestions, [], 'garbled reply is safe')

// Whole handler, with no key configured: a clear setup message, never a crash.
delete process.env.GEMINI_API_KEY
const res = await POST(new Request('http://x/api/assistant', { method: 'POST', body: JSON.stringify({ messages: msg }) }))
eq(res.status, 503, 'handler reports missing setup')
eq(((await res.json()) as { error: string }).error.includes('GEMINI_API_KEY'), true, 'setup message names the variable')

// Request limits: 40 per 10 minutes.
const t0 = Date.parse('2026-12-22T12:00:00Z')
let blocked = 0
for (let i = 0; i < 45; i++) if (rateLimited(t0 + i)) blocked++
eq(blocked, 5, '41st message in 10 minutes is refused')
eq(rateLimited(t0 + 11 * 60 * 1000), false, 'allowed again after the window')

// Busy model: retry once, then the lighter models. Wrong key: stop at once.
const { ApiError } = await import('@google/genai')
const err = (status: number) => new ApiError({ status, message: 'x' })
const opts = { models: ['main', 'main', 'lite', 'lite2'], waitMs: 1, budgetMs: 50000 }
const tried: string[] = []
eq(await withFallback(async m => { tried.push(m); if (m !== 'lite') throw err(503); return 'ok' }, opts), 'ok', 'falls back to the lighter model')
eq(tried, ['main', 'main', 'lite'], 'retried the main model once first')
const tried2: string[] = []
eq(await withFallback(async m => { tried2.push(m); if (tried2.length === 1) throw err(503); return m }, opts), 'main', 'a second try on the main model can succeed')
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
eq(await withFallback(async m => { tried4.push(m); if (m === 'main') throw err(503); if (m === 'lite') throw err(404); return m }, opts), 'lite2', 'a missing fallback model is skipped')
const slow = Date.now()
try { await withFallback(async () => { await new Promise(r => setTimeout(r, 30)); throw err(503) }, { models: ['a', 'b', 'c', 'd', 'e'], waitMs: 1, budgetMs: 12550 }) } catch { /* expected */ }
eq(Date.now() - slow < 1000, true, 'stops trying when the time budget runs out')
