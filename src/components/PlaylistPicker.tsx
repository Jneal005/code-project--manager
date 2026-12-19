import { useState } from 'react'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { Modal } from './Modal'

export function PlaylistPicker({ db, projectId, act, onClose }: { db: Db; projectId: string | null; act: Actions; onClose: () => void }) {
  const [name, setName] = useState('')
  const pls = [...db.playlists].sort((a, b) => a.created_at.localeCompare(b.created_at))
  return (
    <Modal open={!!projectId} onClose={onClose} title="Playlists">
      <ul className="pls">
        {pls.map(l => (
          <li key={l.id}><label className="chk">
            <input type="checkbox" checked={db.playlist_projects.some(x => x.playlist_id === l.id && x.project_id === projectId)}
              onChange={e => projectId && act.link(l.id, projectId, e.target.checked)} /> {l.name}
          </label></li>
        ))}
        {!pls.length && <li className="muted">No playlists yet. Create one below.</li>}
      </ul>
      <form className="addrow" onSubmit={async e => {
        e.preventDefault()
        const n = name.trim(); if (!n || !projectId) return
        const id = await act.newPlaylist(n)
        if (id) { setName(''); await act.link(id, projectId, true) }
      }}>
        <input maxLength={60} placeholder="New playlist name" aria-label="New playlist name" value={name} onChange={e => setName(e.target.value)} />
        <button type="submit">Create</button>
      </form>
      <div className="dacts"><button type="button" className="pri" onClick={onClose}>Done</button></div>
    </Modal>
  )
}
