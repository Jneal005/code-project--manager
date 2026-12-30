import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

/**
 * What the database says about this visitor (public.site_access in migration 0013).
 * open: no lock yet, everyone may use the site. The database enforces the lock; this only picks the screen.
 */
export type Access = 'open' | 'owner' | 'signed_out' | 'other'

const RETURN_KEY = 'cpm.return-to'

/** Leaves for Google and comes back to the same page. Returns a message when it can't. */
export async function signInWithGoogle(): Promise<string> {
  const { data, error } = await supabase!.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  })
  if (error || !data.url) return error?.message ?? 'Sign-in could not start. Try again.'
  // Supabase shows a page of code when Google isn't switched on, so ask first.
  const { supabaseUrl, supabaseKey } = supabase as unknown as { supabaseUrl: string; supabaseKey: string }
  try {
    const settings = await (await fetch(`${new URL(supabaseUrl).origin}/auth/v1/settings`, { headers: { apikey: supabaseKey } })).json()
    if (settings?.external?.google === false) return 'Google sign-in is not switched on in Supabase yet.'
  } catch { return 'Could not reach the database. Check your connection and try again.' }
  try { sessionStorage.setItem(RETURN_KEY, location.hash) } catch { /* opens Home instead */ }
  location.assign(data.url)
  return ''
}

// Read before supabase-js tidies the address up.
const cameBack = new URLSearchParams(location.search)

/** Once per page load: finishes a trip to Google. Resolves to what went wrong, or ''. */
const returned: Promise<string> = !supabase ? Promise.resolve('') : supabase.auth.getSession().then(({ data }) => {
  const failed = cameBack.get('error_description') ?? cameBack.get('error')
  if (!failed && !cameBack.has('code')) return ''
  let back = ''
  try { back = sessionStorage.getItem(RETURN_KEY) ?? ''; sessionStorage.removeItem(RETURN_KEY) } catch { /* opens Home instead */ }
  history.replaceState(null, '', location.pathname)
  if (back) location.hash = back
  return failed ? `Sign-in did not finish: ${failed}` : data.session ? '' : 'Sign-in did not finish. Try again.'
})

export function useAccess() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [answer, setAnswer] = useState<{ who: string | null; access: Access } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // Not the session object: the token is renewed hourly for the same person.
  const who = session === undefined ? undefined : session?.user.id ?? null

  useEffect(() => {
    if (!supabase) return
    void returned.then(setNotice)
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const check = useCallback(async () => {
    if (who === undefined) return
    const { data, error } = await supabase!.rpc('site_access')
    // PGRST202: migration 0013 hasn't run, so there is no lock.
    if (error && error.code !== 'PGRST202') { setError('Could not check who is signed in. Check your connection and try again.'); return }
    setError('')
    setAnswer({ who, access: error ? 'open' : data as Access })
  }, [who])
  useEffect(() => { void check() }, [check])

  // An answer about the previous person doesn't count.
  return { session, access: answer && answer.who === who ? answer.access : null, error, notice, setNotice, check }
}
