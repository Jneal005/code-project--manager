import lanes from '../../supabase/seed_2026-12-21_lanes.sql?raw'
import cards from '../../supabase/migrations/0009_tags_and_summary.sql?raw'
import focus from '../../supabase/migrations/0004_focus_blocks.sql?raw'
import todos from '../../supabase/migrations/0005_todos.sql?raw'
import push from '../../supabase/migrations/0006_push.sql?raw'
import telegram from '../../supabase/migrations/0007_telegram.sql?raw'
import early from '../../supabase/migrations/0008_early_alert.sql?raw'
import daily from '../../supabase/migrations/0010_daily_reminder.sql?raw'
import checkins from '../../supabase/migrations/0011_project_checkins.sql?raw'
import github from '../../supabase/migrations/0012_github_sync.sql?raw'
import lock from '../../supabase/migrations/0013_owner_lock.sql?raw'
import content from '../../supabase/seed_2026-12-22_content.sql?raw'

/** Older files open what they create to everyone. On a locked site this puts the lock back. */
const relock = `do $$ begin
  if to_regprocedure('site_lock.relock()') is not null then perform site_lock.relock(); end if;
end $$;`

/** Locks the site to one account, all or nothing. The GitHub sync's table goes first, so it exists by the time everything is locked. */
export const lockSql = (userId: string) => ['begin;', github, lock, `select site_lock.lock_to('${userId}');`, 'commit;'].join('\n')

/**
 * Everything the Priority, Focus and To-do pages and notifications still need, as one paste.
 * The lanes seed is left out once lanes are loaded: running it again would
 * bring back lane playlists that J has deleted.
 * Push goes last: it needs two database extensions, and a problem there must not hold back the rest.
 */
export const setupSql = (lanesReady: boolean) => [...(lanesReady ? [] : [lanes]), cards, focus, todos, github, content, push, telegram, early, daily, checkins, relock].join('\n')

/** Just the notifications part, for a database that already has the rest. */
export const pushSql = [push, telegram, early, daily, checkins, relock].join('\n')

/** Early alerts and the daily reminder, for a database where notifications already work. */
export const remindersSql = [early, daily, checkins, relock].join('\n')
