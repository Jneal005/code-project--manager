// Shared by the server functions. The underscore keeps Vercel from making it an address of its own.
//
// Asks the database who sent a request. The database checks the sign-in token
// and compares it with the site's one owner (supabase/migrations/0013_owner_lock.sql).

// The same public values as src/lib/supabase.ts (tests/owner.test.ts keeps them equal).
export const SUPABASE_URL = 'https://jzbuinvznzwsvnaujmlf.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_oqf02BwnsAtpDpl_AFzNQw_CzyEg9LG'
const TIMEOUT_MS = 5000

/** open: the site isn't locked, so everyone gets this. Never return private data on anything but 'owner'. */
export type Access = 'owner' | 'open' | 'signed_out' | 'other'

/** Throws when the database can't be asked. Treat that as "no". */
export async function siteAccess(request: Request, get: typeof fetch = fetch): Promise<Access> {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const res = await get(`${SUPABASE_URL}/rest/v1/rpc/site_access`, {
    method: 'POST', body: '{}', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  })
  const data = await res.json() as unknown
  if (res.ok && (data === 'owner' || data === 'open' || data === 'signed_out' || data === 'other')) return data
  if (res.status === 404 && (data as { code?: string } | null)?.code === 'PGRST202') return 'open' // 0013 hasn't run
  if (res.status === 401) return 'signed_out' // an expired or made-up token
  throw new Error(`site_access answered ${res.status}`)
}
