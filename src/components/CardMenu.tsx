import { Ellipsis } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Actions } from '../App'
import { STAGES, type Project, type Stage } from '../lib/types'

/** The "⋯" on a card: everything you can do to a project without opening it. */
export function CardMenu({ p, act }: { p: Project; act: Actions }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const pick = (fn: () => void) => () => { setOpen(false); fn() }
  return (
    <div className="cmenu" ref={box} onClick={e => e.stopPropagation()}>
      <button type="button" ref={btn} className="icon-btn" aria-label={`More for ${p.name}`} aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={20} aria-hidden="true" /></button>
      {open && <div className="cmenu-pop">
        <label>Stage
          <select value={p.stage} onChange={e => pick(() => act.update(p.id, { stage: e.target.value as Stage }))()}>
            {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select></label>
        <button type="button" onClick={pick(() => act.edit(p))}>Edit</button>
        <button type="button" onClick={pick(() => act.playlists(p.id))}>Playlists</button>
        <button type="button" onClick={pick(() => act.update(p.id, { archived: !p.archived }))}>{p.archived ? 'Restore' : 'Archive'}</button>
      </div>}
    </div>
  )
}
