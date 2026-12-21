-- 0002: No login for now (J's choice, 2026-12-21).
-- Anyone with the site link can read and edit. Nothing is deleted or reset:
-- existing rows keep their user_id, and new rows get user_id = null.
--
-- To turn the lock back on later, run 0003_lock_to_owner.sql (kept in
-- supabase/later/) after signing in once.

do $$
declare t text;
begin
  foreach t in array array['projects','playlists','playlist_projects','ideas','comments',
                           'updates','roadmap_items','problems','reminders'] loop
    execute format('alter table public.%I alter column user_id drop not null', t);
    execute format('drop policy if exists "open access" on public.%I', t);
    execute format('create policy "open access" on public.%I for all to anon, authenticated
                    using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon', t);
  end loop;
end $$;
