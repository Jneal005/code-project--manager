import { createClient } from '@supabase/supabase-js'

// The project URL and the publishable (anon) key are public by design:
// every visitor's browser receives them. Privacy comes from the database's
// row level security, not from hiding these. NEVER use the secret key here.
//
// Where the values come from, first match wins:
//   1. VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY at build time (Vercel env vars)
//   2. DEFAULT_URL / DEFAULT_KEY below
//   3. Values pasted into the app's setup screen (saved in this browser)
const DEFAULT_URL = 'https://jzbuinvznzwsvnaujmlf.supabase.co'
const DEFAULT_KEY = 'sb_publishable_oqf02BwnsAtpDpl_AFzNQw_CzyEg9LG'

const STORE = 'cpm.supabase'

function saved(): { url?: string; key?: string } {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}') } catch { return {} }
}

/** Returns an error message if the key must not be used in a browser, else ''. */
export function keyProblem(key: string): string {
  const k = key.trim()
  if (!k) return 'Paste the publishable key.'
  if (k.startsWith('sb_secret_')) return 'That is the secret key. Use the publishable key (sb_publishable_...) instead.'
  if (k.split('.').length === 3) {
    try {
      const role = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role
      if (role === 'service_role') return 'That is the service_role (secret) key. Use the anon / publishable key instead.'
    } catch { /* not a JWT we can read; let Supabase judge it */ }
  }
  return ''
}

export function urlProblem(url: string): string {
  try { const u = new URL(url.trim()); return u.protocol === 'https:' ? '' : 'The URL should start with https://' }
  catch { return 'Paste the Project URL, like https://abcd1234.supabase.co' }
}

/** "https://x.supabase.co/rest/v1/" -> "https://x.supabase.co" */
export const baseUrl = (url: string) => { try { return new URL(url.trim()).origin } catch { return url.trim() } }

export function saveConnection(url: string, key: string) {
  localStorage.setItem(STORE, JSON.stringify({ url: baseUrl(url), key: key.trim() }))
}
export function clearConnection() { try { localStorage.removeItem(STORE) } catch { /* ignore */ } }

// Each source is used only as a complete, valid pair, so a broken build-time
// value can be fixed from the setup screen.
const local = saved()
const sources = [
  { url: import.meta.env.VITE_SUPABASE_URL as string | undefined, key: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined, setup: false },
  { url: DEFAULT_URL, key: DEFAULT_KEY, setup: false },
  { url: local.url, key: local.key, setup: true },
]
const pick = sources.find(s => s.url && s.key && !urlProblem(s.url) && !keyProblem(s.key))

export const configured = Boolean(pick)
export const fromSetupScreen = Boolean(pick?.setup)
// pkce: Google's answer comes back as ?code=, because the part after # is this app's page address.
export const supabase = pick ? createClient(baseUrl(pick.url!), pick.key!.trim(), { auth: { flowType: 'pkce' } }) : null

/** Who is asking. Send these with every call to the site's own server functions (api/_owner.ts checks them). */
export async function authHeaders(): Promise<Record<string, string>> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  return token ? { authorization: `Bearer ${token}` } : {}
}
