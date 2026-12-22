import { useEffect, useRef, useState } from 'react'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { priorityLabel } from '../lib/roadmap'
import { fmtDate, toDate } from '../lib/util'
import { AssistantError, askAssistant, buildContext, savePasscode, savedPasscode, type ChatMessage, type Suggestion } from '../lib/assistant'

interface Turn extends ChatMessage { suggestions?: Suggestion[]; added?: boolean[] }

const STARTERS = ['What should I work on today?', 'What is the best next step for this project?', 'Which project has the most momentum?']

/** Floating "Ask AI" button and chat panel. The AI can propose roadmap steps; J adds them with one tap. */
export function Assistant({ db, projectId, act }: { db: Db; projectId: string | null; act: Actions }) {
  const [open, setOpen] = useState(false)
  const [pass, setPass] = useState(savedPasscode)
  const [passDraft, setPassDraft] = useState('')
  const [focus, setFocus] = useState<string>(projectId ?? '')
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  // Follow the page J is on: opening a project points the chat at it.
  useEffect(() => { setFocus(projectId ?? '') }, [projectId])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [turns, busy, open])
  useEffect(() => { if (open && pass) input.current?.focus() }, [open, pass])
  useEffect(() => {
    if (!open) return
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [open])

  const projects = db.projects.filter(p => !p.archived || p.id === focus)
  const nameOf = (id: string) => db.projects.find(p => p.id === id)?.name ?? 'Unknown project'

  async function send(text: string) {
    const t = text.trim(); if (!t || busy) return
    const next: Turn[] = [...turns, { role: 'user', content: t }]
    setTurns(next); setDraft(''); setErr(''); setBusy(true)
    try {
      // Suggestions are folded into the text the AI sees, so it remembers what it proposed.
      const history: ChatMessage[] = next.map(m => ({ role: m.role, content: m.content + (m.suggestions?.length
        ? '\n\n[Suggested steps: ' + m.suggestions.map((s, i) => `"${s.title}" for ${nameOf(s.project_id)}${m.added?.[i] ? ' (J added it)' : ''}`).join('; ') + ']' : '') }))
      const r = await askAssistant(pass, history, buildContext(db, focus || null))
      setTurns([...next, { role: 'assistant', content: r.reply, suggestions: r.suggestions, added: r.suggestions.map(() => false) }])
    } catch (e) {
      const ae = e as AssistantError
      if (ae.status === 401) { savePasscode(''); setPass('') }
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

  if (!open) return <button type="button" className="pri ai-fab" onClick={() => setOpen(true)}>✦ Ask AI</button>

  return (
    <aside className="ai-panel" role="dialog" aria-label="AI assistant">
      <div className="ai-head">
        <b>✦ AI assistant</b>
        <select aria-label="Talking about" value={focus} onChange={e => setFocus(e.target.value)}>
          <option value="">All projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {turns.length > 0 && <button type="button" className="ghost" onClick={() => { setTurns([]); setErr('') }}>New chat</button>}
        <button type="button" className="ghost" aria-label="Close assistant" onClick={() => setOpen(false)}>✕</button>
      </div>

      {!pass ? (
        <form className="ai-pass" onSubmit={e => { e.preventDefault(); const p = passDraft.trim(); if (!p) return; savePasscode(p); setPass(p); setPassDraft(''); setErr('') }}>
          <p>Enter the assistant passcode. It keeps strangers who find this site from using up your free AI allowance. This browser remembers it.</p>
          <label htmlFor="ai-pass">Passcode</label>
          <input id="ai-pass" type="password" autoComplete="current-password" value={passDraft} onChange={e => setPassDraft(e.target.value)} autoFocus />
          {err && <p className="ai-err" role="alert">{err}</p>}
          <button type="submit" className="pri">Unlock</button>
        </form>
      ) : <>
        <div className="ai-log" aria-live="polite">
          {!turns.length && <div className="ai-empty">
            <p className="muted">Ask about your projects. When I suggest a next step, tap <b>Add to roadmap</b> to save it to that project.</p>
            {STARTERS.map(s => <button key={s} type="button" className="ai-chip" onClick={() => send(s)}>{s}</button>)}
          </div>}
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
            </div>
          ))}
          {busy && <div className="ai-msg assistant"><div className="ai-bubble muted">Thinking…</div></div>}
          <div ref={end} />
        </div>
        {err && <p className="ai-err" role="alert">{err}</p>}
        <form className="ai-input" onSubmit={e => { e.preventDefault(); send(draft) }}>
          <textarea ref={input} aria-label="Message the assistant" rows={2} maxLength={4000} placeholder={focus ? `Ask about ${nameOf(focus)}…` : 'Ask about your projects…'}
            value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft) } }} />
          <button type="submit" className="pri" disabled={busy || !draft.trim()}>Send</button>
        </form>
      </>}
    </aside>
  )
}
