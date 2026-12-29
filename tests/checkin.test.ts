import type { GoogleGenAI } from '@google/genai'
import { ask, calendar, cleanStepChanges, parseRequest } from '../api/assistant'
import { changeLabel, changePatch, checkinAnswers, checkinProject, checkinQuestion } from '../src/lib/checkin'
import type { Project, RoadmapItem } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const p = { id: 'p1', name: 'Burrow' } as Project
const step = (o: Partial<RoadmapItem>): RoadmapItem => ({ id: 's1', project_id: 'p1', title: 'Add login', status: 'todo', is_milestone: false, priority: 2, position: 0, due_date: null, ...o })

eq([checkinProject('checkin/p1/99'), checkinProject('checkin/'), checkinProject(null)], ['p1', null, null], 'project read from the address')
eq(checkinQuestion(p, [step({}), step({ id: 'x', project_id: 'p2', priority: 3, title: 'Other' })]), 'How much have you gotten done for Burrow?\nNext up: Add login\nAre you adding anything else?', 'asks about this project only')
eq(checkinQuestion(p, [step({ status: 'doing' })]).includes('In progress: Add login'), true, 'a started step reads as in progress')
eq(checkinQuestion(p, [step({ status: 'done' })]).includes('no next step yet'), true, 'nothing open')
eq(checkinAnswers(p, []).length, 2, 'no "I finished" without a step')

const change = { step_id: 's1', status: 'done' as const, due_date: '', is_milestone: null, why: '' }
eq(changePatch(step({ due_date: '2026-12-30' }), change), { patch: { status: 'done', due_date: null }, before: { status: 'todo', due_date: '2026-12-30' } }, 'a change keeps the old values for undo')
eq(changeLabel(change), 'Mark as done · Remove the deadline', 'change in words')

const raw = (o: object) => ({ step_id: 's1', status: null, due_date: null, is_milestone: null, why: '', asked: true, ...o })
eq(cleanStepChanges([raw({ status: 'done' }), raw({ status: 'todo' }), raw({ step_id: 'ghost', status: 'done' })], new Set(['s1'])).map(c => c.status), ['done'], 'one change per known step')
eq(cleanStepChanges([raw({})], new Set(['s1'])), [], 'a change that changes nothing is dropped')
eq(cleanStepChanges([raw({ due_date: '2026-02-30' })], new Set(['s1'])), [], 'an impossible date is dropped')
eq(cleanStepChanges([raw({ due_date: '', asked: 'yes' })], new Set(['s1'])).map(c => [c.due_date, c.asked]), [['', false]], 'removing a deadline; asked must be a real true')

eq(calendar('{"today":"2026-12-29"}', new Date('2026-12-30T01:00:00Z')).startsWith('Today is Tuesday 2026-12-29. Coming days: Wednesday 2026-12-30,'), true, "uses J's date, with weekdays")
eq(calendar('', new Date('2026-12-30T01:00:00Z')).startsWith('Today is Wednesday 2026-12-30.'), true, "falls back to the server's date")

// A check-in chat starts with the app's question. It must reach the AI, with the roles still alternating.
const chat = [{ role: 'assistant', content: 'How much have you gotten done for Burrow?' }, { role: 'user', content: 'Finished login' }]
const parsed = parseRequest({ messages: chat, context: '', checkin: true }, { apiKey: 'k' })
eq([parsed.messages.length, parsed.checkin], [2, true], 'opening question kept')
let sent: { contents?: { role: string; parts: { text: string }[] }[]; config?: { systemInstruction: string } } = {}
const fake = { models: { generateContent: async (x: typeof sent) => { sent = x; return { text: JSON.stringify({ reply: 'Nice.', suggestions: [], new_projects: [], step_changes: [raw({ status: 'done' })] }) } } } } as unknown as GoogleGenAI
const ctx = JSON.stringify({ projects: [{ id: 'p1', name: 'Burrow', roadmap_open: [{ id: 's1', title: 'Add login' }] }] })
const r = await ask(fake, parsed.messages, ctx, true)
eq(sent.contents!.map(c => c.role), ['user', 'model', 'user'], 'roles alternate')
eq(sent.contents![1].parts[0].text.includes('How much have you gotten done'), true, 'the AI sees what it asked')
eq([sent.config!.systemInstruction.includes('project check-in'), sent.config!.systemInstruction.includes('%MODE%')], [true, false], 'check-in rules used')
eq(r.step_changes.length, 1, 'step change returned')
await ask(fake, [{ role: 'user', content: 'hi' }], ctx)
eq(sent.config!.systemInstruction.includes('Nothing is saved until J taps'), true, 'other chats still wait for a tap')
