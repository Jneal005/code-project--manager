// Sounds for the focus timer: a short start chime, and an alarm when time is up.
//
// Browsers (Safari most of all) only allow sound after a tap or key press, so
// one shared AudioContext is unlocked on the first one and then kept.
// The alarm is scheduled ahead on the audio clock, because page timers slow
// down to once a minute in a background tab and would ring late.

/** How long the alarm rings if nobody stops it. */
export const RING_MS = 60_000
/** A computer that wakes this long after the end still rings. Later than that, it stays quiet. */
const LATE_MS = 10 * 60_000

let ctx: AudioContext | null = null
let armed: { key: string; at: number; when: number; src: AudioBufferSourceNode | null; over: boolean } | null = null
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('cpm.alarm')

function unlock() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch { /* no sound available */ }
}

/** Call once. Keeps sound allowed for as long as the page is used. */
export function listenForTaps() {
  const events = ['pointerup', 'keydown'] as const
  events.forEach(e => addEventListener(e, unlock))
  // Stopping the alarm in one tab stops it in the others.
  const other = (e: MessageEvent) => { if (armed?.key === e.data) silence() }
  tabs?.addEventListener('message', other)
  return () => { events.forEach(e => removeEventListener(e, unlock)); tabs?.removeEventListener('message', other) }
}

export const soundReady = () => ctx?.state === 'running'

/** One 1.5 second round of the alarm: three beeps, then a rest. */
function round(c: AudioContext) {
  const rate = c.sampleRate, buf = c.createBuffer(1, Math.round(rate * 1.5), rate), d = buf.getChannelData(0)
  for (let n = 0; n < 3; n++) {
    const from = Math.round(rate * n * 0.25), len = Math.round(rate * 0.16)
    for (let i = 0; i < len; i++) {
      const t = i / rate, fade = Math.min(1, i / (rate * 0.005), (len - i) / (rate * 0.02))
      d[from + i] = fade * 0.45 * (Math.sin(2 * Math.PI * 988 * t) + 0.35 * Math.sin(2 * Math.PI * 2964 * t))
    }
  }
  return buf
}

function ring(c: AudioContext, when: number, seconds: number) {
  const src = c.createBufferSource()
  src.buffer = round(c)
  src.loop = true
  src.connect(c.destination)
  src.start(when)
  src.stop(when + seconds)
  return src
}

function silence() {
  if (!armed) return
  try { armed.src?.stop() } catch { /* never started */ }
  armed.src = null
  armed.over = true
}

/**
 * Keep the alarm set for `at`. Safe to call every second: it only reschedules when
 * the end moved, or when sleep made the audio clock fall behind. null clears it.
 */
export function setAlarm(key: string | null, at = 0) {
  if (armed?.key !== key) {
    silence()
    // An end that had already passed when the page opened doesn't ring.
    armed = key === null ? null : { key, at, when: 0, src: null, over: at <= Date.now() }
  }
  if (!armed || armed.over || !ctx || ctx.state !== 'running') return
  const left = (at - Date.now()) / 1000
  if (armed.src && ctx.currentTime >= armed.when) return
  if (left * 1000 < -LATE_MS) return silence()
  const when = ctx.currentTime + Math.max(0, left)
  if (armed.src) {
    if (Math.abs(when - armed.when) < 0.5) return
    armed.src.stop()
  }
  armed.src = ring(ctx, when, RING_MS / 1000)
  armed.when = when
}

export const isRinging = () => !!(armed?.src && ctx && ctx.currentTime >= armed.when && ctx.currentTime < armed.when + RING_MS / 1000)

export function stopAlarm() {
  if (armed) tabs?.postMessage(armed.key)
  silence()
}

/** Two rounds, so J can check the volume. */
export function testAlarm() {
  unlock()
  if (ctx) ring(ctx, ctx.currentTime, 3)
}

/** A soft two-note chime when a block starts. */
export function chime() {
  if (!ctx || ctx.state !== 'running') return
  const c = ctx;
  [523, 784].forEach((hz, i) => {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.25
    o.frequency.value = hz
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
    o.connect(g).connect(c.destination)
    o.start(t); o.stop(t + 0.65)
  })
}
