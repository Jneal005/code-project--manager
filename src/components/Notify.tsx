import { useCallback, useEffect, useState } from 'react'
import { Bell, BellRing } from 'lucide-react'
import type { Actions } from '../App'
import { TABLES, type Db } from '../lib/types'
import { pushSql } from '../lib/setupSql'
import { SetupPanel } from './SetupPanel'
import { pushStatus, sendTest, turnOff, turnOn, type PushState } from '../lib/push'

const TEXT: Record<PushState, string> = {
  unsupported: "This browser can't show notifications from a website. Try Chrome, Edge, Firefox or Safari on a computer.",
  setup: 'Notifications need one more setup step in your database before they can be turned on.',
  preparing: 'Getting notifications ready. This takes a few seconds, once.',
  blocked: 'Notifications are blocked for this site. Click the icon left of the web address, allow notifications, then reload.',
  off: 'Get a notification when a block starts and when it ends, plus an early one if you pick it on the block, even with this site closed.',
  on: 'On for this device. You get a notification when a block starts and when it ends, plus any early alert you pick on the block, even with this site closed.',
}

/** The notification switch for this device. */
export function Notify({ db, act, todosReady }: { db: Db; act: Actions; todosReady: boolean }) {
  const [now, setNow] = useState<{ state: PushState; key: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const refresh = useCallback(() => pushStatus().then(setNow, () => setMsg("Couldn't check notifications. Reload to try again.")), [])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    if (now?.state !== 'preparing') return
    const t = setTimeout(refresh, 3000)
    return () => clearTimeout(t)
  }, [now, refresh])

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setMsg('')
    try { await fn(); setMsg(done) } catch (e) { setMsg(`That didn't work: ${(e as Error).message}`) }
    await refresh()
    setBusy(false)
  }
  const sent = "Test sent. If nothing appears in a few seconds, check that your computer's own settings allow notifications from this browser."

  if (!now) return msg ? <p className="note" role="status">{msg}</p> : null
  const { state, key } = now
  if (state === 'setup') return <SetupPanel db={db} act={act} only={todosReady ? pushSql : undefined} recheck={() => Promise.all([act.refresh(TABLES), refresh()])}>{TEXT.setup}</SetupPanel>
  return (
    <section className="fnotify" aria-label="Notifications">
      {state === 'on' ? <BellRing size={24} aria-hidden="true" /> : <Bell size={24} aria-hidden="true" />}
      <div className="fnotify-what">
        <b>Notifications</b>
        <span>{TEXT[state]}</span>
        {state === 'on' && <span className="muted">Keep the browser running in the background. If it is fully closed, most browsers deliver the notification when you open it again.</span>}
        {msg && state !== 'blocked' && <span role="status">{msg}</span>}
      </div>
      <div className="row">
        {state === 'off' && <button type="button" className="pri" disabled={busy} onClick={() => run(() => turnOn(key!), Notification.permission === 'default' ? '' : sent)}>Turn on</button>}
        {state === 'on' && <>
          <button type="button" disabled={busy} onClick={() => run(sendTest, sent)}>Send a test</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => run(turnOff, 'Turned off for this device.')}>Turn off</button>
        </>}
      </div>
    </section>
  )
}
