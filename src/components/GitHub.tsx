import { useState } from 'react'
import type { Actions } from '../App'
import { parseRepo, startOf } from '../lib/github'
import { nextStep } from '../lib/roadmap'
import type { Db, Project } from '../lib/types'
import { fmtDate, toDate } from '../lib/util'
import './github.css'

const when = (s: string) => new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** Links one project to its GitHub repo. Hidden until migration 0012 has run. */
export function GitHubPanel({ db, p, act }: { db: Db; p: Project; act: Actions }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const run = async (fn: () => Promise<{ ok: boolean; text: string }>) => { setBusy(true); setMsg(null); setMsg(await fn()); setBusy(false) }
  const example = nextStep(db.roadmap_items.filter(r => r.project_id === p.id))?.item.title

  return (
    <section className="gh">
      <h3>GitHub</h3>
      {p.github_repo ? <>
        <div className="row">
          <a href={`https://github.com/${p.github_repo}`} target="_blank" rel="noreferrer">{p.github_repo}</a>
          <button type="button" className="pri" disabled={busy} onClick={() => run(() => act.syncGitHub(p))}>{busy ? 'Syncing…' : 'Sync now'}</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => confirm('Disconnect this repo? The updates and problems it already added stay.') && run(async () => {
            const ok = await act.unlinkGitHub(p.id)
            return { ok, text: ok ? 'Disconnected.' : 'That didn’t work. Try again.' }
          })}>Disconnect</button>
        </div>
        <p className="muted">{p.github_pushed_at ? `Code last pushed ${fmtDate(toDate(p.github_pushed_at))}. ` : ''}{p.github_synced_at ? `Checked ${when(p.github_synced_at)}.` : 'Not checked yet.'}</p>
        <details>
          <summary>What syncs</summary>
          <p>Merged pull requests become updates, and open issues become problems until they are closed on GitHub. Nothing on GitHub is ever changed.</p>
          <p>To tick off a roadmap step, put its exact name on its own line in the pull request’s description:</p>
          <p><code>Step: {example ?? 'Build the sign-up page'}</code></p>
        </details>
      </> : <form className="stackf" onSubmit={e => {
        e.preventDefault()
        const repo = parseRepo(text)
        if (!repo) return setMsg({ ok: false, text: 'Paste the repo’s address, or write it as owner/name.' })
        run(async () => { const r = await act.linkGitHub(p, repo, startOf(db, p.id)); if (r.ok) setText(''); return r })
      }}>
        <label htmlFor="gh-repo">Connect this project’s repo</label>
        <div className="addrow">
          <input id="gh-repo" placeholder="github.com/owner/name" autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={e => setText(e.target.value)} />
          <button type="submit" disabled={busy || !text.trim()}>{busy ? 'Connecting…' : 'Connect'}</button>
        </div>
        <p className="note">Merged work, issues and the last code push then show up here by themselves. Public repos only, unless a private one is allowed in Vercel.</p>
      </form>}
      {msg && <p role="status" className={msg.ok ? 'muted' : 'warn'}>{msg.text}</p>}
    </section>
  )
}
