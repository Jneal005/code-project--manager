import type { GoogleGenAI } from '@google/genai'
import { HttpError, POST, ask, cleanSuggestions, parseRequest } from '../api/assistant'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const status = (f: () => unknown) => { try { f(); return 200 } catch (e) { return e instanceof HttpError ? e.status : -1 } }
const env = { passcode: 'open-sesame', apiKey: 'sk-test' }
const msg = [{ role: 'user', content: 'hi' }]

eq(status(() => parseRequest({ passcode: 'open-sesame', messages: msg }, { passcode: 'x' })), 503, 'missing key is a setup error')
eq(status(() => parseRequest({ passcode: 'open-sesame', messages: msg }, { apiKey: 'k' })), 503, 'missing passcode is a setup error')
eq(status(() => parseRequest({ passcode: 'wrong', messages: msg }, env)), 401, 'wrong passcode refused')
eq(status(() => parseRequest({ messages: msg }, env)), 401, 'no passcode refused')
eq(status(() => parseRequest({ passcode: 'open-sesame', messages: [] }, env)), 400, 'empty chat refused')
eq(status(() => parseRequest({ passcode: 'open-sesame', messages: [{ role: 'system', content: 'x' }] }, env)), 400, 'only user/assistant roles')
eq(status(() => parseRequest({ passcode: 'open-sesame', messages: [...msg, { role: 'assistant', content: 'yo' }] }, env)), 400, 'last turn must be the user')
eq(status(() => parseRequest({ passcode: 'open-sesame', messages: msg, context: 'x'.repeat(130000) }, env)), 413, 'oversized data refused')
eq(parseRequest({ passcode: 'open-sesame', messages: [{ role: 'user', content: 'y'.repeat(9000) }] }, env).messages[0].content.length, 4000, 'long message trimmed')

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
const res = await POST(new Request('http://x/api/assistant', { method: 'POST', body: JSON.stringify({ passcode: 'a', messages: msg }) }))
eq(res.status, 503, 'handler reports missing setup')
eq(((await res.json()) as { error: string }).error.includes('GEMINI_API_KEY'), true, 'setup message names the variable')
