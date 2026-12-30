import type { Project, RoadmapItem } from './types'
import type { ChatMessage, ProgressNote, StepChange } from './assistant'
import { nextStep } from './roadmap'
import { fmtDate, toDate } from './util'

/** "checkin/<project id>/<number>", the address a check-in notification opens. The number tells check-ins apart. */
export const checkinProject = (route: string | null) => route ? route.split('/')[1] || null : null

/** What the notification asked, now as the chat's first message. The words match push.next_checkin() in migration 0011. */
export function checkinQuestion(project: Project, items: RoadmapItem[], now = new Date()) {
  const step = nextStep(items.filter(i => i.project_id === project.id), now)?.item
  return `How much have you gotten done for ${project.name}?\n`
    + (!step ? 'It has no next step yet.' : step.status === 'doing' ? `In progress: ${step.title}` : `Next up: ${step.title}`)
    + '\nAre you adding anything else?'
}

/** Quick answers under the question. */
export const checkinAnswers = (project: Project, items: RoadmapItem[], now = new Date()) => {
  const step = nextStep(items.filter(i => i.project_id === project.id), now)?.item
  return [...(step ? [`I finished "${step.title}"`] : []), 'Help me plan the next steps', 'Nothing new today']
}

/** The history row for a progress note. A "where I left off" note it replaces is kept in the text, so it is never lost. */
export const noteBody = (n: ProgressNote, before: string) =>
  [n.details, n.left_off && before.trim() && before.trim() !== n.left_off ? `Left off before this: ${before.trim()}` : ''].filter(Boolean).join('\n\n')

/** Switching projects puts two of the app's messages in a row. The AI needs the roles to alternate, so they are joined. */
export const joinTurns = (list: ChatMessage[]) => list.reduce<ChatMessage[]>((out, m) => {
  const last = out[out.length - 1]
  return last?.role === m.role ? [...out.slice(0, -1), { role: m.role, content: last.content + '\n\n' + m.content }] : [...out, m]
}, [])

/** What to save for a change, and the values it replaces, so it can be undone. */
export function changePatch(step: RoadmapItem, c: StepChange) {
  const patch: Partial<RoadmapItem> = {}
  if (c.status) patch.status = c.status
  if (c.due_date !== null) patch.due_date = c.due_date || null
  if (c.is_milestone !== null) patch.is_milestone = c.is_milestone
  const before = Object.fromEntries(Object.keys(patch).map(k => [k, step[k as keyof RoadmapItem]])) as Partial<RoadmapItem>
  return { patch, before }
}

/** "Mark as done · due Jan 9" */
export const changeLabel = (c: StepChange) => [
  c.status && { done: 'Mark as done', doing: 'Mark as in progress', todo: 'Move back to to do' }[c.status],
  c.due_date ? `Due ${fmtDate(toDate(c.due_date))}` : c.due_date === '' && 'Remove the deadline',
  c.is_milestone !== null && (c.is_milestone ? 'Make it a milestone' : 'Make it a normal step'),
].filter(Boolean).join(' · ')
