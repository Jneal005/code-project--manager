import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { clearConnection, configured, fromSetupScreen, supabase } from './lib/supabase'
import { useDb } from './lib/data'
import { LANES, type Db, type Idea, type Lane, type Project, type RoadmapItem, type Update } from './lib/types'
import { deleteEffects, hasLanes, laneLabel, today } from './lib/util'
import { hasTags } from './lib/tags'
import { askFrom, dueForSync, fetchRepo, prRow, syncText, type SyncCounts } from './lib/github'
import { TodayPage } from './components/Today'
import { CalendarPage } from './components/Calendar'
import { Library } from './components/Library'
import { ProjectPage } from './components/ProjectPage'
import { ProjectForm, type FormState, type ProjectFields } from './components/ProjectForm'
import { PlaylistPicker, type PickerState } from './components/PlaylistPicker'
import { LockPage, Login, Setup } from './components/Login'
import { Assistant } from './components/Assistant'
import { Header } from './components/Header'
import { PriorityPage } from './components/Priority'
import type { FocusBlock, Problem, Todo } from './lib/types'
import type { FocusFields } from './components/FocusForm'
import { FocusPage } from './components/Focus'
import { TodoPage, type TodoFields } from './components/Todos'
import { ProblemsPage, type ProblemFields } from './components/Problems'
import type { ProgressNote } from './lib/assistant'
import { noteBody } from './lib/checkin'
import { statusPatch } from './lib/problems'
import { FocusBar } from './components/FocusBar'
import { useAccess } from './lib/access'

export type Actions = ReturnType<typeof useActions>

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '')
  const [route, setRoute] = useState(read)
  useEffect(() => { const f = () => setRoute(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  // A tapped notification asks an open page to move (public/sw.js). Also pick up a newer version of that file.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.getRegistration('/sw.js').then(r => r?.update()).catch(() => {})
    const f = (e: MessageEvent) => { if (typeof e.data?.go === 'string') location.hash = e.data.go }
    navigator.serviceWorker.addEventListener('message', f)
    return () => navigator.serviceWorker.removeEventListener('message', f)
  }, [])
  return route
}

/** Keeps the lane playlists (Now, Next, ...) in step with each project's lane. */
async function syncLanePlaylist(projectId: string, from: Lane | null, to: Lane | null, position: number, db: Db) {
  const sb = supabase!
  const byName = (l: Lane) => db.playlists.find(x => x.name === laneLabel(l))
  if (from && byName(from)) await sb.from('playlist_projects').delete().eq('playlist_id', byName(from)!.id).eq('project_id', projectId)
  if (!to) return
  let pl = byName(to)?.id
  if (!pl) {
    const { data } = await sb.from('playlists').insert({ name: laneLabel(to), description: 'Priority lane: ' + LANES.find(l => l.key === to)!.label }).select('id').single()
    pl = data?.id
  }
  if (pl) await sb.from('playlist_projects').upsert({ playlist_id: pl, project_id: projectId, position })
}

function useActions(write: ReturnType<typeof useDb>['write'], reload: ReturnType<typeof useDb>['reload'], setForm: (f: FormState) => void, setPicker: (p: PickerState) => void) {
  const sb = supabase!
  const now = () => new Date().toISOString()
  return useMemo(() => {
    /** Reads the repo, then saves everything new in one step (github_apply in migration 0012). */
    const pull = async (p: Project, repo: string, since: string | null, beforeSave?: (repo: string) => PromiseLike<{ error: { message: string } | null }>) => {
      const { data, error } = await fetchRepo(repo, since)
      if (!data) return { ok: false, text: error }
      if (beforeSave && !await write([], () => beforeSave(data.repo))) return { ok: false, text: 'The link was not saved. Try again.' }
      let counts: SyncCounts | null = null
      const ok = await write(['projects', 'updates', 'roadmap_items', 'problems', 'github_items'], async () => {
        const res = await sb.rpc('github_apply', { p_project: p.id, p_repo: beforeSave ? data.repo : repo, p_repo_id: data.repo_id, p_pushed_at: data.pushed_at, p_prs: data.prs.map(prRow), p_issues: data.issues })
        counts = res.data as SyncCounts | null
        return res
      })
      return ok && counts ? { ok: true, text: syncText(counts) } : { ok: false, text: 'GitHub answered, but saving it failed. Try again.' }
    }
    return {
    syncGitHub: (p: Project) => pull(p, p.github_repo!, askFrom(p)),
    /** The link is saved only once GitHub has answered for that repo. */
    linkGitHub: (p: Project, repo: string, since: string) => pull(p, repo, since, full =>
      sb.from('projects').update({ github_repo: full, github_since: since, github_synced_at: null, github_pushed_at: null }).eq('id', p.id)),
    unlinkGitHub: (id: string) => write(['projects'], () => sb.from('projects')
      .update({ github_repo: null, github_since: null, github_synced_at: null, github_pushed_at: null }).eq('id', id)),
    go: (h: string) => { location.hash = h },
    open: (id: string) => { location.hash = 'p/' + id },
    create: () => setForm({}),
    edit: (project: Project) => setForm({ project }),
    promote: (i: Idea) => setForm({ ideaId: i.id, ideaText: i.text }),
    /** The Playlists window: for one project, or (no id) to manage the playlists themselves. */
    playlists: (projectId?: string) => setPicker({ projectId }),
    askDeletePlaylist: (deleteId: string) => setPicker({ deleteId }),
    /** touch=false leaves "last updated" alone (a like is not work on the project). */
    update: (id: string, patch: Partial<Project>, touch = true) =>
      write(['projects'], () => sb.from('projects').update(touch ? { ...patch, updated_at: now() } : patch).eq('id', id)),
    saveProject: async (form: ProjectFields, state: FormState, db: Db) => {
      const lanes = hasLanes(db)
      const { lane, focus_role, key_features, status_note, notes, tags, summary, ...rest } = form
      const base = hasTags(db) ? { ...rest, tags, summary } : rest
      const old = state?.project
      const moved = lanes && (old?.lane ?? null) !== lane
      const f: Record<string, unknown> = lanes ? { ...base, lane, focus_role, key_features, status_note, notes } : { ...base }
      // Moving lanes: go to the end of the new lane. J chose this move, so it is no longer a suggestion.
      if (moved) Object.assign(f, {
        lane_position: lane ? Math.max(0, ...db.projects.filter(p => p.lane === lane && p.id !== old?.id).map(p => p.lane_position ?? 0)) + 1 : null,
        lane_suggested: false,
      })
      let id = old?.id
      if (old) { if (!await write(['projects'], () => sb.from('projects').update({ ...f, updated_at: now() }).eq('id', old.id))) return false }
      else {
        const { data, error } = await sb.from('projects').insert(f).select('id').single()
        if (error) return write([], async () => ({ error }))
        id = data.id as string
        if (state?.ideaId) await write(['ideas'], () => sb.from('ideas').update({ promoted_project_id: id }).eq('id', state.ideaId!))
        await write(['projects'], async () => ({ error: null }))
      }
      if (moved && id) await syncLanePlaylist(id, old?.lane ?? null, lane, (f.lane_position as number | null) ?? 0, db)
      return true
    },
    /** Permanent. The database removes the project's own rows and unlinks its to-dos, reminders and idea.
     *  Comments have no such link, so they are cleared here, after the project is gone: a failure never loses them. */
    deleteProject: async (id: string, db: Db) => {
      if (!await write([], () => sb.from('projects').delete().eq('id', id))) return false
      if (location.hash.replace(/^#\/?/, '') === 'p/' + id) location.hash = 'library'
      const parents = [id, ...db.problems.filter(p => p.project_id === id).map(p => p.id)]
      await write([], () => sb.from('comments').delete().in('parent_id', parents))
      // Not `write`: that would clear an error from the line above.
      await reload(['projects', 'playlist_projects', 'ideas', 'comments', 'updates', 'roadmap_items', 'problems', 'reminders', 'focus_blocks', 'todos'])
      return true
    },
    /** Priority page: move a project to the end of another lane (or out of all lanes). */
    moveLane: async (p: Project, lane: Lane | null, db: Db) => {
      const lane_position = lane ? Math.max(0, ...db.projects.filter(x => x.lane === lane && x.id !== p.id).map(x => x.lane_position ?? 0)) + 1 : null
      const ok = await write([], () => sb.from('projects').update({ lane, lane_position, lane_suggested: false, updated_at: now() }).eq('id', p.id))
      if (ok) await syncLanePlaylist(p.id, p.lane ?? null, lane, lane_position ?? 0, db)
      return write(['projects', 'playlists', 'playlist_projects'], async () => ({ error: null }))
    },
    /** Priority page: save a lane's new order. J set it, so the whole lane stops being "suggested". */
    reorderLane: async (lane: Lane, ids: string[], db: Db) => {
      const pl = db.playlists.find(x => x.name === laneLabel(lane))
      for (const [i, id] of ids.entries()) {
        if (!await write([], () => sb.from('projects').update({ lane_position: i + 1, lane_suggested: false }).eq('id', id))) break
        if (pl) await sb.from('playlist_projects').update({ position: i + 1 }).eq('playlist_id', pl.id).eq('project_id', id)
      }
      return write(['projects', 'playlist_projects'], async () => ({ error: null }))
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
    /** Saves a check-in's progress note as a dated update, then the "where I left off" note if J said where they stopped. */
    saveNote: async (id: string, n: ProgressNote, p: Project) => {
      const ok = await write(['updates'], () => sb.from('updates').insert({ id, project_id: p.id, date: today(), version: '', title: n.title, body: noteBody(n, p.where_left_off) }))
      if (!ok) return false
      const patch = { ...(n.left_off ? { where_left_off: n.left_off } : {}), updated_at: now() }
      if (await write(['projects'], () => sb.from('projects').update(patch).eq('id', p.id))) return true
      // All or nothing, so trying again can't leave two copies.
      await sb.from('updates').delete().eq('id', id)
      await reload(['updates'])
      return false
    },
    /** The old "where I left off" comes back only if nobody changed it since. */
    undoNote: async (id: string, n: ProgressNote, before: string) => {
      if (n.left_off && !await write(['projects'], () => sb.from('projects').update({ where_left_off: before }).eq('id', n.project_id).eq('where_left_off', n.left_off))) return false
      return write(['updates'], () => sb.from('updates').delete().eq('id', id))
    },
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
    addTodo: (f: TodoFields) => write(['todos'], () => sb.from('todos').insert(f)),
    updateTodo: (id: string, f: TodoFields) => write(['todos'], () => sb.from('todos').update(f).eq('id', id)),
    /** Finishing a linked to-do counts as work on its project. */
    checkTodo: async (t: Todo, done: boolean) => {
      const ok = await write(['todos'], () => sb.from('todos').update({ done_at: done ? now() : null }).eq('id', t.id))
      if (ok && done && t.project_id) await write(['projects'], () => sb.from('projects').update({ updated_at: now() }).eq('id', t.project_id!))
      return ok
    },
    deleteTodo: (id: string) => write(['todos'], () => sb.from('todos').delete().eq('id', id)),
    /** Moves it, so the same task never sits in both lists. The step is saved before the to-do is removed. */
    todoToRoadmap: async (t: Todo, project_id: string, db: Db) => {
      const position = Math.max(-1, ...db.roadmap_items.filter(r => r.project_id === project_id).map(r => r.position)) + 1
      const ok = await write(['roadmap_items'], () => sb.from('roadmap_items').insert({ project_id, title: t.title, due_date: t.due_date, is_milestone: false, priority: 2, position }))
      return ok && write(['todos'], () => sb.from('todos').delete().eq('id', t.id))
    },
    /** Reusable tags. Projects keep their own copy of a tag's name, so removing one here changes no project. */
    saveTag: (name: string) => write(['tags'], () => sb.from('tags').insert({ name })),
    deleteTag: (name: string) => write(['tags'], () => sb.from('tags').delete().eq('name', name)),
    addComment: (parent_id: string, body: string, parent_type: 'project' | 'problem' = 'project') => write(['comments'], () => sb.from('comments').insert({ parent_type, parent_id, body })),
    /** Details become the first comment. If only that part fails, the problem is still saved and the error shows. */
    addProblem: async (f: ProblemFields, details: string) => {
      const { data, error } = await sb.from('problems').insert(f).select('id').single()
      if (error) return write([], async () => ({ error }))
      const commented = details ? await sb.from('comments').insert({ parent_type: 'problem', parent_id: data.id, body: details }) : { error: null }
      await reload(['problems', 'comments'])
      await write([], async () => commented)
      return true
    },
    updateProblem: (id: string, patch: Partial<Problem>) => write(['problems'], () => sb.from('problems').update(patch).eq('id', id)),
    /** Solving a problem counts as work on its project. */
    setProblemStatus: async (p: Problem, status: Problem['status'], solution = p.solution) => {
      const ok = await write(['problems'], () => sb.from('problems').update({ ...statusPatch(p, status, now()), solution }).eq('id', p.id))
      if (ok && status === 'solved') await write(['projects'], () => sb.from('projects').update({ updated_at: now() }).eq('id', p.project_id))
      return ok
    },
    /** Its comments go after it, so a failure never loses them (see deleteProject). */
    deleteProblem: async (id: string) => await write(['problems'], () => sb.from('problems').delete().eq('id', id))
      && write(['comments'], () => sb.from('comments').delete().eq('parent_type', 'problem').eq('parent_id', id)),
    addRoadmap: async (r: Omit<RoadmapItem, 'id' | 'status'> & { id?: string }) => {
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
    refresh: (tables: Parameters<typeof write>[0]) => write(tables, async () => ({ error: null })),
    deleteComment: (id: string) => write(['comments'], () => sb.from('comments').delete().eq('id', id)),
  }}, [write, reload, setForm, setPicker, sb])
}

/** Any other address opens Home. */
const PAGES = ['library', 'board', 'priority', 'focus', 'todo', 'problems', 'today']

function Signed({ session, locked }: { session: Session | null; locked: boolean }) {
  const { db, loaded, missing, error, setError, write, reload } = useDb(session ? session.user.id : 'open')
  const [form, setForm] = useState<FormState>(null)
  const [picker, setPicker] = useState<PickerState>(null)
  const act = useActions(write, reload, setForm, setPicker)
  const route = useRoute()
  const closeForm = useCallback(() => setForm(null), [])
  const projectId = route.startsWith('p/') ? route.slice(2) : null
  const checkin = route.startsWith('checkin/') ? route : null
  const calendar = route === 'calendar' || route.startsWith('calendar/')
  const home = !projectId && !calendar && !PAGES.includes(route)
  const tagList = {
    names: db.tags.map(t => t.name).sort((a, b) => a.localeCompare(b)),
    save: act.saveTag,
    remove: act.deleteTag,
  }
  // Once per visit, check the linked repos that weren't checked lately, one at a time.
  const synced = useRef(false)
  useEffect(() => {
    if (!loaded || synced.current) return
    synced.current = true
    const due = dueForSync(db)
    void (async () => { for (const p of due) if (!(await act.syncGitHub(p)).ok) console.warn('GitHub sync failed for', p.name) })()
  }, [loaded, db, act])
  const focusReady = !missing.includes('focus_blocks')

  return (
    <>
      <Header route={checkin ? '' : calendar ? 'calendar' : route} projects={db.projects} email={session?.user.email} onNew={act.create} locked={locked} />
      <FocusBar db={db} act={act} />
      {error && <p className="band err" role="alert">{error} <button type="button" className="ghost" onClick={() => setError('')}>Dismiss</button></p>}
      {projectId ? <ProjectPage db={db} id={projectId} loaded={loaded} act={act} focusReady={focusReady} />
        : route === 'priority' ? <PriorityPage db={db} loaded={loaded} act={act} />
        : route === 'focus' ? <FocusPage db={db} ready={focusReady} todosReady={!missing.includes('todos')} loaded={loaded} act={act} />
        : route === 'todo' ? <TodoPage db={db} ready={!missing.includes('todos')} loaded={loaded} act={act} />
        : route === 'problems' ? <ProblemsPage db={db} loaded={loaded} act={act} />
        : calendar ? <CalendarPage db={db} day={route.split('/')[1]} loaded={loaded} focusReady={focusReady} todosReady={!missing.includes('todos')} act={act} />
        : route === 'library' || route === 'board' ? <Library db={db} loaded={loaded} view={route === 'board' ? 'board' : 'grid'} act={act} />
        : route === 'today' ? <TodayPage db={db} loaded={loaded} focusReady={focusReady} todosReady={!missing.includes('todos')} act={act} />
        : null}
      <ProjectForm state={form} lanes={hasLanes(db)} tags={hasTags(db) ? tagList : null} onClose={closeForm}
        effects={loaded && form?.project ? deleteEffects(db, form.project.id) : null}
        onDelete={p => act.deleteProject(p.id, db)} onArchive={p => act.update(p.id, { archived: true })} onSave={async f => {
        const ok = await act.saveProject(f, form, db)
        if (ok) await act.refresh(['playlists', 'playlist_projects'])
        return ok
      }} />
      <PlaylistPicker db={db} state={picker} act={act} onClose={() => setPicker(null)} />
      {/* One chat for the whole site: the page itself on Home, a floating panel elsewhere. */}
      {(loaded || home) && <Assistant db={db} loaded={loaded} home={home} projectId={projectId} checkin={checkin} act={act} />}
    </>
  )
}

export default function App() {
  const { session, access, error, notice, setNotice, check } = useAccess()
  const route = useRoute()
  if (!configured) return <><Header /><Setup /></>
  const note = notice && <p className="band err" role="alert">{notice} <button type="button" className="ghost" onClick={() => setNotice('')}>Dismiss</button></p>
  if (error && !access) return <><Header /><p className="band err" role="alert">{error} <button type="button" className="ghost" onClick={() => void check()}>Try again</button></p></>
  if (session === undefined || !access) return <Header />
  if (access === 'open' && route === 'lock') return <><Header />{note}<LockPage session={session} recheck={check} /></>
  if (access === 'signed_out' || access === 'other') return <><Header />{note}<Login session={access === 'other' ? session : null} />{fromSetupScreen && <p className="band center-note"><button type="button" className="ghost" onClick={() => { clearConnection(); location.reload() }}>Change database connection</button></p>}</>
  return <>{note}<Signed session={session} locked={access === 'owner'} /></>
}
