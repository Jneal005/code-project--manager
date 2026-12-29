import { useCallback, useEffect, useState } from 'react'
import { Sunrise } from 'lucide-react'
import type { Actions } from '../App'
import type { Db } from '../lib/types'
import { dailyReminder, dailyTest, saveDaily, type DailyReminder } from '../lib/push'
import { remindersSql } from '../lib/setupSql'
import { SetupPanel } from './SetupPanel'

const MAX_TIMES = 6

/** Check-ins about the Now projects: on or off, and when. */
export function Daily({ db, act }: { db: Db; act: Actions }) {
  const [daily, setDaily] = useState<DailyReminder | null | undefined>()
  const [times, setTimes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const refresh = useCallback(() => dailyReminder().then(d => { setDaily(d); setTimes(d?.times.map(t => t.slice(0, 5)) ?? []) }, () => {}), [])
  useEffect(() => { refresh() }, [refresh])

  if (daily === undefined) return null
  if (!daily) return <SetupPanel db={db} act={act} only={remindersSql} recheck={() => Promise.all([refresh(), act.refresh(['focus_blocks'])])}>
    Daily check-ins about your Now projects and early alerts for focus blocks need this step in your database.
  </SetupPanel>
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setMsg('')
    try { await fn(); setMsg(done) } catch (e) { setMsg((e as Error).message) }
    await refresh()
    setBusy(false)
  }
  const changed = times.join() !== daily.times.map(t => t.slice(0, 5)).join()
  const elsewhere = daily.time_zone !== Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <section className="fnotify" aria-label="Project check-ins">
      <Sunrise size={24} aria-hidden="true" />
      <div className="fnotify-what">
        <b>Project check-ins</b>
        <span>{daily.enabled ? 'At each of these times, you get' : 'Off. Turn it on to get'} a question about one of your <a href="#priority">Now projects</a>, in Telegram and on every device with notifications on. They take turns. Tap it to tell the AI how it's going and add steps, milestones and deadlines.</span>
        {daily.enabled && <form className="fdaily" onSubmit={e => { e.preventDefault(); run(() => saveDaily({ times: [...new Set(times)].sort() }), 'Saved.') }}>
          {times.map((t, i) => <span key={i} className="fdaily-t">
            <input type="time" required aria-label={`Reminder time ${i + 1}`} value={t} onChange={e => setTimes(times.map((x, j) => j === i ? e.target.value : x))} />
            {times.length > 1 && <button type="button" className="ghost" aria-label={`Remove reminder time ${i + 1}`} onClick={() => setTimes(times.filter((_, j) => j !== i))}>✕</button>}
          </span>)}
          {times.length < MAX_TIMES && <button type="button" onClick={() => setTimes([...times, '12:00'])}>+ Add a time</button>}
          {changed && <button type="submit" className="pri" disabled={busy}>Save times</button>}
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
