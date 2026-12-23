import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { MAX_TAGS, addTags } from '../lib/tags'

/** Tags as removable chips. Enter, a comma, or leaving the box adds what was typed. */
export function TagInput({ id, value, known, suggested, onChange }: { id: string; value: string[]; known: string[]; suggested: string[]; onChange: (t: string[]) => void }) {
  const [text, setText] = useState('')
  const add = (t: string) => { onChange(addTags(value, t, known)); setText('') }
  const has = (t: string) => value.some(v => v.toLowerCase() === t.toLowerCase())
  const full = value.length >= MAX_TAGS
  const ideas = full ? [] : suggested.filter(t => !has(t))
  return (
    <div className="tagbox">
      {value.length > 0 && <div className="row">
        {value.map(t => <button key={t} type="button" className="tag-edit" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter(x => x !== t))}>{t} <X size={14} aria-hidden="true" /></button>)}
      </div>}
      <input id={id} list={id + '-known'} disabled={full} placeholder={full ? `Up to ${MAX_TAGS} tags` : 'Game, Bot, AI…'} autoComplete="off" value={text}
        onChange={e => e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && text.trim()) { e.preventDefault(); add(text) } }}
        onBlur={() => text.trim() && add(text)} />
      <datalist id={id + '-known'}>{known.filter(t => !has(t)).map(t => <option key={t} value={t} />)}</datalist>
      {ideas.length > 0 && <div className="row"><span className="small muted">AI suggests</span>
        {ideas.map(t => <button key={t} type="button" className="tag-edit" aria-label={`Add tag ${t}`} onClick={() => add(t)}><Plus size={14} aria-hidden="true" /> {t}</button>)}</div>}
    </div>
  )
}
