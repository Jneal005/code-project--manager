import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { keyProblem, saveConnection, supabase, urlProblem } from '../lib/supabase'
import { signInWithGoogle } from '../lib/access'
import { lockSql } from '../lib/setupSql'
import { sqlEditorUrl } from './SetupPanel'

export function GoogleButton() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  return (
    <>
      <div><button type="button" className="pri" disabled={busy} onClick={async () => { setErr(''); setBusy(true); setErr(await signInWithGoogle()); setBusy(false) }}>
        {busy ? 'Opening Google…' : 'Sign in with Google'}</button></div>
      {err && <p className="warn" role="alert">{err}</p>}
    </>
  )
}

/** other: signed in, but this account is not the owner. */
export function Login({ session }: { session: Session | null }) {
  return (
    <main className="band center">
      <div className="panel">
        {session ? <>
          <h2>This site is private</h2>
          <p>You are signed in as {session.user.email}, which is not the owner's account.</p>
          <div><button type="button" className="pri" onClick={() => supabase!.auth.signOut({ scope: 'local' })}>Use another account</button></div>
        </> : <>
          <h2>Welcome back</h2>
          <GoogleButton />
          <p className="muted small">You stay signed in on this device.</p>
        </>}
      </div>
    </main>
  )
}

/** Turns the lock on. The code it hands out names the account that is signed in here, so the lock can't go on before sign-in works. */
export function LockPage({ session, recheck }: { session: Session | null; recheck: () => Promise<unknown> }) {
  const [msg, setMsg] = useState('')
  const sql = session ? lockSql(session.user.id) : ''
  return (
    <main className="band center">
      <div className="panel">
        <h2>Lock this site</h2>
        <p>Right now anyone with the link can see and edit everything. After this, only your Google account can.</p>
        {!session ? <GoogleButton /> : <>
          <p>Google sign-in works. You are {session.user.email}. <button type="button" className="ghost inline" onClick={() => supabase!.auth.signOut({ scope: 'local' })}>Not the right account?</button></p>
          <ol>
            <li><button type="button" className="pri" onClick={() => navigator.clipboard.writeText(sql).then(() => setMsg('Copied. Now open the SQL editor.'), () => setMsg('Copying was blocked. Open "Show the code" and copy it by hand.'))}>Copy the lock code</button></li>
            <li><a href={sqlEditorUrl()} target="_blank" rel="noreferrer">Open the Supabase SQL editor</a>, paste, and click Run.</li>
            <li><button type="button" onClick={async () => { setMsg('Checking…'); await recheck(); setMsg('Not locked yet. If you just ran it, wait a few seconds and check again.') }}>Check the lock</button></li>
          </ol>
          {msg && <p role="status">{msg}</p>}
          <p className="muted small">Your projects are not changed. To undo it, run <code>select site_lock.unlock();</code> in the same place.</p>
          <details><summary>Show the code</summary><pre>{sql}</pre></details>
        </>}
        <p><a href="#">Back to the site</a></p>
      </div>
    </main>
  )
}

export function Setup() {
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [err, setErr] = useState('')
  return (
    <main className="band center">
      <div className="panel">
        <h2>Connect your database</h2>
        <p>Paste two values from Supabase: <b>Project Settings</b>, then <b>API Keys</b> / <b>Data API</b>.</p>
        <form className="stackf" onSubmit={e => {
          e.preventDefault()
          const problem = urlProblem(url) || keyProblem(key)
          if (problem) { setErr(problem); return }
          saveConnection(url, key)
          location.reload()
        }}>
          <div><label htmlFor="s-url">Project URL</label>
            <input id="s-url" placeholder="https://abcd1234.supabase.co" autoComplete="off" value={url} onChange={e => setUrl(e.target.value)} /></div>
          <div><label htmlFor="s-key">Publishable key</label>
            <input id="s-key" placeholder="sb_publishable_..." autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} /></div>
          <p className="muted">Never paste the secret key here. These two values are safe to share: your data stays private through sign-in.</p>
          <div><button type="submit" className="pri">Connect</button></div>
          {err && <p className="warn" role="alert">{err}</p>}
        </form>
      </div>
    </main>
  )
}
