import lanes from '../../supabase/seed_2026-12-21_lanes.sql?raw'
import focus from '../../supabase/migrations/0004_focus_blocks.sql?raw'
import todos from '../../supabase/migrations/0005_todos.sql?raw'
import content from '../../supabase/seed_2026-12-22_content.sql?raw'

/** Everything the Priority, Focus and To-do pages need, as one paste. Every part is safe to run twice. */
export const setupSql = [lanes, focus, todos, content].join('\n')
