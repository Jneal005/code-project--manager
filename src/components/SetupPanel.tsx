import { useState, type ReactNode } from 'react'
import { baseUrl, supabase } from '../lib/supabase'

/** Shown while a feature's SQL hasn't been run yet, so the rest of the app keeps working without it. */
export function SetupPanel({ sql, recheck, notYet, children }: { sql: string; recheck: () => Promise<unknown>; notYet: string; children: ReactNode }) {
  const [msg, setMsg] = useState('')
  const url = (supabase as unknown as { supabaseUrl?: string } | null)?.supabaseUrl ?? ''
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(baseUrl(url))?.[1]
  return (
    <div className="panel fsetup">
      <h2>One-time setup</h2>
      <p>{children}</p>
      <ol>
        <li><button type="button" className="pri" onClick={() => navigator.clipboard.writeText(sql).then(() => setMsg('Copied. Now open the SQL editor.'), () => setMsg('Copying was blocked. Open "Show the code" and copy it by hand.'))}>Copy the setup code</button></li>
        <li><a href={ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : 'https://supabase.com/dashboard'} target="_blank" rel="noreferrer">Open the Supabase SQL editor</a>, paste, and click Run.</li>
        <li><button type="button" onClick={async () => { setMsg('Checking…'); await recheck(); setMsg(notYet) }}>Check again</button></li>
      </ol>
      {msg && <p role="status">{msg}</p>}
      <details><summary>Show the code</summary><pre>{sql}</pre></details>
    </div>
  )
}
