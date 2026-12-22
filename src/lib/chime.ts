/** A short two-note chime. Browsers stay silent until the page has been clicked once. */
export function chime(kind: 'start' | 'end') {
  try {
    const ctx = new AudioContext()
    const notes = kind === 'start' ? [523, 784] : [784, 523]
    notes.forEach((hz, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.25
      o.frequency.value = hz
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      o.connect(g).connect(ctx.destination)
      o.start(t); o.stop(t + 0.65)
    })
    setTimeout(() => ctx.close(), 1500)
  } catch { /* no sound available */ }
}
