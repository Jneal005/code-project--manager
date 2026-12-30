-- 0013: One owner. Makes it possible to lock the site to a single account.
--
-- On its own this file locks nothing. The site's "Lock this site" page runs it
-- and then calls site_lock.lock_to('<the account that just signed in>'), so the
-- lock can only go on after Google sign-in has worked once.
--
-- Being signed in is not enough: every check compares with the one owner id
-- stored here, so any other Google account sees nothing.
--
-- No project data is changed or deleted. Safe to run twice.
-- Locked out? In the Supabase SQL editor:  select site_lock.unlock();

create schema if not exists site_lock;
grant usage on schema site_lock to anon, authenticated;

-- One row at most. No link to auth.users: deleting that account must never
-- delete anything here. An unknown owner keeps the site closed, not open.
create table if not exists site_lock.owner (
  id boolean primary key default true check (id),
  user_id uuid not null
);
revoke all on site_lock.owner from public, anon, authenticated;

create or replace function site_lock.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select user_id = auth.uid() from site_lock.owner), false)
$$;

/* open: not locked yet. owner, other (signed in as someone else) or signed_out. The one thing a visitor may call. */
create or replace function public.site_access() returns text
language sql stable security definer set search_path = '' as $$
  select case when not exists (select from site_lock.owner) then 'open'
    when site_lock.is_owner() then 'owner'
    when auth.uid() is not null then 'other'
    else 'signed_out' end
$$;

/* Runs before every request to the data API, so tables and functions added later are covered too. */
create or replace function site_lock.gate() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and coalesce(current_setting('request.path', true), '') !~ '/rpc/site_access$'
     and not site_lock.is_owner() then
    raise insufficient_privilege using message = 'This site is private. Sign in as its owner.';
  end if;
end $$;

/* Puts the lock on everything that exists right now. Does nothing while the site is not locked. */
create or replace function site_lock.relock() returns void
language plpgsql set search_path = '' as $$
declare t text; f regprocedure;
begin
  if not exists (select from site_lock.owner) then return; end if;

  for t in select c.relname from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "open access" on public.%I', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('drop policy if exists "owner access" on public.%I', t);
    execute format('create policy "owner access" on public.%I for all to authenticated
                    using ((select site_lock.is_owner())) with check ((select site_lock.is_owner()))', t);
    -- Restrictive: still holds if an older setup script brings "open access" back.
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('create policy "owner only" on public.%I as restrictive for all to public
                    using ((select site_lock.is_owner())) with check ((select site_lock.is_owner()))', t);
    execute format('revoke all on public.%I from anon', t);
    -- Rows are the site's, not an account's. With user_id set, deleting the account in
    -- Supabase would delete every row with it (on delete cascade), so it stays empty.
    if exists (select from information_schema.columns c where c.table_schema = 'public' and c.table_name = t and c.column_name = 'user_id') then
      execute format('alter table public.%I alter column user_id drop not null, alter column user_id drop default', t);
      begin
        execute format('update public.%I set user_id = null where user_id is not null', t);
      exception when unique_violation then null; -- the same tag twice: leave both
      end;
    end if;
  end loop;

  for f in select p.oid::regprocedure from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname <> 'site_access' and p.prokind = 'f'
             and not exists (select from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('grant execute on function %s to authenticated', f);
    execute format('revoke execute on function %s from public, anon', f);
  end loop;

  alter role authenticator set pgrst.db_pre_request = 'site_lock.gate';
  notify pgrst, 'reload config';
  notify pgrst, 'reload schema';
end $$;

create or replace function site_lock.lock_to(p_user uuid) returns text
language plpgsql set search_path = '' as $$
begin
  if not exists (select from auth.identities where user_id = p_user and provider = 'google') then
    raise exception 'That account has not signed in with Google yet. Nothing was locked.';
  end if;
  insert into site_lock.owner (user_id) values (p_user) on conflict (id) do update set user_id = excluded.user_id;
  perform site_lock.relock();
  return 'Locked. Only you can use the site now.';
end $$;

/* Back to no login: anyone with the link can read and edit. */
create or replace function site_lock.unlock() returns text
language plpgsql set search_path = '' as $$
declare t text; f regprocedure;
begin
  delete from site_lock.owner where id;
  for t in select c.relname from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('drop policy if exists "owner access" on public.%I', t);
    execute format('drop policy if exists "open access" on public.%I', t);
    execute format('create policy "open access" on public.%I for all to anon, authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon', t);
  end loop;
  if to_regclass('public.daily_reminder') is not null then revoke insert, delete on public.daily_reminder from anon; end if;
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
             and not exists (select from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  alter role authenticator reset pgrst.db_pre_request;
  notify pgrst, 'reload config';
  notify pgrst, 'reload schema';
  return 'Unlocked. Anyone with the link can read and edit.';
end $$;

revoke all on all functions in schema site_lock from public;
grant execute on function site_lock.is_owner(), site_lock.gate() to anon, authenticated;
revoke all on function public.site_access() from public;
grant execute on function public.site_access() to anon, authenticated;

notify pgrst, 'reload schema';
