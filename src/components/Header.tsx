import { Bug, CalendarDays, House, LayoutGrid, ListOrdered, ListTodo, LockKeyholeOpen, LogOut, Plus, Timer } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { STAGES, type Project } from '../lib/types'
import { ThemeToggle } from './ThemeToggle'
import './header.css'

const PAGES = [
  { route: '', label: 'Home', Icon: House },
  { route: 'library', label: 'Library', Icon: LayoutGrid },
  { route: 'priority', label: 'Priority', Icon: ListOrdered },
  { route: 'focus', label: 'Focus', Icon: Timer },
  { route: 'todo', label: 'To-do', Icon: ListTodo },
  { route: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { route: 'problems', label: 'Problems', Icon: Bug },
]

/** Stays at the top on every page. Without onNew (signed out, setup) only the name and theme show. */
export function Header({ route = '', projects = [], email, onNew, locked }: {
  route?: string; projects?: Project[]; email?: string; onNew?: () => void; locked?: boolean
}) {
  const current = route === 'board' ? 'library' : route === 'today' ? '' : route
  // The page changes under a header that never moves, so start the new page from its top.
  const toTop = () => scrollTo(0, 0)
  return (
    <header className="hd">
      <div className="hd-in">
        <h1><a href="#" className="hd-brand" onClick={toTop}>
          <DropLogo />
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
          {onNew && (locked
            ? <button type="button" className="ghost hd-icon" title={`Sign out ${email ?? ''}`} aria-label="Sign out" onClick={() => supabase!.auth.signOut({ scope: 'local' })}><LogOut size={20} aria-hidden="true" /></button>
            : <a className="hd-icon" href="#lock" title="Not locked: anyone with the link can edit" aria-label="Lock this site"><LockKeyholeOpen size={20} aria-hidden="true" /></a>)}
          {onNew && <button type="button" className="pri hd-new" aria-label="New project" onClick={onNew}><Plus size={18} aria-hidden="true" /><span>New project</span></button>}
        </div>
      </div>
      <StageStrip projects={projects} />
    </header>
  )
}

/** A drop falls inside the frame, ripples where it lands, and another follows. Timing is in header.css. */
function DropLogo() {
  return (
    <svg className="hd-mark" viewBox="0 0 44 44" aria-hidden="true">
      <rect className="dl-air" width="44" height="44" />
      <rect className="dl-water" y="27" width="44" height="17" />
      <g transform="translate(22 35)">
        <ellipse className="dl-ring" rx="19" ry="6.5" />
        <ellipse className="dl-ring r2" rx="19" ry="6.5" />
        <ellipse className="dl-ring r3" rx="19" ry="6.5" />
      </g>
      <circle className="dl-bead" cx="22" cy="34" r="1.8" />
      <path className="dl-drop" d="M22 24C24 28 26.5 30 26.5 33A4.5 4.5 0 0 1 17.5 33C17.5 30 20 28 22 24Z" />
    </svg>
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
