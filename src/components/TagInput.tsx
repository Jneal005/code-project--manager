import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { MAX_TAGS, addTags, hasTag } from '../lib/tags'

export interface TagList {
  /** J's reusable tags, in the order to show them. */
  names: string[]
  save: (name: string) => Promise<boolean>
  remove: (name: string) => Promise<boolean>
}

/**
 * Pick from the reusable tags, or type a new one. A new tag goes on this
 * project right away; J is then asked whether to keep it for other projects.
 */
export function TagInput({ id, value, list, suggested, onChange }: { id: string; value: string[]; list: TagList; suggested: string[]; onChange: (t: string[]) => void }) {
  const [text, setText] = useState('')
  const [ask, setAsk] = useState<string[]>([])
  const [editing, setEditing] = useState(false)
  const full = value.length >= MAX_TAGS

  const add = (typed: string) => {
    const next = addTags(value, typed, list.names)
    const fresh = next.filter(t => !hasTag(value, t) && !hasTag(list.names, t))
    setAsk(a => [...a, ...fresh.filter(t => !hasTag(a, t))])
    onChange(next); setText('')
  }
  const drop = (t: string) => { onChange(value.filter(x => x !== t)); setAsk(a => a.filter(x => x !== t)) }
  const answered = (t: string) => setAsk(a => a.filter(x => x !== t))
  const ideas = full ? [] : suggested.filter(t => !hasTag(value, t))
  const pickable = editing ? list.names : list.names.filter(t => !hasTag(value, t))

  return (
    <div className="tagbox">
      {value.length > 0 && <div className="row">
        {value.map(t => <button key={t} type="button" className="tag-edit on" aria-label={`Remove tag ${t}`} onClick={() => drop(t)}>{t} <X size={14} aria-hidden="true" /></button>)}
      </div>}
      {ask.map(t => <div key={t} className="tag-ask" role="status">
        <p>Add “{t}” to your reusable tags?</p>
        <div className="row">
          <button type="button" className="pri" onClick={async () => { if (await list.save(t)) answered(t) }}>Yes, reuse it</button>
          <button type="button" onClick={() => answered(t)}>Only this project</button>
        </div>
      </div>)}
      {ideas.length > 0 && <div className="row"><span className="small muted">AI suggests</span>
        {ideas.map(t => <button key={t} type="button" className="tag-edit" aria-label={`Add suggested tag ${t}`} onClick={() => add(t)}><Plus size={14} aria-hidden="true" /> {t}</button>)}</div>}
      <div className="addrow">
        <input id={id} disabled={full} maxLength={60} placeholder={full ? `Up to ${MAX_TAGS} tags` : 'Type a new tag, or pick below'} autoComplete="off" value={text}
          onChange={e => e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && text.trim()) { e.preventDefault(); add(text) } }}
          onBlur={() => text.trim() && add(text)} />
        <button type="button" disabled={full || !text.trim()} onClick={() => add(text)}>Add</button>
      </div>
      {list.names.length > 0 && <div className="row tag-list" role="group" aria-label="Reusable tags">
        {pickable.map(t => editing
          ? <button key={t} type="button" className="tag-edit" aria-label={`Delete ${t} from reusable tags`} onClick={() => list.remove(t)}>{t} <X size={14} aria-hidden="true" /></button>
          : <button key={t} type="button" className="tag-edit" disabled={full} aria-label={`Add tag ${t}`} onClick={() => add(t)}>{t}</button>)}
        <button type="button" className="ghost tag-manage" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit list'}</button>
      </div>}
      {editing && <p className="note">Deleting a tag here only takes it off this list. Projects that use it keep it.</p>}
    </div>
  )
}
