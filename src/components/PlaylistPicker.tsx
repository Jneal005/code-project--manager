import { useEffect, useState } from 'react'
import type { Actions } from '../App'
import { LANES, type Db, type Playlist } from '../lib/types'
import { Modal } from './Modal'

/** With a project: tick which playlists it is in. Without one: just manage the playlists. deleteId opens on that playlist's delete question. */
export type PickerState = { projectId?: string; deleteId?: string } | null

export function PlaylistPicker({ db, state, act, onClose }: { db: Db; state: PickerState; act: Actions; onClose: () => void }) {
  const [name, setName] = useState('')
  const [asking, setAsking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => { setAsking(state?.deleteId ?? null); setFailed(false) }, [state])
  const projectId = state?.projectId
  const pls = [...db.playlists].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const ask = (id: string | null) => { setAsking(id); setFailed(false) }
  const remove = async (l: Playlist) => {
    setBusy(true); setFailed(false)
    const ok = await act.deletePlaylist(l.id)
    setBusy(false)
    if (ok) { if (state?.deleteId === l.id) onClose(); else ask(null) }
    else setFailed(true)
  }
  return (
    <Modal open={!!state} onClose={onClose} title="Playlists">
      <ul className="pls">
        {pls.map(l => {
          const inIt = db.playlist_projects.filter(x => x.playlist_id === l.id)
          const lane = LANES.some(x => x.label === l.name)
          return asking === l.id ? (
            <li key={l.id}><div className="delbox" role="group" aria-labelledby="del-pl">
              <p id="del-pl"><b>Delete the playlist “{l.name}”?</b></p>
              <p>{inIt.length ? `Only the playlist goes. Its ${inIt.length} project${inIt.length === 1 ? ' stays' : 's stay'} in your library.` : 'It has no projects in it.'}</p>
              {lane && <p>This one follows your “{l.name}” lane, so it comes back the next time you move a project into that lane.</p>}
              {failed && <p className="delfail" role="alert">That didn’t work, and the playlist is still here. Please try again.</p>}
              <div className="dacts">
                <button type="button" autoFocus disabled={busy} onClick={() => ask(null)}>Keep it</button>
                <button type="button" className="del" disabled={busy} onClick={() => remove(l)}>Delete playlist</button>
              </div>
            </div></li>
          ) : (
            <li key={l.id} className="plrow">
              {projectId ? <label className="chk">
                <input type="checkbox" checked={inIt.some(x => x.project_id === projectId)}
                  onChange={e => act.link(l.id, projectId, e.target.checked)} /> {l.name}
              </label> : <span>{l.name} <span className="muted">({inIt.length})</span></span>}
              <button type="button" className="ghost delask" disabled={busy} aria-label={`Delete playlist ${l.name}`} onClick={() => ask(l.id)}>Delete</button>
            </li>
          )
        })}
        {!pls.length && <li className="muted">No playlists yet. Create one below.</li>}
      </ul>
      <form className="addrow" onSubmit={async e => {
        e.preventDefault()
        const n = name.trim(); if (!n) return
        const id = await act.newPlaylist(n)
        if (id) { setName(''); if (projectId) await act.link(id, projectId, true) }
      }}>
        <input maxLength={60} placeholder="New playlist name" aria-label="New playlist name" value={name} onChange={e => setName(e.target.value)} />
        <button type="submit">Create</button>
      </form>
      <div className="dacts"><button type="button" className="pri" onClick={onClose}>Done</button></div>
    </Modal>
  )
}
