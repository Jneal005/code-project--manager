import { useEffect, useState } from 'react'
import type { Db } from '../lib/types'
import { pickQuestion, questionsFor, recentQuestions, rememberQuestion, type Question } from '../lib/question'

/** Home: one question about J's projects, drifting under the greeting. Tapping it opens the chat to answer. */
export function FloatingQuestion({ db, onAnswer }: { db: Db; onAnswer: (q: Question) => void }) {
  const [picked, setPicked] = useState(() => pickQuestion(db, null, recentQuestions()))
  // Data can change while it is on screen (a GitHub sync): keep the wording current, or move on if it no longer applies.
  const project = db.projects.find(p => p.id === picked?.projectId)
  const q = (project && questionsFor(db, project).find(x => x.id === picked!.id)) ?? pickQuestion(db, project?.id ?? null, recentQuestions())
  const id = q?.id
  useEffect(() => { if (id) rememberQuestion(id) }, [id])
  if (!q) return null
  const show = (projectId: string) => setPicked(pickQuestion(db, projectId, [...recentQuestions(), q.id]))
  return (
    <div className="ask">
      <button key={q.id} type="button" className="ask-q" onClick={() => onAnswer(q)}><span aria-hidden="true">✦ </span>{q.text}</button>
      <div className="ask-row">
        <select aria-label="Ask me about" value={q.projectId} onChange={e => show(e.target.value)}>
          {db.projects.filter(p => !p.archived).sort((a, b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="button" className="ghost" onClick={() => show(q.projectId)}>Another question</button>
      </div>
    </div>
  )
}
