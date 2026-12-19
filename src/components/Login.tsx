import { useState } from 'react'
import { supabase } from '../lib/supabase'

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
  return (
    <main className="band center">
      <div className="panel">
        <h2>Almost there</h2>
        <p>This app needs its Supabase keys. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code> (or to your Vercel project's environment variables), then reload.</p>
        <p className="muted">The README has the full setup steps.</p>
      </div>
    </main>
  )
}
