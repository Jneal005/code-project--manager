import { useEffect, useState } from 'react'
import { LANES, ROLES, STAGES, type Lane, type Project, type Role, type Stage } from '../lib/types'
import { Modal } from './Modal'
import { Summarize } from './Summarize'
import { TagInput, type TagList } from './TagInput'

export type FormState = { project?: Project; ideaId?: string; ideaText?: string } | null
export type ProjectFields = {
  name: string; description: string; stage: Stage; where_left_off: string
  // Only saved once migration 0003 has run (see `lanes` prop).
  lane: Lane | null; focus_role: Role | null; key_features: string; status_note: string; notes: string
  // Only saved once migration 0009 has run (see `tags` prop).
  tags: string[]; summary: string
}
const blank: ProjectFields = { name: '', description: '', stage: 'idea', where_left_off: '', lane: null, focus_role: null, key_features: '', status_note: '', notes: '', tags: [], summary: '' }

export function ProjectForm({ state, lanes, tags, onClose, onSave }: { state: FormState; lanes: boolean; /** Reusable tags, or null before migration 0009. */ tags: TagList | null; onClose: () => void; onSave: (f: ProjectFields) => Promise<boolean> }) {
  const [f, setF] = useState<ProjectFields>(blank)
  const [busy, setBusy] = useState(false)
  const [ideas, setIdeas] = useState<string[]>([])
  const [opened, setOpened] = useState(0)
  useEffect(() => {
    if (!state) return
    setIdeas([]); setOpened(n => n + 1)
    const p = state.project
    setF(p ? { name: p.name, description: p.description, stage: p.stage, where_left_off: p.where_left_off, lane: p.lane ?? null, focus_role: p.focus_role ?? null,
        key_features: p.key_features ?? '', status_note: p.status_note ?? '', notes: p.notes ?? '', tags: p.tags ?? [], summary: p.summary ?? '' }
      : { ...blank, name: (state.ideaText ?? '').slice(0, 80), stage: state.ideaId ? 'planning' : 'idea' })
  }, [state])
  const title = state?.project ? 'Edit project' : state?.ideaId ? 'Promote idea to project' : 'New project'
  return (
    <Modal open={!!state} onClose={onClose} title={title}>
      <form className="stackf" onSubmit={async e => {
        e.preventDefault()
        if (!f.name.trim()) return
        setBusy(true)
        const ok = await onSave({ ...f, name: f.name.trim(), description: f.description.trim(), where_left_off: f.where_left_off.trim(),
          key_features: f.key_features.trim(), status_note: f.status_note.trim(), notes: f.notes.trim(), summary: f.summary.trim() })
        setBusy(false)
        if (ok) onClose()
      }}>
        <div><label htmlFor="f-name">Name</label><input id="f-name" required maxLength={80} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label htmlFor="f-desc">Description</label>
          <textarea id="f-desc" maxLength={2000} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
          {tags && state && <Summarize key={opened} name={f.name} text={f.description} knownTags={tags.names} onTags={setIdeas} onUse={summary => setF(x => ({ ...x, summary }))} />}
        </div>
        {tags && <>
          {f.summary && <div><label htmlFor="f-sum">Short version for the card</label>
            <div className="addrow"><input id="f-sum" maxLength={160} value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} />
              <button type="button" onClick={() => setF({ ...f, summary: '' })}>Remove</button></div>
            <p className="note">Your full description stays on the project page.</p></div>}
          <div><label htmlFor="f-tags">Tags</label><TagInput key={opened} id="f-tags" value={f.tags} list={tags} suggested={ideas} onChange={t => setF(x => ({ ...x, tags: t }))} /></div>
        </>}
        <div><label htmlFor="f-stage">Stage</label>
          <select id="f-stage" value={f.stage} onChange={e => setF({ ...f, stage: e.target.value as Stage })}>
            {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select></div>
        {lanes && <>
          <div className="two">
            <div><label htmlFor="f-lane">Priority lane</label>
              <select id="f-lane" value={f.lane ?? ''} onChange={e => setF({ ...f, lane: (e.target.value || null) as Lane | null })}>
                <option value="">No lane</option>
                {LANES.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select></div>
            <div><label htmlFor="f-role">Role (optional)</label>
              <select id="f-role" value={f.focus_role ?? ''} onChange={e => setF({ ...f, focus_role: (e.target.value || null) as Role | null })}>
                <option value="">None</option>
                {ROLES.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select></div>
          </div>
          <div><label htmlFor="f-status">Status (optional)</label><input id="f-status" maxLength={200} value={f.status_note} onChange={e => setF({ ...f, status_note: e.target.value })} /></div>
          <div><label htmlFor="f-feat">Key features, one per line (optional)</label><textarea id="f-feat" value={f.key_features} onChange={e => setF({ ...f, key_features: e.target.value })} /></div>
          <div><label htmlFor="f-notes">Notes (optional)</label><textarea id="f-notes" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
        </>}
        <div><label htmlFor="f-wlo">Where I left off (optional)</label><textarea id="f-wlo" value={f.where_left_off} onChange={e => setF({ ...f, where_left_off: e.target.value })} /></div>
        <div className="dacts"><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="pri" disabled={busy}>Save</button></div>
      </form>
    </Modal>
  )
}
