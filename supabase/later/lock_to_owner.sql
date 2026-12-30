-- Lock to owner (run only when you want the login back).
-- Gives every row to the first user account, then removes open access so
-- only signed-in owners see their own rows again. Then set REQUIRE_LOGIN = true
-- in src/lib/config.ts and redeploy.

do $$
declare t text; owner uuid := (select id from auth.users order by created_at limit 1);
begin
  if owner is null then raise exception 'Create your user first (Authentication > Users > Add user).'; end if;
  foreach t in array array['projects','playlists','playlist_projects','ideas','comments',
                           'updates','roadmap_items','problems','reminders','focus_blocks','todos','tags','github_items'] loop
    continue when to_regclass('public.' || t) is null; -- a feature that was never set up
    execute format('update public.%I set user_id = %L where user_id is null', t, owner);
    execute format('alter table public.%I alter column user_id set not null', t);
    execute format('drop policy if exists "open access" on public.%I', t);
    execute format('revoke insert, update, delete on public.%I from anon', t);
  end loop;
end $$;

-- Push notifications: only signed-in owners may add or remove a device.
do $$
begin
  if to_regprocedure('public.push_status(text)') is not null then
    revoke execute on function public.push_status(text), public.push_on(text, text, text),
      public.push_off(text), public.push_test(text) from anon;
  end if;
  if to_regprocedure('public.telegram_status()') is not null then
    revoke execute on function public.telegram_status(), public.telegram_test() from anon;
  end if;
  if to_regclass('public.daily_reminder') is not null then
    revoke all on public.daily_reminder from anon;
    revoke execute on function public.daily_test() from anon;
  end if;
end $$;
