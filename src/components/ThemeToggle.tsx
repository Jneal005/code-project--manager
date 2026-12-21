import { Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'

type Theme = 'system' | 'light' | 'dark'
const KEY = 'cpm.theme'
const read = (): Theme => { try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : 'system' } catch { return 'system' } }

export function applyTheme(t: Theme) {
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
}

const NEXT: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }
const LABEL: Record<Theme, string> = { system: 'Theme: match device', light: 'Theme: light', dark: 'Theme: dark' }

/** One button that cycles device → light → dark, remembered in this browser. */
export function ThemeToggle() {
  const [t, setT] = useState<Theme>(read)
  useEffect(() => { applyTheme(t); try { if (t === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t) } catch { /* ignore */ } }, [t])
  const Icon = t === 'light' ? Sun : t === 'dark' ? Moon : Monitor
  return (
    <button type="button" className="ghost light theme" title={LABEL[t] + ' (click to change)'} aria-label={LABEL[t] + '. Click to change.'} onClick={() => setT(NEXT[t])}>
      <Icon size={20} aria-hidden="true" /><span>{t === 'system' ? 'Auto' : t === 'light' ? 'Light' : 'Dark'}</span>
    </button>
  )
}
