import { useEffect, useRef, useState, type FormEvent } from 'react'
import { greeting } from '../lib/greeting'
import { FloatingQuestion } from './FloatingQuestion'
import { pickQuestion, recentQuestions, rememberQuestion, type Question } from '../lib/question'
import './start.css'
import type { Actions } from '../App'
import type { Db, RoadmapItem } from '../lib/types'
import { changeLabel, changePatch, checkinAnswers, checkinProject, checkinQuestion, joinTurns } from '../lib/checkin'
import { priorityLabel } from '../lib/roadmap'
import { fmtDate, stageLabel, toDate } from '../lib/util'
import { AssistantError, askAssistant, buildContext, type ChatMessage, type NewProject, type ProgressNote, type StepChange, type Suggestion } from '../lib/assistant'

/** added holds the new step's id once saved, changed holds the step's old values: both are what Undo needs.
 *  noted does the same for notes. quick marks a question the app asked, with its one-tap answers. */
interface Turn extends ChatMessage { suggestions?: Suggestion[]; added?: (string | null)[]; changes?: StepChange[]; changed?: (Partial<RoadmapItem> | null)[]; newProjects?: NewProject[]; projAdded?: boolean[]
  notes?: ProgressNote[]; noted?: ({ id: string; before: string } | null)[]; quick?: string[] }

const HOME_STARTERS = ['What should I work on today?', 'What is the best next step for my main project?', 'Which project has the most momentum?']
const STARTERS = ['What should I work on today?', 'What is the best next step for this project?', 'Which project has the most momentum?']

/** The chat: the whole page on Home, a floating "Ask AI" button and panel elsewhere. The AI can propose roadmap steps and changes; J saves them with one tap.
 *  In a check-in (the floating question on Home, or a notification) the app asks first, and what J states is saved right away, with an Undo. */
export function Assistant({ db, loaded, home, projectId, checkin, act }: { db: Db; loaded: boolean; home: boolean; projectId: string | null; checkin: string | null; act: Actions }) {
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState<string>(projectId ?? '')
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [err, setErr] = useState('')
  const [checking, setChecking] = useState(false) // this chat is a check-in
  const [saving, setSaving] = useState(false)
  const chat = useRef(0) // goes up with each new chat, so a late answer can't land in the wrong one
  const asked = useRef<string | null>(null)
  const latest = useRef(db) // for work that continues after waiting for the AI
  useEffect(() => { latest.current = db }, [db])
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  // Follow the page J is on: opening a project points the chat at it.
  useEffect(() => { setFocus(projectId ?? '') }, [projectId])
  // Opened from a check-in notification: start a new chat with its question.
  useEffect(() => {
    if (!checkin) { asked.current = null; return }
    if (!loaded || asked.current === checkin) return
    asked.current = checkin
    const p = latest.current.projects.find(x => x.id === checkinProject(checkin))
    if (!p) return
    chat.current++
    setBusy(false); setErr(''); setDraft(''); setChecking(true); setFocus(p.id)
    setTurns([{ role: 'assistant', content: checkinQuestion(p, latest.current.roadmap_items), quick: checkinAnswers(p, latest.current.roadmap_items) }])
  }, [checkin, loaded])
  // After a while, say the wait is normal so the panel never looks frozen.
  useEffect(() => {
    if (!busy) return
    const t = setTimeout(() => setSlow(true), 10000)
    return () => { clearTimeout(t); setSlow(false) }
  }, [busy])
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ block: 'end' }) }, [turns, busy, open, home])
  // On Home, touch screens wait for a tap so the keyboard doesn't cover the page.
  useEffect(() => { if (home ? matchMedia('(pointer: fine)').matches : open) input.current?.focus({ preventScroll: true }) }, [open, home])
  useEffect(() => {
    if (!open || home) return
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [open, home])

  const projects = db.projects.filter(p => !p.archived || p.id === focus)
  const nameOf = (id: string) => db.projects.find(p => p.id === id)?.name ?? 'Unknown project'

  /** J tapped the floating question: the chat opens with it. */
  function answer(q: Question) {
    chat.current++
    setBusy(false); setErr(''); setChecking(true); setFocus(q.projectId)
    setTurns([{ role: 'assistant', content: q.text, quick: q.quick }])
    input.current?.focus({ preventScroll: true })
  }
  /** Changing the project in a check-in asks about the new one. An unanswered question is swapped, answers stay. */
  function switchTo(id: string) {
    setFocus(id)
    if (!checking || !id) return
    const q = pickQuestion(db, id, recentQuestions())
    if (!q) return
    rememberQuestion(q.id)
    setErr('')
    setTurns(ts => [...(ts[ts.length - 1]?.quick ? ts.slice(0, -1) : ts), { role: 'assistant', content: q.text, quick: q.quick }])
  }

  const titleOf = (id: string) => db.roadmap_items.find(r => r.id === id)?.title ?? 'Deleted step'

  async function send(text: string) {
    const t = text.trim(); if (!t || busy || !loaded) return
    const mine = chat.current
    const next: Turn[] = [...turns, { role: 'user', content: t }]
    setTurns(next); setDraft(''); setErr(''); setBusy(true)
    try {
      // Suggestions are folded into the text the AI sees, so it remembers what it proposed.
      const history = joinTurns(next.map<ChatMessage>(m => ({ role: m.role, content: m.content + (m.suggestions?.length
        ? '\n\n[Suggested steps: ' + m.suggestions.map((s, i) => `"${s.title}" for ${nameOf(s.project_id)}${m.added?.[i] ? ' (saved)' : ' (not saved)'}`).join('; ') + ']' : '')
        + (m.changes?.length ? '\n\n[Step changes: ' + m.changes.map((c, i) => `"${titleOf(c.step_id)}" ${changeLabel(c)}${m.changed?.[i] ? ' (saved)' : ' (not saved)'}`).join('; ') + ']' : '')
        + (m.newProjects?.length ? '\n\n[Proposed new projects: ' + m.newProjects.map((p, i) => `"${p.name}"${m.projAdded?.[i] ? ' (J added it)' : ' (not added yet)'}`).join('; ') + ']' : '')
        + (m.notes?.length ? '\n\n[Progress notes: ' + m.notes.map((n, i) => `"${n.title}"${m.noted?.[i] ? ' (saved)' : ' (not saved)'}`).join('; ') + ']' : '') })))
      const r = await askAssistant(history, buildContext(db, focus || null), checking)
      if (chat.current !== mine) return
      const added: (string | null)[] = [], changed: (Partial<RoadmapItem> | null)[] = [], noted: Turn['noted'] = []
      const has = (s: Suggestion) => latest.current.roadmap_items.some(x => x.project_id === s.project_id && x.status !== 'done' && x.title.trim().toLowerCase() === s.title.toLowerCase())
      const now = (x: { asked?: boolean }) => checking && x.asked === true
      for (const [i, s] of r.suggestions.entries()) added.push(now(s) && !has(s) ? await saveStep(s, i) : null)
      for (const c of r.stepChanges) changed.push(now(c) ? await saveChange(c) : null)
      for (const n of r.notes) noted.push(checking ? await saveNote(n) : null)
      if (chat.current !== mine) return
      if (r.suggestions.some((s, i) => now(s) && !has(s) && !added[i]) || r.stepChanges.some((c, i) => now(c) && !changed[i]) || noted.includes(null)) setErr("Part of that wasn't saved. Use the button on it to try again.")
      setTurns([...next, { role: 'assistant', content: r.reply, suggestions: r.suggestions, added, changes: r.stepChanges, changed,
        newProjects: r.newProjects, projAdded: r.newProjects.map(() => false), notes: r.notes, noted }])
    } catch (e) {
      if (chat.current !== mine) return
      const ae = e as AssistantError
      setErr(ae.message || 'Something went wrong.')
      setTurns(turns); setDraft(t)
    } finally { if (chat.current === mine) setBusy(false) }
  }

  const mark = (ti: number, patch: (t: Turn) => Partial<Turn>) => setTurns(ts => ts.map((t, i) => i === ti ? { ...t, ...patch(t) } : t))
  const put = <T,>(list: T[] | undefined, at: number, value: T) => list!.map((x, i) => i === at ? value : x)
  /** Runs one card's save or undo at a time, so a double tap can't add a step twice. */
  async function once(fn: () => Promise<void>) {
    if (saving) return
    setSaving(true)
    try { await fn() } finally { setSaving(false) }
  }

  /** Adds a proposed step to the roadmap. Returns its id, for undo, or null. */
  async function saveStep(s: Suggestion, offset = 0) {
    const now = latest.current
    if (!now.projects.some(p => p.id === s.project_id)) { setErr('That project no longer exists.'); return null }
    const id = crypto.randomUUID()
    const position = Math.max(-1, ...now.roadmap_items.filter(r => r.project_id === s.project_id).map(r => r.position)) + 1 + offset
    return await act.addRoadmap({ id, project_id: s.project_id, title: s.title.slice(0, 140), is_milestone: s.is_milestone, priority: s.priority, due_date: s.due_date, position }) ? id : null
  }
  /** Changes a step that is already there. Returns what it was before, for undo, or null. */
  async function saveChange(c: StepChange) {
    const step = latest.current.roadmap_items.find(r => r.id === c.step_id)
    if (!step) { setErr('That step no longer exists.'); return null }
    const { patch, before } = changePatch(step, c)
    return await act.updateRoadmap(step, patch) ? before : null
  }
  const add = (ti: number, si: number) => once(async () => {
    const id = await saveStep(turns[ti].suggestions![si])
    if (id) mark(ti, t => ({ added: put(t.added, si, id) }))
  })
  const undoAdd = (ti: number, si: number) => once(async () => {
    if (await act.deleteRoadmap(turns[ti].added![si]!)) mark(ti, t => ({ added: put(t.added, si, null) }))
  })
  const change = (ti: number, ci: number) => once(async () => {
    const before = await saveChange(turns[ti].changes![ci])
    if (before) mark(ti, t => ({ changed: put(t.changed, ci, before) }))
  })
  const undoChange = (ti: number, ci: number) => once(async () => {
    const step = db.roadmap_items.find(r => r.id === turns[ti].changes![ci].step_id)
    if (!step || await act.updateRoadmap(step, turns[ti].changed![ci]!)) mark(ti, t => ({ changed: put(t.changed, ci, null) }))
  })

  /** Adds what J reported to the project's history. Returns what undo needs, or null. */
  async function saveNote(n: ProgressNote) {
    const p = latest.current.projects.find(x => x.id === n.project_id)
    if (!p) { setErr('That project no longer exists.'); return null }
    const id = crypto.randomUUID()
    return await act.saveNote(id, n, p) ? { id, before: p.where_left_off } : null
  }
  const note = (ti: number, ni: number) => once(async () => {
    const saved = await saveNote(turns[ti].notes![ni])
    if (saved) mark(ti, t => ({ noted: put(t.noted, ni, saved) }))
  })
  const undoNote = (ti: number, ni: number) => once(async () => {
    const { id, before } = turns[ti].noted![ni]!
    if (await act.undoNote(id, turns[ti].notes![ni], before)) mark(ti, t => ({ noted: put(t.noted, ni, null) }))
  })

  const findByName = (name: string) => db.projects.find(p => p.name.trim().toLowerCase() === name.trim().toLowerCase())

  async function addProject(ti: number, pi: number) {
    const np = turns[ti].newProjects![pi]
    if (findByName(np.name)) { setTurns(ts => ts.map((t, i) => i === ti ? { ...t, projAdded: t.projAdded!.map((a, j) => j === pi ? true : a) } : t)); return }
    const ok = await act.saveProject({ name: np.name, description: np.description, stage: np.stage, where_left_off: '', lane: null, focus_role: null,
      key_features: '', status_note: '', notes: '', tags: [], summary: '' }, null, db)
    if (ok) setTurns(ts => ts.map((t, i) => i === ti ? { ...t, projAdded: t.projAdded!.map((a, j) => j === pi ? true : a) } : t))
  }

  const project = db.projects.find(p => p.id === focus)

  // Shared by both layouts.
  const messages = <>
    {turns.map((t, ti) => (
      <div key={ti} className={'ai-msg ' + t.role}>
        <div className="ai-bubble">{t.content}</div>
        {t.suggestions?.map((s, si) => (
          <div key={si} className="ai-sug">
            <div className="ai-sug-title">{s.is_milestone && <span className="star" title="Milestone">★ </span>}{s.title}</div>
            <div className="ai-sug-meta muted">
              {nameOf(s.project_id)} · {priorityLabel(s.priority)} priority{s.due_date ? ` · due ${fmtDate(toDate(s.due_date))}` : ''}{s.is_milestone ? ' · milestone' : ''}
            </div>
            {s.why && <div className="ai-sug-why">{s.why}</div>}
            {t.added?.[si]
              ? <span className="ai-added">✓ Added to <a href={'#p/' + s.project_id}>{nameOf(s.project_id)}</a> <button type="button" className="ghost" disabled={saving} onClick={() => undoAdd(ti, si)}>Undo</button></span>
              : <button type="button" className="pri" disabled={saving} onClick={() => add(ti, si)}>Add to roadmap</button>}
          </div>
        ))}
        {t.changes?.map((c, ci) => (
          <div key={'c' + ci} className="ai-sug">
            <div className="ai-sug-title">{titleOf(c.step_id)}</div>
            <div className="ai-sug-meta muted">{changeLabel(c)}</div>
            {t.changed?.[ci]
              ? <span className="ai-added">✓ Saved <button type="button" className="ghost" disabled={saving} onClick={() => undoChange(ti, ci)}>Undo</button></span>
              : <button type="button" className="pri" disabled={saving} onClick={() => change(ti, ci)}>Save change</button>}
          </div>
        ))}
        {t.notes?.map((n, ni) => (
          <div key={'n' + ni} className="ai-sug">
            <div className="ai-sug-title">{n.title}</div>
            <div className="ai-sug-meta muted">Progress note · {nameOf(n.project_id)}</div>
            {n.details && <div className="ai-sug-why">{n.details}</div>}
            {n.left_off && <div className="ai-sug-why">Where I left off: {n.left_off}</div>}
            {t.noted?.[ni]
              ? <span className="ai-added">✓ Saved to <a href={'#p/' + n.project_id}>{nameOf(n.project_id)}</a> <button type="button" className="ghost" disabled={saving} onClick={() => undoNote(ti, ni)}>Undo</button></span>
              : <button type="button" className="pri" disabled={saving} onClick={() => note(ti, ni)}>Save note</button>}
          </div>
        ))}
        {t.newProjects?.map((np, pi) => {
          const made = t.projAdded?.[pi] ? findByName(np.name) : undefined
          return (
            <div key={'np' + pi} className="ai-sug">
              <div className="ai-sug-title">New project: {np.name}</div>
              <div className="ai-sug-meta muted">{stageLabel(np.stage)}{np.description ? ` · ${np.description}` : ' · no description yet'}</div>
              {np.why && <div className="ai-sug-why">{np.why}</div>}
              {t.projAdded?.[pi]
                ? <span className="ai-added">✓ Added to your library{made && <> · <a href={'#p/' + made.id}>Open it</a></>}</span>
                : <button type="button" className="pri" onClick={() => addProject(ti, pi)}>Add project</button>}
            </div>
          )
        })}
      </div>
    ))}
    {checking && !busy && turns[turns.length - 1]?.quick && <div className="ai-quick">
      {turns[turns.length - 1].quick!.map(s => <button key={s} type="button" className="ai-chip" onClick={() => send(s)}>{s}</button>)}
    </div>}
    {busy && <div className="ai-msg assistant"><div className="ai-bubble muted">{slow ? "Still thinking. The free AI can take up to a minute when it's busy…" : "Thinking…"}</div></div>}
  </>
  const about = (
    <select aria-label="Talking about" value={focus} disabled={checking && busy} onChange={e => switchTo(e.target.value)}>
      {!(checking && focus) && <option value="">All projects</option>}
      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
  const newChat = turns.length > 0 && <button type="button" className="ghost" disabled={busy} onClick={() => { chat.current++; setTurns([]); setErr(''); setChecking(false); setFocus(projectId ?? '') }}>New chat</button>
  const box = (
    <textarea ref={input} aria-label="Message the assistant" rows={2} maxLength={4000} placeholder={checking && project ? `Tell me about ${project.name}…` : focus ? `Ask about ${nameOf(focus)}…` : 'Ask about your projects…'}
      value={draft} onChange={e => setDraft(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft) } }} />
  )
  const problem = err && <p className="ai-err" role="alert">{err}</p>
  const submit = <button type="submit" className="pri" disabled={busy || !loaded || !draft.trim()}>Send</button>
  const onSubmit = (e: FormEvent) => { e.preventDefault(); send(draft) }

  if (home) {
    const chatting = turns.length > 0
    return (
      <main className={'start' + (chatting ? '' : ' fresh')}>
        {chatting ? <div className="start-log" aria-live="polite">{messages}<div ref={end} className="start-end" /></div> : <h2>{greeting}</h2>}
        {!chatting && (loaded ? <FloatingQuestion db={db} onAnswer={answer} /> : <div className="ask ask-wait" />)}
        <div className={chatting ? 'start-dock' : undefined}>
          {problem}
          <form className="start-box" onSubmit={onSubmit}>
            {box}
            <div className="start-row">{about}{newChat}{submit}</div>
          </form>
        </div>
        {!chatting && <>
          <div className="start-tips">{HOME_STARTERS.map(s => <button key={s} type="button" className="ai-chip" disabled={!loaded} onClick={() => send(s)}>{s}</button>)}</div>
          <a className="start-today" href="#today">See today's plan</a>
        </>}
      </main>
    )
  }

  if (!open) return <button type="button" className="pri ai-fab" onClick={() => setOpen(true)}>✦ Ask AI</button>

  return (
    <aside className="ai-panel" role="dialog" aria-label="AI assistant">
      <div className="ai-head">
        <b>✦ AI assistant</b>
        {about}
        {newChat}
        <button type="button" className="ghost" aria-label="Close assistant" onClick={() => setOpen(false)}>✕</button>
      </div>

      <>
        <div className="ai-log" aria-live="polite">
          {!turns.length && <div className="ai-empty">
            <p className="muted">Ask about your projects. When I suggest a next step, tap <b>Add to roadmap</b> to save it to that project.</p>
            {STARTERS.map(s => <button key={s} type="button" className="ai-chip" onClick={() => send(s)}>{s}</button>)}
          </div>}
          {messages}
          <div ref={end} />
        </div>
        {problem}
        <form className="ai-input" onSubmit={onSubmit}>
          {box}
          {submit}
        </form>
      </>
    </aside>
  )
}
