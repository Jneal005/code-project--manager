import { useEffect, useState } from 'react'
import { STAGES, type Project, type Stage } from '../lib/types'
import { Modal } from './Modal'

export type FormState = { project?: Project; ideaId?: string; ideaText?: string } | null
export type ProjectFields = { name: string; description: string; stage: Stage; where_left_off: string }

export function ProjectForm({ state, onClose, onSave }: { state: FormState; onClose: () => void; onSave: (f: ProjectFields) => Promise<boolean> }) {
  const [f, setF] = useState<ProjectFields>({ name: '', description: '', stage: 'idea', where_left_off: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!state) return
    const p = state.project
    setF(p ? { name: p.name, description: p.description, stage: p.stage, where_left_off: p.where_left_off }
      : { name: (state.ideaText ?? '').slice(0, 80), description: '', stage: state.ideaId ? 'planning' : 'idea', where_left_off: '' })
  }, [state])
  const title = state?.project ? 'Edit project' : state?.ideaId ? 'Promote idea to project' : 'New project'
  return (
    <Modal open={!!state} onClose={onClose} title={title}>
      <form className="stackf" onSubmit={async e => {
        e.preventDefault()
        if (!f.name.trim()) return
        setBusy(true)
        const ok = await onSave({ ...f, name: f.name.trim(), description: f.description.trim(), where_left_off: f.where_left_off.trim() })
        setBusy(false)
        if (ok) onClose()
      }}>
        <div><label htmlFor="f-name">Name</label><input id="f-name" required maxLength={80} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label htmlFor="f-desc">One-line description</label><input id="f-desc" maxLength={160} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></div>
        <div><label htmlFor="f-stage">Stage</label>
          <select id="f-stage" value={f.stage} onChange={e => setF({ ...f, stage: e.target.value as Stage })}>
            {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select></div>
        <div><label htmlFor="f-wlo">Where I left off (optional)</label><textarea id="f-wlo" value={f.where_left_off} onChange={e => setF({ ...f, where_left_off: e.target.value })} /></div>
        <div className="dacts"><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="pri" disabled={busy}>Save</button></div>
      </form>
    </Modal>
  )
}
