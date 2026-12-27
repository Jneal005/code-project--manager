// Vercel server function: POST /api/push
//
// Delivers focus block notifications. The database calls it (see
// supabase/migrations/0006_push.sql); the website never does.
//
// It keeps nothing: the signing key lives in the database's private "push"
// schema and arrives with each request, so there is no key to set in Vercel
// and none in this public repo. It only sends to the browsers' own push
// services, so it can't be used to reach other addresses.
import { generateRequestDetails, generateVAPIDKeys } from 'web-push'

const MAX_DEVICES = 20
const MAX_NOTE_CHARS = 2000 // push services accept about 4 KB, encrypted
const TIMEOUT_MS = 10_000

/** Chrome and Edge, Firefox, Windows, Safari. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/]

export function allowedEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.some(h => h.test(u.hostname))
  } catch { return false }
}

export interface Device { endpoint: string; keys: { p256dh: string; auth: string } }
export interface SendRequest { subject: string; publicKey: string; privateKey: string; ttl: number; devices: Device[]; note: unknown }

/** Returns null when the request is not in the right shape. */
export function parseSend(b: Record<string, unknown>): SendRequest | null {
  const { subject, publicKey, privateKey, ttl, devices, note } = b
  if (typeof subject !== 'string' || typeof publicKey !== 'string' || typeof privateKey !== 'string' || typeof ttl !== 'number') return null
  if (!Array.isArray(devices) || devices.length > MAX_DEVICES || !note || JSON.stringify(note).length > MAX_NOTE_CHARS) return null
  if (!devices.every(d => typeof d?.endpoint === 'string' && typeof d.keys?.p256dh === 'string' && typeof d.keys?.auth === 'string')) return null
  return { subject, publicKey, privateKey, ttl, devices, note }
}

/** gone: the browser dropped this device, forget it. failed: worth another try. errors: why, for debugging. */
export async function send(r: SendRequest, post: typeof fetch = fetch): Promise<{ sent: number; gone: string[]; failed: string[]; errors: string[] }> {
  const out = { sent: 0, gone: [] as string[], failed: [] as string[], errors: [] as string[] }
  await Promise.all(r.devices.map(async d => {
    if (!allowedEndpoint(d.endpoint)) { out.gone.push(d.endpoint); return }
    let req
    try {
      req = generateRequestDetails(d, JSON.stringify(r.note), {
        vapidDetails: { subject: r.subject, publicKey: r.publicKey, privateKey: r.privateKey },
        TTL: Math.round(Math.min(Math.max(r.ttl, 0), 86400)), urgency: 'high',
      })
    } catch (e) { console.error('Bad device or key', (e as Error).message); out.failed.push(d.endpoint); return }
    try {
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => k !== 'Content-Length').map(([k, v]) => [k, String(v)]))
      const res = await post(d.endpoint, { method: 'POST', headers, body: new Uint8Array(req.body!), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (res.ok) out.sent++
      else if (res.status === 404 || res.status === 410) out.gone.push(d.endpoint)
      else {
        const why = `${new URL(d.endpoint).hostname} answered ${res.status}: ${(await res.text()).slice(0, 200)}`
        console.error(why)
        out.errors.push(why)
        out.failed.push(d.endpoint)
      }
    } catch (e) { console.error('Push service unreachable', (e as Error).message); out.failed.push(d.endpoint) }
  }))
  return out
}

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(request: Request): Promise<Response> {
  let b: Record<string, unknown>
  try { b = (await request.json()) ?? {} } catch { return json(400, { error: 'The request was not valid JSON.' }) }
  // A fresh pair each time. The database asks once and keeps it.
  if (b.action === 'keys') return json(200, generateVAPIDKeys())
  const r = b.action === 'send' ? parseSend(b) : null
  return r ? json(200, await send(r)) : json(400, { error: 'The request was not in the right shape.' })
}
