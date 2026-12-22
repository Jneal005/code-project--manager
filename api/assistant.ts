// Vercel server function: POST /api/assistant
//
// This file runs on Vercel's servers, never in the browser. It is the only
// place that holds the AI key (GEMINI_API_KEY, from Google AI Studio's free
// tier), so the key never reaches visitors or the public GitHub repo.
//
// Protection, because the site has no login:
//   1. ASSISTANT_PASSCODE: every request must carry the passcode J set in Vercel.
//   2. A small per-server request limit, and size limits on what can be sent.
//   3. The free tier has no billing, so the worst case is hitting Google's
//      daily request limit, not a bill.
import { ApiError, GoogleGenAI } from '@google/genai'
import { timingSafeEqual } from 'node:crypto'

// Set GEMINI_MODEL in Vercel to switch models without a code change.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash'
const MAX_MESSAGES = 30
const MAX_MESSAGE_CHARS = 4000
const MAX_CONTEXT_CHARS = 120000
const LIMIT_PER_WINDOW = 40
const WINDOW_MS = 10 * 60 * 1000

export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface Suggestion { project_id: string; title: string; is_milestone: boolean; priority: number; due_date: string | null; why: string }
export interface AssistantReply { reply: string; suggestions: Suggestion[] }

const SYSTEM = `You are the assistant inside J's "Code Project Management" app, a hub for J's software projects.
You talk with J about their projects: where each one stands, what to build next, how best to approach it, and what is blocking it.

You receive a JSON snapshot of J's real data (projects, stages, roadmap steps, recent updates, open problems, "where I left off" notes) and, when set, the project J is looking at.
Base every claim on that data. If something is not in the data, say you don't know rather than guessing. Never invent progress numbers.

When a concrete next step would help, put it in "suggestions" so J can add it to that project's roadmap with one tap. Rules for suggestions:
- Only suggest steps for projects in the data, using their exact "id" as project_id.
- Each title is a short action J can do (under 80 characters), not a duplicate of an existing roadmap step.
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

/** Compare without leaking how many characters matched. */
function samePasscode(given: string, expected: string) {
  const a = Buffer.from(given), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

const hits: number[] = []
function rateLimited(now = Date.now()) {
  while (hits.length && now - hits[0] > WINDOW_MS) hits.shift()
  if (hits.length >= LIMIT_PER_WINDOW) return true
  hits.push(now)
  return false
}

/** Checks the request and returns clean values, or throws HttpError. */
export function parseRequest(body: unknown, env: { passcode?: string; apiKey?: string }) {
  if (!env.apiKey) throw new HttpError(503, 'The assistant is not set up yet: add GEMINI_API_KEY in Vercel, then redeploy.')
  if (!env.passcode) throw new HttpError(503, 'The assistant is not set up yet: add ASSISTANT_PASSCODE in Vercel, then redeploy.')
  const b = (body ?? {}) as Record<string, unknown>
  if (typeof b.passcode !== 'string' || !samePasscode(b.passcode, env.passcode)) throw new HttpError(401, 'Wrong passcode.')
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

export async function ask(ai: GoogleGenAI, messages: ChatMessage[], context: string): Promise<AssistantReply> {
  const today = new Date().toISOString().slice(0, 10)
  // The project data goes in front of the conversation as the first user turn.
  const turns: ChatMessage[] = [
    { role: 'user', content: `Today is ${today}. Here is my current project data:\n${context || '{}'}` },
    { role: 'assistant', content: 'Got it. I have your project data.' },
    ...messages,
  ]
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: turns.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    config: { systemInstruction: SYSTEM, responseMimeType: 'application/json', responseJsonSchema: OUTPUT_SCHEMA, maxOutputTokens: 8192 },
  })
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
    const { messages, context } = parseRequest(body, { passcode: process.env.ASSISTANT_PASSCODE, apiKey: process.env.GEMINI_API_KEY })
    if (rateLimited()) throw new HttpError(429, 'Too many messages in a short time. Wait a few minutes and try again.')
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    return json(200, await ask(ai, messages, context))
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message })
    if (e instanceof ApiError) {
      console.error('Gemini error', e.status, e.message)
      if (e.status === 429) return json(429, { error: 'The free AI limit is used up for now. Wait a minute (or until tomorrow if the daily limit is hit) and try again.' })
      if (e.status === 400 && /api key/i.test(e.message)) return json(502, { error: 'Google rejected the key. Check GEMINI_API_KEY in Vercel.' })
      if (e.status === 401 || e.status === 403) return json(502, { error: 'Google rejected the key. Check GEMINI_API_KEY in Vercel.' })
      if (e.status === 404) return json(502, { error: `The AI model "${MODEL}" was not found. Set GEMINI_MODEL in Vercel to a current model name.` })
      return json(502, { error: `The AI service had a problem (${e.status}). Try again.` })
    }
    console.error(e)
    return json(500, { error: 'Something went wrong on the server.' })
  }
}
