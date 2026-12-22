import { LayoutGrid, ListOrdered, ListTodo, Plus, Timer } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { STAGES, type Project } from '../lib/types'
import { ThemeToggle } from './ThemeToggle'
import './header.css'

const PAGES = [
  { route: '', label: 'Library', Icon: LayoutGrid },
  { route: 'priority', label: 'Priority', Icon: ListOrdered },
  { route: 'focus', label: 'Focus', Icon: Timer },
  { route: 'todo', label: 'To-do', Icon: ListTodo },
]

/** Stays at the top on every page. Without onNew (signed out, setup) only the name and theme show. */
export function Header({ route = '', projects = [], email, onNew, onPassword }: {
  route?: string; projects?: Project[]; email?: string; onNew?: () => void; onPassword?: () => void
}) {
  const current = route === 'board' ? '' : route
  // The page changes under a header that never moves, so start the new page from its top.
  const toTop = () => scrollTo(0, 0)
  return (
    <header className="hd">
      <div className="hd-in">
        <h1><a href="#" className="hd-brand" onClick={toTop}>
          {/* Six bars, one per stage from Idea to Public. */}
          <svg className="hd-mark" viewBox="0 0 34 28" aria-hidden="true">
            {STAGES.map((s, i) => <rect key={s.key} x={i * 6} y={20 - i * 4} width="4" height={8 + i * 4} rx="2" style={{ animationDelay: i * 60 + 'ms' }} />)}
          </svg>
          <span>Code Project<br />Management</span>
        </a></h1>
        {onNew && <nav className="hd-nav" aria-label="Pages">
          {PAGES.map(({ route: r, label, Icon }) => (
            <a key={label} href={'#' + r} aria-current={current === r ? 'page' : undefined} onClick={toTop}>
              <Icon size={18} aria-hidden="true" />{label}
            </a>
          ))}
        </nav>}
        <div className="hd-acts">
          <ThemeToggle />
          {onPassword && <>
            <button type="button" className="ghost" onClick={onPassword}>Set password</button>
            <button type="button" className="ghost" title={email} onClick={() => supabase!.auth.signOut()}>Sign out</button>
          </>}
          {onNew && <button type="button" className="pri hd-new" aria-label="New project" onClick={onNew}><Plus size={18} aria-hidden="true" /><span>New project</span></button>}
        </div>
      </div>
      <StageStrip projects={projects} />
    </header>
  )
}

/** The header's bottom edge: every active project, split by stage. */
function StageStrip({ projects }: { projects: Project[] }) {
  const counts = STAGES.map(s => ({ ...s, n: projects.filter(p => !p.archived && p.stage === s.key).length })).filter(s => s.n)
  if (!counts.length) return <div className="hd-strip" aria-hidden="true" />
  return (
    <div className="hd-strip" role="img" aria-label={'Projects by stage: ' + counts.map(s => `${s.label} ${s.n}`).join(', ')}>
      {counts.map(s => <i key={s.key} className={'s-' + s.key} style={{ flexGrow: s.n }} title={`${s.label}: ${s.n} ${s.n === 1 ? 'project' : 'projects'}`} />)}
    </div>
  )
}
