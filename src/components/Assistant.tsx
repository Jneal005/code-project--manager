import { useEffect, useRef, useState, type FormEvent } from 'react'
import { greeting } from '../lib/greeting'
import './start.css'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { priorityLabel } from '../lib/roadmap'
import { fmtDate, stageLabel, toDate } from '../lib/util'
import { AssistantError, askAssistant, buildContext, type ChatMessage, type NewProject, type Suggestion } from '../lib/assistant'

interface Turn extends ChatMessage { suggestions?: Suggestion[]; added?: boolean[]; newProjects?: NewProject[]; projAdded?: boolean[] }

const HOME_STARTERS = ['What should I work on today?', 'What is the best next step for my main project?', 'Which project has the most momentum?']
const STARTERS = ['What should I work on today?', 'What is the best next step for this project?', 'Which project has the most momentum?']

/** The chat: the whole page on Home, a floating "Ask AI" button and panel elsewhere. The AI can propose roadmap steps; J adds them with one tap. */
export function Assistant({ db, loaded, home, projectId, act }: { db: Db; loaded: boolean; home: boolean; projectId: string | null; act: Actions }) {
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState<string>(projectId ?? '')
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [err, setErr] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  // Follow the page J is on: opening a project points the chat at it.
  useEffect(() => { setFocus(projectId ?? '') }, [projectId])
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

  async function send(text: string) {
    const t = text.trim(); if (!t || busy || !loaded) return
    const next: Turn[] = [...turns, { role: 'user', content: t }]
    setTurns(next); setDraft(''); setErr(''); setBusy(true)
    try {
      // Suggestions are folded into the text the AI sees, so it remembers what it proposed.
      const history: ChatMessage[] = next.map(m => ({ role: m.role, content: m.content + (m.suggestions?.length
        ? '\n\n[Suggested steps: ' + m.suggestions.map((s, i) => `"${s.title}" for ${nameOf(s.project_id)}${m.added?.[i] ? ' (J added it)' : ''}`).join('; ') + ']' : '')
        + (m.newProjects?.length ? '\n\n[Proposed new projects: ' + m.newProjects.map((p, i) => `"${p.name}"${m.projAdded?.[i] ? ' (J added it)' : ' (not added yet)'}`).join('; ') + ']' : '') }))
      const r = await askAssistant(history, buildContext(db, focus || null))
      setTurns([...next, { role: 'assistant', content: r.reply, suggestions: r.suggestions, added: r.suggestions.map(() => false),
        newProjects: r.newProjects, projAdded: r.newProjects.map(() => false) }])
    } catch (e) {
      const ae = e as AssistantError
      setErr(ae.message || 'Something went wrong.')
      setTurns(turns); setDraft(t)
    } finally { setBusy(false) }
  }

  async function add(ti: number, si: number) {
    const s = turns[ti].suggestions![si]
    if (!db.projects.some(p => p.id === s.project_id)) { setErr('That project no longer exists.'); return }
    const mine = db.roadmap_items.filter(r => r.project_id === s.project_id)
    const position = mine.length ? Math.max(...mine.map(r => r.position)) + 1 : 0
    const ok = await act.addRoadmap({ project_id: s.project_id, title: s.title.slice(0, 140), is_milestone: s.is_milestone, priority: s.priority, due_date: s.due_date, position })
    if (ok) setTurns(ts => ts.map((t, i) => i === ti ? { ...t, added: t.added!.map((a, j) => j === si ? true : a) } : t))
  }

  const findByName = (name: string) => db.projects.find(p => p.name.trim().toLowerCase() === name.trim().toLowerCase())

  async function addProject(ti: number, pi: number) {
    const np = turns[ti].newProjects![pi]
    if (findByName(np.name)) { setTurns(ts => ts.map((t, i) => i === ti ? { ...t, projAdded: t.projAdded!.map((a, j) => j === pi ? true : a) } : t)); return }
    const ok = await act.saveProject({ name: np.name, description: np.description, stage: np.stage, where_left_off: '', lane: null, focus_role: null,
      key_features: '', status_note: '', notes: '', tags: [], summary: '' }, null, db)
    if (ok) setTurns(ts => ts.map((t, i) => i === ti ? { ...t, projAdded: t.projAdded!.map((a, j) => j === pi ? true : a) } : t))
  }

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
              ? <span className="ai-added">✓ Added to {nameOf(s.project_id)}</span>
              : <button type="button" className="pri" onClick={() => add(ti, si)}>Add to roadmap</button>}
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
    {busy && <div className="ai-msg assistant"><div className="ai-bubble muted">{slow ? "Still thinking. The free AI can take up to a minute when it's busy…" : "Thinking…"}</div></div>}
  </>
  const about = (
    <select aria-label="Talking about" value={focus} onChange={e => setFocus(e.target.value)}>
      <option value="">All projects</option>
      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
  const newChat = turns.length > 0 && <button type="button" className="ghost" disabled={busy} onClick={() => { setTurns([]); setErr('') }}>New chat</button>
  const box = (
    <textarea ref={input} aria-label="Message the assistant" rows={2} maxLength={4000} placeholder={focus ? `Ask about ${nameOf(focus)}…` : 'Ask about your projects…'}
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
