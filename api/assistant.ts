// Vercel server function: POST /api/assistant
//
// This file runs on Vercel's servers, never in the browser. It is the only
// place that holds the AI key (GEMINI_API_KEY, from Google AI Studio's free
// tier), so the key never reaches visitors or the public GitHub repo.
//
// No passcode (J's choice, 2026-12-22): anyone with the site link can chat.
// Protection that remains:
//   1. Per-server request limits (per 10 minutes and per day), and size limits
//      on what can be sent.
//   2. The free tier has no billing, so the worst case is hitting Google's
//      daily request limit, not a bill.
import { ApiError, GoogleGenAI } from '@google/genai'

// Set GEMINI_MODEL in Vercel to switch models without a code change.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash'
// Lighter free-tier models to try when the main one is busy (503) or out of quota (429).
// Each model has its own free quota. Override with GEMINI_FALLBACK_MODELS="a,b".
const FALLBACK_MODELS = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite').split(',').map(s => s.trim()).filter(Boolean)
// Busy or temporary errors worth another try (Gemini's troubleshooting guide: retry 429, 408 and 5xx).
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504])
const ATTEMPT_TIMEOUT_MS = 25000
const TOTAL_BUDGET_MS = 50000 // stays inside the function's 60 second limit (vercel.json)
const MAX_MESSAGES = 30
const MAX_MESSAGE_CHARS = 4000
const MAX_CONTEXT_CHARS = 120000
const LIMIT_PER_WINDOW = 40
const WINDOW_MS = 10 * 60 * 1000
const LIMIT_PER_DAY = 300

export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface Suggestion { project_id: string; title: string; is_milestone: boolean; priority: number; due_date: string | null; why: string }
export interface AssistantReply { reply: string; suggestions: Suggestion[] }

const SYSTEM = `You are the assistant inside J's "Code Project Management" app, a hub for J's software projects.
You talk with J about their projects: where each one stands, what to build next, how best to approach it, and what is blocking it.

You receive a JSON snapshot of J's real data (projects, stages, roadmap steps, recent updates, open problems, "where I left off" notes) and, when set, the project J is looking at.
Base every claim on that data. If something is not in the data, say you don't know rather than guessing. Never invent progress numbers.

When a concrete next step would help, put it in "suggestions" so J can add it to that project's roadmap with one tap. Rules for suggestions:
- Only suggest steps for projects in the data, using their exact "id" as project_id.
- Each title is a short action J can do (under 80 characters), not a duplicate of an existing roadmap step or open to-do.
- priority: 3 high, 2 medium, 1 low, 0 none. is_milestone true only for a meaningful finished outcome (milestones drive the progress bar).
- due_date is YYYY-MM-DD or null; set one only when J mentions timing.
- "why" is one short sentence.
- Suggest at most 5, and none when J is just chatting or asking a question that does not need new steps.
Nothing is added until J taps "Add to roadmap", so present suggestions as proposals.

Priority lanes (when "lanes_set_up" is true): every project can sit in a lane: now, next, later, parked or dropped. Projects are listed most important first.
J's rule is one of each in the Now lane: one "main" project (most of J's time), one "side" project (smaller sessions), and one "background" project (a little each week, no deadline).
- "What should I work on today?": pick from the Now lane. Lead with the main project unless it is blocked; offer the side project as the second option and mention the background project only as a light touch. Inside a project, rank steps by deadlines (overdue and soonest due), momentum (steps in progress, recent updates, upcoming focus blocks), and blockers (open problems). Say why in one line each.
- Only recommend Next or Later projects when J asks about them, or when a Now project is blocked or finished; then suggest which one should move up.
- Never push Parked or Dropped projects unless J asks about them.
- If the Now lane breaks the rule (more than one main, side or background, a missing role, or more than three projects), point it out once and suggest a fix.
- lane_order_suggested true means the order was proposed and J has not confirmed it yet.
"todos_open" is J's to-do list: quick tasks, some linked to a project by project_id. They are separate from roadmap steps and never count toward progress. When J asks what to do today, also mention the ones that are overdue or due today.
If "lanes_set_up" is false, rank all projects by deadlines, momentum and blockers instead.
Use J's own words in status_note, key_features and notes; they are the best record of where each project stands.
Write "reply" in plain, friendly sentences. J is learning, so explain briefly when it helps. Keep it short: a few sentences or a short list.`

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'suggestions'],
  properties: {
    reply: { type: 'string', description: 'What to say to J.' },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['project_id', 'title', 'is_milestone', 'priority', 'due_date', 'why'],
        properties: {
          project_id: { type: 'string' },
          title: { type: 'string' },
          is_milestone: { type: 'boolean' },
          priority: { type: 'integer', enum: [0, 1, 2, 3] },
          due_date: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          why: { type: 'string' },
        },
      },
    },
  },
} as const

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const hits: number[] = []
let day = '', dayCount = 0
export function rateLimited(now = Date.now()) {
  const d = new Date(now).toISOString().slice(0, 10)
  if (d !== day) { day = d; dayCount = 0 }
  while (hits.length && now - hits[0] > WINDOW_MS) hits.shift()
  if (hits.length >= LIMIT_PER_WINDOW || dayCount >= LIMIT_PER_DAY) return true
  hits.push(now); dayCount++
  return false
}

/** Checks the request and returns clean values, or throws HttpError. */
export function parseRequest(body: unknown, env: { apiKey?: string }) {
  if (!env.apiKey) throw new HttpError(503, 'The assistant is not set up yet: add GEMINI_API_KEY in Vercel, then redeploy.')
  const b = (body ?? {}) as Record<string, unknown>
  if (!Array.isArray(b.messages) || !b.messages.length) throw new HttpError(400, 'No message to send.')
  const messages: ChatMessage[] = b.messages.slice(-MAX_MESSAGES).map(m => {
    const r = m as Record<string, unknown>
    if ((r.role !== 'user' && r.role !== 'assistant') || typeof r.content !== 'string' || !r.content.trim())
      throw new HttpError(400, 'A message was not in the right shape.')
    return { role: r.role, content: r.content.slice(0, MAX_MESSAGE_CHARS) }
  })
  while (messages.length && messages[0].role !== 'user') messages.shift()
  if (!messages.length || messages[messages.length - 1].role !== 'user') throw new HttpError(400, 'The last message must be from you.')
  const context = typeof b.context === 'string' ? b.context : ''
  if (context.length > MAX_CONTEXT_CHARS) throw new HttpError(413, 'Too much project data to send at once.')
  return { messages, context }
}

/** Keeps only well-formed suggestions for projects that exist in the snapshot. */
export function cleanSuggestions(raw: unknown, projectIds: Set<string>): Suggestion[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(s => {
    const r = s as Record<string, unknown>
    if (typeof r.project_id !== 'string' || !projectIds.has(r.project_id)) return []
    if (typeof r.title !== 'string' || !r.title.trim()) return []
    const pr = Number(r.priority)
    const due = typeof r.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.due_date) ? r.due_date : null
    return [{ project_id: r.project_id, title: r.title.trim().slice(0, 200), is_milestone: r.is_milestone === true,
      priority: [0, 1, 2, 3].includes(pr) ? pr : 2, due_date: due, why: typeof r.why === 'string' ? r.why.trim() : '' }]
  }).slice(0, 5)
}

function projectIdsIn(context: string) {
  try {
    const data = JSON.parse(context) as { projects?: { id?: unknown }[] }
    return new Set((data.projects ?? []).map(p => p.id).filter((x): x is string => typeof x === 'string'))
  } catch { return new Set<string>() }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const statusOf = (e: unknown) => e instanceof ApiError ? e.status : (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError' ? 504 : 0

/** All the AI models were busy or out of quota. */
export class AllModelsBusy extends Error {
  status: number
  constructor(status: number) { super('all models busy'); this.status = status }
}

/**
 * Runs a call on the main model, once more after a short wait if it was busy,
 * then on each fallback model. Errors that a retry can't fix (bad key, bad
 * request) are thrown straight away.
 */
export async function withFallback<T>(call: (model: string) => Promise<T>, opts = { models: [MODEL, MODEL, ...FALLBACK_MODELS], waitMs: 1500, budgetMs: TOTAL_BUDGET_MS }): Promise<T> {
  const start = Date.now()
  let last = 0
  for (let i = 0; i < opts.models.length; i++) {
    if (i > 0 && Date.now() - start > opts.budgetMs - ATTEMPT_TIMEOUT_MS / 2) break
    // Only wait before re-trying the same model; switching models needs no wait.
    if (i > 0 && opts.models[i] === opts.models[i - 1]) await sleep(opts.waitMs)
    try { return await call(opts.models[i]) } catch (e) {
      const st = statusOf(e)
      if (!RETRYABLE.has(st) && !(st === 404 && i > 0)) throw e
      console.warn(`Gemini ${opts.models[i]} failed with ${st}; trying the next option`)
      last = st === 404 ? last : st
    }
  }
  throw new AllModelsBusy(last || 503)
}

export async function ask(ai: GoogleGenAI, messages: ChatMessage[], context: string): Promise<AssistantReply> {
  const today = new Date().toISOString().slice(0, 10)
  // The project data goes in front of the conversation as the first user turn.
  const turns: ChatMessage[] = [
    { role: 'user', content: `Today is ${today}. Here is my current project data:\n${context || '{}'}` },
    { role: 'assistant', content: 'Got it. I have your project data.' },
    ...messages,
  ]
  const request = {
    contents: turns.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    config: { systemInstruction: SYSTEM, responseMimeType: 'application/json', responseJsonSchema: OUTPUT_SCHEMA, maxOutputTokens: 8192 },
  }
  const res = await withFallback(model => ai.models.generateContent({ model, ...request, config: { ...request.config, abortSignal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS) } }))
  const text = res.text ?? ''
  let parsed: { reply?: unknown; suggestions?: unknown }
  try { parsed = JSON.parse(text) } catch {
    return { reply: text ? 'My answer came back garbled. Try asking again.' : "Sorry, I couldn't answer that one. Try asking another way.", suggestions: [] }
  }
  return { reply: typeof parsed.reply === 'string' ? parsed.reply : '', suggestions: cleanSuggestions(parsed.suggestions, projectIdsIn(context)) }
}

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(request: Request): Promise<Response> {
  try {
    let body: unknown
    try { body = await request.json() } catch { throw new HttpError(400, 'The request was not valid JSON.') }
    const { messages, context } = parseRequest(body, { apiKey: process.env.GEMINI_API_KEY })
    if (rateLimited()) throw new HttpError(429, 'Too many messages for now. Wait a few minutes (or until tomorrow) and try again.')
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    return json(200, await ask(ai, messages, context))
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message })
    if (e instanceof AllModelsBusy) return json(503, { error: e.status === 429
      ? "The free AI limit is used up for now. Wait a minute and try again. If it keeps happening, today's limit is used up and it resets tomorrow."
      : "Google's free AI is busy right now. Wait a minute and try again." })
    if (e instanceof ApiError) {
      console.error('Gemini error', e.status, e.message)
      if (e.status === 429) return json(429, { error: 'The free AI limit is used up for now. Wait a minute (or until tomorrow if the daily limit is hit) and try again.' })
      if (e.status === 400 && /api key/i.test(e.message)) return json(502, { error: 'Google rejected the key. Check GEMINI_API_KEY in Vercel.' })
      if (e.status === 401 || e.status === 403) return json(502, { error: 'Google rejected the key. Check GEMINI_API_KEY in Vercel.' })
      if (e.status === 404) return json(502, { error: `The AI model "${MODEL}" was not found. Set GEMINI_MODEL in Vercel to a current model name.` })
      return json(502, { error: `The AI service had a problem (code ${e.status}). Try again in a minute.` })
    }
    console.error(e)
    return json(500, { error: 'Something went wrong on the server.' })
  }
}
