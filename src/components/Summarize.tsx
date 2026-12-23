import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { summarize, type Summary } from '../lib/assistant'

const MIN_CHARS = 30

/** Asks the AI for a short version of the description. Nothing changes until J taps "Use this". */
export function Summarize({ name, text, knownTags, onUse, onTags }: { name: string; text: string; knownTags: string[]; onUse: (summary: string) => void; onTags: (tags: string[]) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<Summary | null>(null)
  // The form can close, or open on another project, before the answer arrives.
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])

  const run = async () => {
    setBusy(true); setErr('')
    try {
      const r = await summarize(name, text, knownTags)
      if (live.current) { setRes(r); onTags(r.tags) }
    } catch (e) { if (live.current) setErr((e as Error).message) }
    if (live.current) setBusy(false)
  }
  const short = text.trim().length < MIN_CHARS
  return (
    <div className="sumz">
      <button type="button" className="ghost sumz-go" disabled={busy || short} title={short ? 'Write a sentence or two first' : undefined} onClick={run}>
        <Sparkles size={16} aria-hidden="true" /> {busy ? 'Summarizing…' : res ? 'Try again' : 'Summarize with AI'}
      </button>
      {err && <p className="warn small" role="alert">{err}</p>}
      {res && !busy && <div className="sumz-out" role="status">
        <p>{res.summary}</p>
        <div className="row">
          <button type="button" className="pri" onClick={() => { onUse(res.summary); setRes(null) }}>Use this on the card</button>
          <button type="button" onClick={() => setRes(null)}>No thanks</button>
        </div>
      </div>}
    </div>
  )
}
