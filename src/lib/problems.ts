import type { Problem, Severity } from './types'

export const SEVERITIES: { key: Severity; label: string }[] = [
  { key: 'critical', label: 'Critical' }, { key: 'high', label: 'High' },
  { key: 'medium', label: 'Medium' }, { key: 'low', label: 'Low' },
]
export const STATUSES: { key: Problem['status']; label: string }[] = [
  { key: 'open', label: 'Open' }, { key: 'investigating', label: 'Investigating' }, { key: 'solved', label: 'Solved' },
]
export const severityLabel = (k: Severity) => SEVERITIES.find(s => s.key === k)?.label ?? k

const rank = (p: Problem) => SEVERITIES.findIndex(s => s.key === p.severity)
/** Worst first, then the one that has waited longest. */
const byUrgency = (a: Problem, b: Problem) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at)

export function groupProblems(problems: Problem[]) {
  return {
    investigating: problems.filter(p => p.status === 'investigating').sort(byUrgency),
    open: problems.filter(p => p.status === 'open').sort(byUrgency),
    solved: problems.filter(p => p.status === 'solved').sort((a, b) => (b.solved_at ?? b.created_at).localeCompare(a.solved_at ?? a.created_at)),
  }
}

/** What to save when the status changes. A recorded solution always stays, even if the problem comes back. */
export function statusPatch(p: Problem, status: Problem['status'], now: string): Partial<Problem> {
  if (status === p.status) return {}
  return { status, solved_at: status === 'solved' ? now : null }
}
