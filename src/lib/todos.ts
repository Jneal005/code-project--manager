import type { Todo } from './types'

/** Soonest due first, undated last, then oldest first. */
const byDue = (a: Todo, b: Todo) =>
  (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.created_at.localeCompare(b.created_at)

export const openTodos = (todos: Todo[]) => todos.filter(t => !t.done_at).sort(byDue)

/** Splits the list for the To-do page. `today` is a local YYYY-MM-DD date. */
export function groupTodos(todos: Todo[], today: string) {
  const open = openTodos(todos)
  return {
    overdue: open.filter(t => t.due_date && t.due_date < today),
    today: open.filter(t => t.due_date === today),
    upcoming: open.filter(t => t.due_date && t.due_date > today),
    undated: open.filter(t => !t.due_date),
    done: todos.filter(t => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)),
  }
}
