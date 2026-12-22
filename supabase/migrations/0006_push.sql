-- 0006: Push notifications for focus blocks, sent even when the site is closed.
-- Once a minute the database looks for blocks that are starting or running out,
-- and asks the site's /api/push function to deliver a notification to each
-- device that turned them on.
--
-- Only adds things. Nothing existing is changed. Safe to run twice.
-- Needs 0004 (focus_blocks). Runs on Supabase's free plan.
--
-- The private signing key is created by the server and kept in the "push"
-- schema, which the website and its public key cannot read.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

create schema if not exists push;
revoke all on schema push from public;

create table if not exists push.config (
  id boolean primary key default true check (id), -- one row only
  site_url text not null,
  public_key text,
  private_key text,
  key_request bigint,       -- the pg_net request that is fetching the keys
  key_requested_at timestamptz
);
insert into push.config (site_url) values ('https://code-project-manager.vercel.app') on conflict do nothing;

create table if not exists push.devices (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  tested_at timestamptz
);

-- What was already announced, so nothing is sent twice. Moving a block to a
-- new time makes a new row, so the new time is announced too.
create table if not exists push.sent (
  block_id uuid not null references public.focus_blocks on delete cascade,
  kind text not null check (kind in ('start','end')),
  at timestamptz not null,
  primary key (block_id, kind, at)
);

-- Deliveries waiting for an answer, so a failed one can be tried again.
create table if not exists push.requests (
  id bigint primary key,
  targets text[] not null,
  note jsonb not null,
  expires timestamptz not null,
  tries int not null,
  created_at timestamptz not null default now()
);

/* Gets the signing keys from the server the first time. Returns the public one, or null while waiting. */
create or replace function push.ensure_key() returns text
language plpgsql security definer set search_path = '' as $$
declare c push.config; r record; k jsonb;
begin
  select * into c from push.config;
  if c.public_key is not null then return c.public_key; end if;
  select * into c from push.config for update;
  if c.public_key is not null then return c.public_key; end if;

  select status_code, content into r from net._http_response where id = c.key_request;
  if r.status_code = 200 then
    begin k := r.content::jsonb; exception when others then k := null; end;
    if k->>'publicKey' is not null and k->>'privateKey' is not null then
      update push.config set public_key = k->>'publicKey', private_key = k->>'privateKey', key_request = null
        where id; -- Supabase refuses an update without a where
      delete from net._http_response where id = c.key_request; -- don't leave a copy of the key behind
      return k->>'publicKey';
    end if;
  end if;
  if c.key_requested_at is null or c.key_requested_at < now() - interval '30 seconds' then
    update push.config set key_requested_at = now(), key_request = net.http_post(
      url := c.site_url || '/api/push', body := '{"action":"keys"}'::jsonb, timeout_milliseconds := 20000) where id;
  end if;
  return null;
end $$;

/* Asks the server to deliver one notification to some devices. */
create or replace function push.deliver(p_targets text[], p_note jsonb, p_expires timestamptz, p_tries int) returns void
language plpgsql security definer set search_path = '' as $$
declare c push.config; d jsonb;
begin
  select * into c from push.config;
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth)))
    into d from push.devices where endpoint = any (p_targets);
  if d is null or c.private_key is null then return; end if;
  insert into push.requests (id, targets, note, expires, tries) values (
    net.http_post(url := c.site_url || '/api/push', timeout_milliseconds := 20000, body := jsonb_build_object(
      'action', 'send', 'subject', c.site_url, 'publicKey', c.public_key, 'privateKey', c.private_key,
      'ttl', greatest(60, extract(epoch from p_expires - now())::int), 'devices', d, 'note', p_note)),
    p_targets, p_note, p_expires, p_tries);
end $$;

/* Runs every minute. */
create or replace function push.tick() returns void
language plpgsql security definer set search_path = '' as $$
declare q record; b record; a jsonb; again text[]; everyone text[];
begin
  if push.ensure_key() is null then return; end if;

  -- 1. Read the answers to earlier deliveries: forget devices that are gone, retry failures.
  for q in select r.*, h.id as answered, h.status_code, h.content
           from push.requests r left join net._http_response h on h.id = r.id loop
    if q.answered is null and q.created_at > now() - interval '5 minutes' then continue; end if;
    delete from push.requests where id = q.id;
    continue when q.answered is null;
    again := q.targets;
    if q.status_code = 200 then
      begin
        a := q.content::jsonb;
        delete from push.devices where endpoint in (select jsonb_array_elements_text(a->'gone'));
        again := array(select jsonb_array_elements_text(a->'failed'));
      exception when others then null; -- not an answer we understand: treat it as failed
      end;
    end if;
    if cardinality(again) > 0 and q.tries < 3 and q.expires > now() then
      perform push.deliver(again, q.note, q.expires, q.tries + 1);
    end if;
  end loop;

  -- 2. Announce blocks that just started or just ran out. After 10 minutes it is too late to be useful.
  select array_agg(endpoint) into everyone from push.devices;
  if everyone is null then return; end if;
  for b in
    with due as (
      select id, 'start' as kind, starts_at as at from public.focus_blocks
        where status = 'planned' and starts_at <= now() and starts_at > now() - interval '10 minutes' and ends_at > now()
      union all
      select id, 'end', ends_at from public.focus_blocks
        where status = 'planned' and ends_at <= now() and ends_at > now() - interval '10 minutes'
    ), fresh as (
      insert into push.sent (block_id, kind, at) select id, kind, at from due on conflict do nothing returning block_id, kind
    )
    select f.kind, k.id, k.task, k.starts_at, k.ends_at, p.name as project
      from fresh f join public.focus_blocks k on k.id = f.block_id join public.projects p on p.id = k.project_id
  loop
    perform push.deliver(everyone, jsonb_build_object('kind', b.kind, 'id', b.id, 'project', b.project, 'task', b.task,
      'starts_at', b.starts_at, 'ends_at', b.ends_at),
      case b.kind when 'start' then b.ends_at else now() + interval '1 hour' end, 1);
  end loop;
end $$;

/* A block you start by hand needs no "starting now" alert: you are already here. */
create or replace function push.skip_past() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.starts_at <= now() + interval '10 seconds' then
    insert into push.sent values (new.id, 'start', new.starts_at) on conflict do nothing;
  end if;
  if new.ends_at <= now() then
    insert into push.sent values (new.id, 'end', new.ends_at) on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists push_skip_past on public.focus_blocks;
create trigger push_skip_past after insert or update of starts_at, ends_at on public.focus_blocks
  for each row execute function push.skip_past();

revoke all on all functions in schema push from public;

-- The four things the website may do. None of them can read another device or the private key.

/* The public key (null for a few seconds during setup), and whether this device is on. */
create or replace function public.push_status(p_endpoint text default null) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('key', push.ensure_key(), 'on', exists (select from push.devices where endpoint = p_endpoint))
$$;

create or replace function public.push_on(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'That is not a valid device.';
  end if;
  insert into push.devices (endpoint, p256dh, auth) values (p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
  -- Keep the newest 20.
  delete from push.devices where endpoint in (select endpoint from push.devices order by created_at desc offset 20);
end $$;

create or replace function public.push_off(p_endpoint text) returns void
language sql security definer set search_path = '' as $$ delete from push.devices where endpoint = p_endpoint $$;

create or replace function public.push_test(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update push.devices set tested_at = now()
    where endpoint = p_endpoint and (tested_at is null or tested_at < now() - interval '5 seconds');
  if found then
    perform push.deliver(array[p_endpoint], '{"kind":"test"}', now() + interval '5 minutes', 3);
  end if;
end $$;

revoke all on function public.push_status(text), public.push_on(text, text, text), public.push_off(text), public.push_test(text) from public;
grant execute on function public.push_status(text), public.push_on(text, text, text), public.push_off(text), public.push_test(text) to anon, authenticated;

-- Start the clock. Scheduling the same name again replaces it.
select cron.schedule('focus-push', '* * * * *', 'select push.tick()');
-- The scheduler logs every run and never cleans up, so keep only two days of this job's log.
select cron.schedule('focus-push-log', '17 4 * * *', $$delete from cron.job_run_details
  where end_time < now() - interval '2 days' and jobid in (select jobid from cron.job where jobname like 'focus-push%')$$);

-- Ask for the keys now, so the site is ready within seconds.
select push.ensure_key() is not null as keys_ready;

-- Tell the API about the new functions right away.
notify pgrst, 'reload schema';
