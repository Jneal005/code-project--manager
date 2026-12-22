import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { clearConnection, configured, fromSetupScreen, supabase } from './lib/supabase'
import { useDb } from './lib/data'
import type { Idea, Project, RoadmapItem, Update } from './lib/types'
import { Library } from './components/Library'
import { ProjectPage } from './components/ProjectPage'
import { ProjectForm, type FormState, type ProjectFields } from './components/ProjectForm'
import { PlaylistPicker } from './components/PlaylistPicker'
import { Login, SetPassword, Setup } from './components/Login'
import { Modal } from './components/Modal'
import { Assistant } from './components/Assistant'
import { ThemeToggle } from './components/ThemeToggle'
import { Timer } from 'lucide-react'
import type { FocusBlock } from './lib/types'
import type { FocusFields } from './components/FocusForm'
import { FocusPage } from './components/Focus'
import { FocusBar } from './components/FocusBar'
import { REQUIRE_LOGIN } from './lib/config'

export type Actions = ReturnType<typeof useActions>

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '')
  const [route, setRoute] = useState(read)
  useEffect(() => { const f = () => setRoute(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return route
}

function useActions(write: ReturnType<typeof useDb>['write'], setForm: (f: FormState) => void, setPicker: (id: string | null) => void) {
  const sb = supabase!
  const now = () => new Date().toISOString()
  return useMemo(() => ({
    go: (h: string) => { location.hash = h },
    open: (id: string) => { location.hash = 'p/' + id },
    create: () => setForm({}),
    edit: (project: Project) => setForm({ project }),
    promote: (i: Idea) => setForm({ ideaId: i.id, ideaText: i.text }),
    playlists: (id: string) => setPicker(id),
    /** touch=false leaves "last updated" alone (a like is not work on the project). */
    update: (id: string, patch: Partial<Project>, touch = true) =>
      write(['projects'], () => sb.from('projects').update(touch ? { ...patch, updated_at: now() } : patch).eq('id', id)),
    saveProject: async (f: ProjectFields, state: FormState) => {
      if (state?.project) return write(['projects'], () => sb.from('projects').update({ ...f, updated_at: now() }).eq('id', state.project!.id))
      const { data, error } = await sb.from('projects').insert(f).select('id').single()
      if (error) return write([], async () => ({ error }))
      if (state?.ideaId) await write(['ideas'], () => sb.from('ideas').update({ promoted_project_id: data.id }).eq('id', state.ideaId!))
      return write(['projects'], async () => ({ error: null }))
    },
    addIdea: (text: string) => write(['ideas'], () => sb.from('ideas').insert({ text })),
    deleteIdea: (id: string) => write(['ideas'], () => sb.from('ideas').delete().eq('id', id)),
    newPlaylist: async (name: string) => {
      const { data, error } = await sb.from('playlists').insert({ name }).select('id').single()
      await write(['playlists'], async () => ({ error }))
      return error ? null : (data.id as string)
    },
    deletePlaylist: (id: string) => write(['playlists', 'playlist_projects'], () => sb.from('playlists').delete().eq('id', id)),
    link: (playlist_id: string, project_id: string, on: boolean) => write(['playlist_projects'], () => on
      ? sb.from('playlist_projects').upsert({ playlist_id, project_id, position: Date.now() })
      : sb.from('playlist_projects').delete().eq('playlist_id', playlist_id).eq('project_id', project_id)),
    addUpdate: (u: Omit<Update, 'id' | 'created_at'>) => write(['updates'], () => sb.from('updates').insert(u)),
    saveBlock: (f: FocusFields, old?: FocusBlock) => write(['focus_blocks'], () => old
      ? sb.from('focus_blocks').update(f).eq('id', old.id) : sb.from('focus_blocks').insert(f)),
    /** Begin now and keep the planned length. */
    startBlock: (b: FocusBlock) => write(['focus_blocks'], () => sb.from('focus_blocks')
      .update({ starts_at: now(), ends_at: new Date(Date.now() + Date.parse(b.ends_at) - Date.parse(b.starts_at)).toISOString() }).eq('id', b.id)),
    /** Finishing early shortens the block, so focus totals stay true. A done block counts as work on the project. */
    finishBlock: async (b: FocusBlock, status: 'done' | 'skipped') => {
      const early = status === 'done' && Date.now() < Date.parse(b.ends_at) && Date.now() > Date.parse(b.starts_at)
      const ok = await write(['focus_blocks'], () => sb.from('focus_blocks').update(early ? { status, ends_at: now() } : { status }).eq('id', b.id))
      if (ok && status === 'done') await write(['projects'], () => sb.from('projects').update({ updated_at: now() }).eq('id', b.project_id))
      return ok
    },
    /** While it runs, adds to the end. Once time is up, runs again from now. */
    extendBlock: (b: FocusBlock, minutes: number) => write(['focus_blocks'], () => sb.from('focus_blocks')
      .update({ ends_at: new Date(Math.max(Date.now(), Date.parse(b.ends_at)) + minutes * 60_000).toISOString() }).eq('id', b.id)),
    deleteBlock: (id: string) => write(['focus_blocks'], () => sb.from('focus_blocks').delete().eq('id', id)),
    reloadBlocks: () => write(['focus_blocks'], async () => ({ error: null })),
    addComment: (parent_id: string, body: string) => write(['comments'], () => sb.from('comments').insert({ parent_type: 'project', parent_id, body })),
    addRoadmap: async (r: Omit<RoadmapItem, 'id' | 'status'>) => {
      const ok = await write(['roadmap_items'], () => sb.from('roadmap_items').insert(r))
      if (ok) await write(['projects'], () => sb.from('projects').update({ updated_at: now() }).eq('id', r.project_id))
      return ok
    },
    /** touch=true counts the change as work on the project ("last updated"). */
    updateRoadmap: async (r: RoadmapItem, patch: Partial<RoadmapItem>, touch = true) => {
      const ok = await write(['roadmap_items'], () => sb.from('roadmap_items').update(patch).eq('id', r.id))
      if (ok && touch) await write(['projects'], () => sb.from('projects').update({ updated_at: now() }).eq('id', r.project_id))
      return ok
    },
    deleteRoadmap: (id: string) => write(['roadmap_items'], () => sb.from('roadmap_items').delete().eq('id', id)),
    /** Swap two neighbours. Positions are rewritten from their list index so ties can't stick. */
    swapRoadmap: async (a: RoadmapItem, b: RoadmapItem, ia: number, ib: number) => {
      const ok = await write([], () => sb.from('roadmap_items').update({ position: ib }).eq('id', a.id))
      return ok && write(['roadmap_items'], () => sb.from('roadmap_items').update({ position: ia }).eq('id', b.id))
    },
    deleteComment: (id: string) => write(['comments'], () => sb.from('comments').delete().eq('id', id)),
  }), [write, setForm, setPicker, sb])
}

function Signed({ session }: { session: Session | null }) {
  const { db, loaded, missing, error, setError, write } = useDb(session ? session.user.id : 'open')
  const [form, setForm] = useState<FormState>(null)
  const [picker, setPicker] = useState<string | null>(null)
  const [pwOpen, setPwOpen] = useState(false)
  const act = useActions(write, setForm, setPicker)
  const route = useRoute()
  const closeForm = useCallback(() => setForm(null), [])
  const projectId = route.startsWith('p/') ? route.slice(2) : null
  const focusReady = !missing.includes('focus_blocks')
  const view = route === 'board' ? 'board' : 'grid'

  return (
    <>
      <Header email={session?.user.email} onNew={act.create} onPassword={session ? () => setPwOpen(true) : undefined} />
      <FocusBar db={db} act={act} />
      {error && <p className="band err" role="alert">{error} <button type="button" className="ghost" onClick={() => setError('')}>Dismiss</button></p>}
      {projectId ? <ProjectPage db={db} id={projectId} loaded={loaded} act={act} focusReady={focusReady} />
        : route === 'focus' ? <FocusPage db={db} ready={focusReady} loaded={loaded} act={act} />
        : <Library db={db} loaded={loaded} view={view} act={act} />}
      <ProjectForm state={form} onClose={closeForm} onSave={f => act.saveProject(f, form)} />
      <PlaylistPicker db={db} projectId={picker} act={act} onClose={() => setPicker(null)} />
      {loaded && <Assistant db={db} projectId={projectId} act={act} />}
      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Set password">
        {pwOpen && <SetPassword onDone={() => setPwOpen(false)} />}
      </Modal>
    </>
  )
}

function Header({ email, onNew, onPassword }: { email?: string; onNew?: () => void; onPassword?: () => void }) {
  return (
    <header className="top band">
      <div className="in">
        <div>
          <h1><a href="#">Code Project Management</a></h1>
          <p>Every project, from idea to public.</p>
        </div>
        <div className="ctl">
          <ThemeToggle />
          {onNew && <button type="button" className="ghost light theme" onClick={() => { location.hash = 'focus' }}><Timer size={20} aria-hidden="true" /><span>Focus</span></button>}
          {onNew && <button type="button" className="pri" onClick={onNew}>+ New project</button>}
          {onPassword && <>
            <button type="button" className="ghost light" onClick={onPassword}>Set password</button>
            <button type="button" className="ghost light" title={email} onClick={() => supabase!.auth.signOut()}>Sign out</button>
          </>}
        </div>
      </div>
    </header>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  if (!configured) return <><Header /><Setup /></>
  if (!REQUIRE_LOGIN) return <Signed session={null} />
  if (session === undefined) return <Header />
  if (!session) return <><Header /><Login />{fromSetupScreen && <p className="band center-note"><button type="button" className="ghost" onClick={() => { clearConnection(); location.reload() }}>Change database connection</button></p>}</>
  return <Signed session={session} />
}
