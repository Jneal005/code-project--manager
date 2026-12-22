import { useState, type ReactNode } from 'react'
import { baseUrl, supabase } from '../lib/supabase'
import { setupSql } from '../lib/setupSql'
import { TABLES, type Db } from '../lib/types'
import { hasLanes } from '../lib/util'
import type { Actions } from '../App'

/** The SQL editor of the connected Supabase project. */
export function sqlEditorUrl() {
  const url = (supabase as unknown as { supabaseUrl?: string } | null)?.supabaseUrl ?? ''
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(baseUrl(url))?.[1]
  return ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : 'https://supabase.com/dashboard'
}

/** Shown while the setup SQL hasn't been run yet, so the rest of the app keeps working without it. One run covers every page. */
export function SetupPanel({ db, act, only, recheck = () => act.refresh(TABLES), children }: { db: Db; act: Actions; only?: string; recheck?: () => Promise<unknown>; children: ReactNode }) {
  const sql = only ?? setupSql(hasLanes(db))
  const [msg, setMsg] = useState('')
  return (
    <div className="panel fsetup">
      <h2>One-time setup</h2>
      <p>{children}{!only && ' This one setup covers everything still missing on Priority, Focus and To-do, and notifications.'} Nothing is deleted.</p>
      <ol>
        <li><button type="button" className="pri" onClick={() => navigator.clipboard.writeText(sql).then(() => setMsg('Copied. Now open the SQL editor.'), () => setMsg('Copying was blocked. Open "Show the code" and copy it by hand.'))}>Copy the setup code</button></li>
        <li><a href={sqlEditorUrl()} target="_blank" rel="noreferrer">Open the Supabase SQL editor</a>, paste, and click Run.</li>
        <li><button type="button" onClick={async () => { setMsg('Checking…'); await recheck(); setMsg('Not there yet. If you just ran it, wait a few seconds and check again.') }}>Check again</button></li>
      </ol>
      {msg && <p role="status">{msg}</p>}
      <details><summary>Show the code</summary><pre>{sql}</pre></details>
    </div>
  )
}
