import { useCallback, useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { telegramStatus, telegramTest, type TelegramState } from '../lib/push'
import { sqlEditorUrl } from './SetupPanel'

const LINE = "select push.telegram_connect('PASTE YOUR TOKEN HERE');"

const TEXT: Record<Exclude<TelegramState, 'setup'>, string> = {
  off: 'Get the same alerts as Telegram messages, on your phone too, even when this computer is off.',
  waiting: 'Almost there. In Telegram, open your new bot, press Start, and send it the code the SQL editor showed you.',
  on: 'Connected. You get a message when a block starts and when it ends, plus any early alert you pick on the block.',
  bad_token: 'Telegram did not accept the bot token. Copy it from BotFather again and repeat the steps.',
  blocked: "Your bot can't write to you, probably because it was blocked or its chat was deleted. Unblock it, or repeat the steps.",
}

/** Whether Telegram alerts are connected, and how to connect them. The bot token is never typed into this site. */
export function Telegram() {
  const [state, setState] = useState<TelegramState | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const refresh = useCallback(() => telegramStatus().then(setState, () => {}), [])
  useEffect(() => { refresh() }, [refresh])
  // Notice the new connection by itself while J is setting it up in another tab.
  useEffect(() => {
    if (state !== 'waiting') { addEventListener('focus', refresh); return () => removeEventListener('focus', refresh) }
    const t = setInterval(refresh, 3000)
    return () => clearInterval(t)
  }, [state, refresh])

  if (!state || state === 'setup') return null
  const test = async () => {
    setBusy(true)
    try { await telegramTest(); setMsg('Test sent. It should reach Telegram in a few seconds.') } catch (e) { setMsg(`That didn't work: ${(e as Error).message}`) }
    setBusy(false)
  }
  return (
    <section className="fnotify" aria-label="Telegram">
      <Send size={24} aria-hidden="true" />
      <div className="fnotify-what">
        <b>Telegram</b>
        <span role="status">{TEXT[state]}</span>
        {state !== 'on' && <details>
          <summary>{state === 'off' ? 'Connect Telegram' : 'Show the steps again'}</summary>
          <ol>
            <li>In Telegram, open <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">BotFather</a>, send <code>/newbot</code>, and follow its questions. It gives you a token. Treat it like a password.</li>
            <li><button type="button" onClick={() => navigator.clipboard.writeText(LINE).then(() => setMsg('Copied. Now open the SQL editor.'), () => setMsg('Copying was blocked. Select the line below and copy it by hand.'))}>Copy this line</button> <code>{LINE}</code></li>
            <li>Open the <a href={sqlEditorUrl()} target="_blank" rel="noreferrer">Supabase SQL editor</a>, paste the line, put your token between the quotes, and click Run. It shows a code.</li>
            <li>In Telegram, open your new bot, press Start, and send it that code. This box then changes to Connected.</li>
          </ol>
        </details>}
        {msg && <span role="status">{msg}</span>}
      </div>
      {state === 'on' && <div className="row"><button type="button" disabled={busy} onClick={test}>Send a test</button></div>}
    </section>
  )
}
