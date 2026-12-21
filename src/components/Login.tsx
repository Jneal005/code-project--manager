import { useState } from 'react'
import { keyProblem, saveConnection, supabase, urlProblem } from '../lib/supabase'

export function Login() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  return (
    <main className="band center">
      <div className="panel">
        <h2>Sign in</h2>
        {sent ? <p>Check <b>{email}</b> for a sign-in link. You can close this tab after you click it.</p> : (
          <form className="stackf" onSubmit={async e => {
            e.preventDefault(); setErr('')
            const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: location.origin + location.pathname } })
            if (error) setErr(error.message); else setSent(true)
          }}>
            <p className="muted">We'll email you a one-time link. No password needed.</p>
            <div><label htmlFor="email">Email</label><input id="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
            <div><button type="submit" className="pri">Email me a link</button></div>
            {err && <p className="warn">{err}</p>}
          </form>
        )}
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
