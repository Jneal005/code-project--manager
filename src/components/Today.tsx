import { Play } from 'lucide-react'
import type { Actions } from '../App'
import type { Db, FocusBlock, Project } from '../lib/types'
import { blockState, end, span, start } from '../lib/focus'
import { dayLine, todayTodos, nowProjects, todayBlocks } from '../lib/day'
import { nextStep } from '../lib/roadmap'
import { hasLanes, plural, roleLabel, stageLabel, stats, today } from '../lib/util'
import { useNow } from '../lib/useNow'
import { Block, useEditor } from './Focus'
import { HealthTag } from './HealthTag'
import { TodoRow } from './Todos'
import './today.css'

/** Today at a glance, linked from Home: focus blocks, the Now projects and the to-dos that are due. */
export function TodayPage({ db, loaded, focusReady, todosReady, act }: { db: Db; loaded: boolean; focusReady: boolean; todosReady: boolean; act: Actions }) {
  const now = useNow()
  const { setDraft, modal } = useEditor(db, act)
  const blocks = todayBlocks(db.focus_blocks, now)
  const left = blocks.filter(b => ['live', 'upcoming'].includes(blockState(b, now)))
  const leftMs = left.reduce((n, b) => n + end(b) - Math.max(now, start(b)), 0)
  const todos = todayTodos(db.todos, today())
  const projects = nowProjects(db.projects)

  return (
    <main className="home">
      <section className="band zone">
        <div className="in">
          <div className="hm-top">
            <div>
              <h2>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
              <p className="hm-sum">{!loaded ? 'Loading your day…' : [
                focusReady && (left.length ? `${span(leftMs)} of focus time left today` : 'No focus time left today'),
                todosReady && (todos.due.length ? `${plural(todos.due.length, 'to-do')} due` : 'no to-dos due'),
              ].filter(Boolean).join(', ')}</p>
            </div>
            {loaded && focusReady && <div className="row">
              <button type="button" className="pri" onClick={() => setDraft({})}>+ Plan a block</button>
              <button type="button" onClick={() => setDraft({ startNow: true })}>Start now</button>
            </div>}
          </div>
          {loaded && focusReady && <DayLine blocks={blocks} now={now} db={db} />}
        </div>
      </section>

      {loaded && <div className="band"><div className="in hm-body">
        <section aria-labelledby="hm-now">
          <div className="hm-h"><h3 id="hm-now">Working on now</h3><a href="#priority">Priority list</a></div>
          {projects.length ? <ul className="hm-cards">{projects.map(p =>
            <NowCard key={p.id} p={p} db={db} onStart={focusReady ? () => setDraft({ projectId: p.id, startNow: true }) : undefined} />)}</ul>
            : <p className="muted">{hasLanes(db) ? 'No projects in your Now lane. Move one there from the priority list.' : 'Set up your lanes on the priority list to see your current projects here.'}</p>}
        </section>

        <div className="hm-cols">
          <section aria-labelledby="hm-focus">
            <div className="hm-h"><h3 id="hm-focus">Focus today</h3><a href="#focus">{focusReady ? 'All focus blocks' : 'Set up focus blocks'}</a></div>
            {blocks.length ? <ul className="fblocks">{blocks.map(b => <Block key={b.id} b={b} db={db} now={now} act={act} onEdit={() => setDraft({ block: b })} onReschedule={() => setDraft({ block: b, reschedule: true })} />)}</ul>
              : <p className="muted">{focusReady ? 'Nothing planned today. Plan a block to set time aside for a project.' : 'Focus blocks are not set up yet.'}</p>}
          </section>
          <section aria-labelledby="hm-todo">
            <div className="hm-h"><h3 id="hm-todo">{todos.due.length || !todos.open ? 'To-dos due' : 'Next to-dos'}</h3>
              <a href="#todo">{!todosReady ? 'Set up to-dos' : todos.open > todos.items.length ? `All ${todos.open} to-dos` : 'To-do list'}</a></div>
            {todos.items.length ? <ul className="steps">{todos.items.map(t => <TodoRow key={t.id} t={t} db={db} act={act} compact />)}</ul>
              : <p className="muted">{todosReady ? 'Nothing left on your list.' : 'The to-do list is not set up yet.'}</p>}
          </section>
        </div>
      </div></div>}
      {modal}
    </main>
  )
}

/** Today from morning to midnight. The drop marks the current time. */
function DayLine({ blocks, now, db }: { blocks: FocusBlock[]; now: number; db: Db }) {
  const line = dayLine(blocks, now)
  const name = (b: FocusBlock) => db.projects.find(p => p.id === b.project_id)?.name ?? 'Project'
  const hour = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric' })
  return (
    <div className="hm-day" role="img" aria-label={`Today's timeline with ${plural(blocks.length, 'focus block')}. The blocks are listed under Focus today.`}>
      <div className="hm-track">
        {line.bars.map(({ block: b, left, width }) => (
          <i key={b.id} className={blockState(b, now)} title={name(b)} style={{ left: left + '%', width: width + '%' }} />
        ))}
        <svg className="hm-drop" viewBox="16 23 12 15" style={{ left: line.now + '%' }}>
          <path d="M22 24C24 28 26.5 30 26.5 33A4.5 4.5 0 0 1 17.5 33C17.5 30 20 28 22 24Z" />
        </svg>
      </div>
      <div className="hm-ticks">{line.ticks.map(t => <span key={t.at} style={{ left: t.left + '%' }}>{hour(t.at)}</span>)}</div>
    </div>
  )
}

function NowCard({ p, db, onStart }: { p: Project; db: Db; onStart?: () => void }) {
  const s = stats(db, p)
  const nx = nextStep(db.roadmap_items.filter(r => r.project_id === p.id))
  return (
    <li className={'hm-card' + (p.focus_role === 'main' ? ' main' : '')}>
      <p className="hm-role">{p.focus_role ? `${roleLabel(p.focus_role)} project, ` : ''}{stageLabel(p.stage)} <HealthTag db={db} p={p} /></p>
      <h4><a href={'#p/' + p.id}>{p.name}</a></h4>
      <p className="hm-next">{nx ? <><b>Next:</b> {nx.item.title}</> : <a href={'#p/' + p.id}>Add a next step</a>}</p>
      {p.where_left_off && <p className="hm-next"><b>Left off:</b> {p.where_left_off}</p>}
      <div className="hm-foot">
        {s.total ? <div className="prog"><div className="track" aria-hidden="true"><i style={{ width: s.pct + '%' }} /></div><span>{s.pct}%</span></div>
          : <span className="hm-none">{s.measured ? '0%, no milestones yet' : 'Progress not set yet'}</span>}
        {onStart && <button type="button" aria-label={`Start focusing on ${p.name}`} onClick={onStart}><Play size={16} aria-hidden="true" />Focus</button>}
      </div>
    </li>
  )
}
