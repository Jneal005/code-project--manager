import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto'
import { POST, allowedEndpoint, send } from '../api/push'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }
const ask = async (body: unknown) => { const r = await POST(new Request('http://x/api/push', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, data: await r.json() } }

eq(['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-by3p.notify.windows.com/w/?token=a', 'https://web.push.apple.com/a'].map(allowedEndpoint), [true, true, true, true], 'real push services are allowed')
eq(['http://fcm.googleapis.com/a', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/', 'https://fcm.googleapis.com:8443/', 'https://169.254.169.254/', 'nope'].map(allowedEndpoint), Array(6).fill(false), 'other addresses are refused')

// A pretend browser: it makes the keys, and reads the message the way a browser does (RFC 8291).
const dh = createECDH('prime256v1'); dh.generateKeys()
const auth = randomBytes(16)
const device = (path: string) => ({ endpoint: 'https://fcm.googleapis.com/' + path, keys: { p256dh: dh.getPublicKey('base64url'), auth: auth.toString('base64url') } })
function read(body: Uint8Array) {
  const b = Buffer.from(body), salt = b.subarray(0, 16), len = b[20], theirs = b.subarray(21, 21 + len), data = b.subarray(21 + len)
  const ikm = Buffer.from(hkdfSync('sha256', dh.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), dh.getPublicKey(), theirs]), 32))
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), iv = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12))
  const d = createDecipheriv('aes-128-gcm', key, iv); d.setAuthTag(data.subarray(-16))
  const plain = Buffer.concat([d.update(data.subarray(0, -16)), d.final()])
  return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString())
}

const keys = (await ask({ action: 'keys' })).data as { publicKey: string; privateKey: string }
eq([Buffer.from(keys.publicKey, 'base64url').length, Buffer.from(keys.privateKey, 'base64url').length], [65, 32], 'makes a key pair')

const note = { kind: 'start', project: 'Bible search', task: 'CSS – layout' }
const calls: { url: string; init: RequestInit }[] = []
const answers: Record<string, number> = { good: 201, gone: 410, busy: 503 }
const fake = (async (url: string, init: RequestInit) => {
  calls.push({ url, init })
  const s = answers[new URL(url).pathname.slice(1)]
  if (!s) throw new Error('no network')
  return new Response('', { status: s })
}) as unknown as typeof fetch
const site = 'https://code-project-manager.vercel.app'
const base = { subject: site, ...keys, ttl: 3600, note }
const quiet = console.error; console.error = () => {}
const out = await send({ ...base, devices: [device('good'), device('gone'), device('busy'), device('down'), { ...device('x'), endpoint: 'https://evil.com/' }] }, fake)
console.error = quiet
eq({ ...out, gone: out.gone.sort(), failed: out.failed.sort() }, { sent: 1, gone: ['https://evil.com/', 'https://fcm.googleapis.com/gone'], failed: ['https://fcm.googleapis.com/busy', 'https://fcm.googleapis.com/down'], errors: ['fcm.googleapis.com answered 503: '] }, 'sorts answers into sent, gone and failed')
eq(calls.some(c => c.url.includes('evil')), false, 'never calls another address')
const good = calls.find(c => c.url.endsWith('good'))!, h = good.init.headers as Record<string, string>
eq(read(good.init.body as Uint8Array), note, 'the browser can read the message')
eq([h.TTL, h.Urgency, h['Content-Encoding']], ['3600', 'high', 'aes128gcm'], 'headers')
const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h.Authorization)!
const [head, claims, sig] = jwt.split('.')
const raw = Buffer.from(keys.publicKey, 'base64url')
const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } })
eq(verify('sha256', Buffer.from(head + '.' + claims), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), true, 'signature is valid')
eq([k, JSON.parse(Buffer.from(claims, 'base64url').toString()).aud], [keys.publicKey, 'https://fcm.googleapis.com'], 'signed for that push service')

eq((await ask({ action: 'send' })).status, 400, 'refuses an incomplete request')
eq((await ask(null)).status, 400, 'refuses an empty request')
eq((await ask({ action: 'send', ...base, devices: Array(21).fill(device('good')) })).status, 400, 'refuses too many devices')
