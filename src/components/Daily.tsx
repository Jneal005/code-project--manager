import { useCallback, useEffect, useState } from 'react'
import { Sunrise } from 'lucide-react'
import { dailyReminder, dailyTest, saveDaily, type DailyReminder } from '../lib/push'

/** The daily reminder of the Now lane: on or off, and when. */
export function Daily() {
  const [daily, setDaily] = useState<DailyReminder | null>(null)
  const [at, setAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const refresh = useCallback(() => dailyReminder().then(d => { setDaily(d); setAt(d?.at.slice(0, 5) ?? '') }, () => {}), [])
  useEffect(() => { refresh() }, [refresh])

  if (!daily) return null
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setMsg('')
    try { await fn(); setMsg(done) } catch (e) { setMsg((e as Error).message) }
    await refresh()
    setBusy(false)
  }
  const elsewhere = daily.time_zone !== Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <section className="fnotify" aria-label="Daily reminder">
      <Sunrise size={24} aria-hidden="true" />
      <div className="fnotify-what">
        <b>Daily reminder</b>
        <span>{daily.enabled ? 'Once a day, you get your ' : 'Off. Turn it on to get your '}<a href="#priority">Now projects</a> and each one's next step, in Telegram and on every device with notifications on.</span>
        {daily.enabled && <form className="fdaily" onSubmit={e => { e.preventDefault(); run(() => saveDaily({ at }), 'Saved.') }}>
          <label htmlFor="daily-at">Time</label>
          <input id="daily-at" type="time" required value={at} onChange={e => setAt(e.target.value)} />
          {at !== daily.at.slice(0, 5) && <button type="submit" className="pri" disabled={busy}>Save time</button>}
          {elsewhere && <span className="muted">{daily.time_zone.replace(/_/g, ' ')} time</span>}
        </form>}
        {msg && <span role="status">{msg}</span>}
      </div>
      <div className="row">
        {daily.enabled ? <>
          <button type="button" disabled={busy} onClick={() => run(dailyTest, 'Sent. It should arrive in a few seconds.')}>Send one now</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => run(() => saveDaily({ enabled: false }), '')}>Turn off</button>
        </> : <button type="button" className="pri" disabled={busy} onClick={() => run(() => saveDaily({ enabled: true }), '')}>Turn on</button>}
      </div>
    </section>
  )
}
