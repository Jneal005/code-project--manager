import type { GoogleGenAI } from '@google/genai'
import { ask, cleanNotes } from '../api/assistant'
import { joinTurns, noteBody } from '../src/lib/checkin'
import { askable, pickQuestion, questionsFor } from '../src/lib/question'
import { emptyDb, type Project, type RoadmapItem } from '../src/lib/types'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const now = new Date(2026, 11, 30, 12)
const proj = (id: string, o: Partial<Project> = {}) => ({ id, name: id.toUpperCase(), stage: 'building', where_left_off: '', archived: false, updated_at: now.toISOString(), lane: 'now', ...o }) as Project
const step = (id: string, project_id: string, o: Partial<RoadmapItem> = {}): RoadmapItem => ({ id, project_id, title: id, status: 'todo', is_milestone: false, priority: 2, position: 0, due_date: null, ...o })
const db = { ...emptyDb(), projects: [proj('side', { focus_role: 'side' }), proj('main', { focus_role: 'main' }), proj('idle', { lane: 'parked' }), proj('gone', { archived: true })] }

eq(askable(db).map(p => p.id), ['main', 'side'], 'asks about the Now lane, main first')
eq(askable({ ...db, projects: [proj('a', { lane: null }), proj('b', { lane: 'parked' })] }).map(p => p.id), ['a'], 'no Now lane: active projects, never parked')
eq(pickQuestion(emptyDb(), null, [], now), null, 'no projects, no question')

const kinds = (d: typeof db, id: string) => questionsFor(d, d.projects.find(p => p.id === id)!, now).map(q => q.id.split(':')[1])
eq(kinds(db, 'main'), ['plan', 'where', 'done'], 'an empty project still gets questions')
const busy = { ...db, roadmap_items: [step('login', 'side', { due_date: '2026-12-20' }), step('api', 'main', { status: 'doing' })] }
eq(kinds(busy, 'side')[0], 'late', 'overdue first')
eq(kinds({ ...busy, roadmap_items: [step('login', 'side', { due_date: '2027-01-01' })] }, 'side')[0], 'soon', 'due soon')
eq(kinds({ ...busy, roadmap_items: [step('login', 'side', { due_date: '2027-01-20' })] }, 'side').includes('soon'), false, 'a far deadline is not soon')
eq(kinds({ ...db, projects: [proj('main', { updated_at: new Date(2026, 11, 1).toISOString() })] }, 'main')[0], 'quiet', 'stalled project')

const first = pickQuestion(busy, null, [], now)!
eq(first.projectId, 'side', 'a missed deadline beats project order')
eq(pickQuestion(busy, null, [first.id], now)!.id, 'main:doing:api', 'then the main project')
eq(pickQuestion(busy, 'idle', [], now)!.projectId, 'idle', 'J can pick any project')
const all = questionsFor(db, db.projects[1], now).map(q => q.id)
eq(pickQuestion(db, 'main', [all[1], all[2], all[0]], now)!.id, all[1], 'all shown: the one shown longest ago')

const note = { project_id: 'main', title: 'Built the API', details: 'Two routes', left_off: 'Auth' }
eq(noteBody(note, 'Old spot'), 'Two routes\n\nLeft off before this: Old spot', 'the replaced note is kept')
eq(noteBody({ ...note, left_off: '' }, 'Old spot'), 'Two routes', 'nothing replaced, nothing repeated')
eq(cleanNotes([{ ...note, project_id: 'ghost' }, { ...note, title: ' ' }, null, note, note], new Set(['main'])), [note], 'one real note for a known project')
eq(joinTurns([{ role: 'assistant', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }]).map(m => m.content), ['a\n\nb', 'c'], 'two questions in a row are joined')

const fake = { models: { generateContent: async () => ({ text: JSON.stringify({ reply: 'ok', suggestions: [], step_changes: [], new_projects: [], progress_notes: [note] }) }) } } as unknown as GoogleGenAI
const ctx = JSON.stringify({ projects: [{ id: 'main', name: 'Main' }] })
eq((await ask(fake, [{ role: 'user', content: 'x' }], ctx, true)).progress_notes.length, 1, 'check-in returns the note')
eq((await ask(fake, [{ role: 'user', content: 'x' }], ctx)).progress_notes.length, 0, 'other chats never write notes')
