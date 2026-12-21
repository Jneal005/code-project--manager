import { useState } from 'react'
import { keyProblem, saveConnection, supabase, urlProblem } from '../lib/supabase'

const EMAIL_KEY = 'cpm.owner-email'
const remembered = () => { try { return localStorage.getItem(EMAIL_KEY) || '' } catch { return '' } }

/** Single-owner sign-in: one password, entered once per device (the session is remembered). */
export function Login() {
  const [email, setEmail] = useState(remembered)
  const [password, setPassword] = useState('')
  const [askEmail, setAskEmail] = useState(!remembered())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  return (
    <main className="band center">
      <div className="panel">
        <h2>Welcome back</h2>
        <form className="stackf" onSubmit={async e => {
          e.preventDefault(); setErr(''); setMsg(''); setBusy(true)
          const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
          setBusy(false)
          if (error) { setErr(error.message === 'Invalid login credentials' ? 'That password did not work.' : error.message); return }
          try { localStorage.setItem(EMAIL_KEY, email.trim()) } catch { /* ignore */ }
        }}>
          {askEmail
            ? <div><label htmlFor="email">Your email</label><input id="email" type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></div>
            : <p className="muted">Signing in as {email}. <button type="button" className="ghost inline" onClick={() => setAskEmail(true)}>Change</button></p>}
          <div><label htmlFor="password">Password</label><input id="password" type="password" required autoComplete="current-password" autoFocus={!askEmail} value={password} onChange={e => setPassword(e.target.value)} /></div>
          <div><button type="submit" className="pri" disabled={busy}>Sign in</button></div>
          <p className="muted small">You stay signed in on this device.</p>
          {err && <p className="warn" role="alert">{err}</p>}
          {msg && <p role="status">{msg}</p>}
          <button type="button" className="ghost inline" onClick={async () => {
            setErr(''); setMsg('')
            if (!email.trim()) { setAskEmail(true); setErr('Type your email first.'); return }
            const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } })
            if (error) setErr(error.message); else setMsg('Sign-in link sent. Once you are in, use "Set password" in the header.')
          }}>Forgot password? Email me a sign-in link</button>
        </form>
      </div>
    </main>
  )
}

/** Lets the signed-in owner set or change their password. */
export function SetPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  return (
    <form className="stackf" onSubmit={async e => {
      e.preventDefault(); setErr('')
      if (pw.length < 8) { setErr('Use at least 8 characters.'); return }
      if (pw !== pw2) { setErr('The two passwords do not match.'); return }
      const { error } = await supabase!.auth.updateUser({ password: pw })
      if (error) setErr(error.message); else onDone()
    }}>
      <div><label htmlFor="pw1">New password</label><input id="pw1" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></div>
      <div><label htmlFor="pw2">Type it again</label><input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></div>
      <div className="dacts"><button type="button" onClick={onDone}>Cancel</button><button type="submit" className="pri">Save password</button></div>
      {err && <p className="warn" role="alert">{err}</p>}
    </form>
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
