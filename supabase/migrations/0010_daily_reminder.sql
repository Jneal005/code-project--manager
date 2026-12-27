-- 0010: Daily reminders with the projects in the Now lane and each one's next step.
-- Goes to Telegram and every device with notifications on. Adds a one-row
-- settings table (on, 10 AM, 5 PM and 7 PM US Eastern, J's choice) and updates two
-- functions from 0008. Nothing existing is changed. Safe to run twice.
-- Run it after 0008.

create table if not exists public.daily_reminder (
  id boolean primary key default true check (id), -- one row only
  enabled boolean not null default true,
  times time[] not null default '{10:00,17:00,19:00}'
    check (cardinality(times) between 1 and 6 and array_position(times, null) is null),
  -- An unknown time zone makes this check fail, so a bad one can't be saved.
  time_zone text not null default 'America/New_York' check (timezone(time_zone, timestamptz '2000-01-01 00:00+00') is not null)
);
insert into public.daily_reminder default values on conflict do nothing;

-- The site can read and change the settings row, but not add or delete rows (see 0002 for open access).
alter table public.daily_reminder enable row level security;
drop policy if exists "open access" on public.daily_reminder;
create policy "open access" on public.daily_reminder for all to anon, authenticated using (true) with check (true);
revoke all on public.daily_reminder from anon, authenticated;
grant select, update on public.daily_reminder to anon, authenticated;

-- What was already sent. Picking a new time counts as a new reminder, so it also goes out that day.
create table if not exists push.daily_sent (
  day date not null,
  at time not null,
  primary key (day, at)
);
alter table push.telegram add column if not exists daily_tested_at timestamptz;

/* One line per project in the Now lane, or null when the lane is empty. The next step is picked like nextStep() in src/lib/roadmap.ts. */
create or replace function push.daily_text(p_today date) returns text
language sql security definer set search_path = '' as $$
  select string_agg('• ' || left(p.name, 60) || ': ' || coalesce(left(s.title, 100), 'no next step yet'), E'\n' order by p.lane_position nulls last, p.name)
  from (select * from public.projects where lane = 'now' and not archived order by lane_position nulls last, name limit 6) p
  left join lateral (
    select r.title from public.roadmap_items r where r.project_id = p.id and r.status <> 'done'
    order by (r.status = 'doing') desc, coalesce(r.due_date < p_today, false) desc, r.priority desc, r.due_date nulls last, r.position, r.title limit 1
  ) s on true
$$;

create or replace function push.daily_send(p_devices text[], p_today date) returns void
language plpgsql security definer set search_path = '' as $$
declare note jsonb; v_text text := push.daily_text(p_today);
begin
  if v_text is null then return; end if;
  note := jsonb_build_object('kind', 'daily', 'text', v_text);
  if p_devices is not null then perform push.deliver(p_devices, note, now() + interval '3 hours', 1); end if;
  perform push.telegram_send(note, now() + interval '3 hours', 1); -- does nothing until Telegram is connected
end $$;

/* Sends a reminder once one of its times has come. After 10 minutes that one is skipped. */
create or replace function push.daily_check(p_devices text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.daily_reminder; v_local timestamp; v_at time;
begin
  select * into d from public.daily_reminder where enabled;
  if not found then return; end if;
  v_local := now() at time zone d.time_zone;
  select x into v_at from unnest(d.times) x
    where v_local >= v_local::date + x and v_local < v_local::date + x + interval '10 minutes' order by x desc limit 1;
  if v_at is null then return; end if;
  insert into push.daily_sent values (v_local::date, v_at) on conflict do nothing;
  if found then perform push.daily_send(p_devices, v_local::date); end if;
end $$;

/* Replaces 0008's version: adds the daily reminder's message. */
create or replace function push.telegram_send(p_note jsonb, p_expires timestamptz, p_tries int) returns void
language plpgsql security definer set search_path = '' as $$
declare t push.telegram; c push.config; what text; body text; times text; mins int;
begin
  select * into t from push.telegram;
  if t.token is null or t.chat_id is null then return; end if;
  select * into c from push.config;
  what := left((p_note->>'project') || coalesce(': ' || nullif(p_note->>'task', ''), ''), 1000);
  times := to_char((p_note->>'starts_at')::timestamptz at time zone t.time_zone, 'FMHH12:MI AM') || ' – '
    || to_char((p_note->>'ends_at')::timestamptz at time zone t.time_zone, 'FMHH12:MI AM');
  mins := greatest(1, round(extract(epoch from (p_note->>'starts_at')::timestamptz - now()) / 60));
  body := case p_note->>'kind'
    when 'soon' then 'Starts in ' || case when mins = 60 then '1 hour' when mins = 1 then '1 minute' else mins || ' minutes' end
      || E'\n' || what || E'\n' || times
    when 'start' then 'Time to focus' || E'\n' || what || E'\n' || times
    when 'end' then 'Time''s up. Did you do it?' || E'\n' || what
    when 'daily' then 'Your top projects today' || E'\n' || (p_note->>'text')
    when 'linked' then 'Connected. You will get a message here when a focus block starts and when it ends.'
    else 'Telegram alerts work.' end || E'\n' || c.site_url || case when p_note->>'kind' = 'daily' then '/#priority' else '/#focus' end;
  insert into push.requests (id, targets, note, expires, tries, channel) values (
    push.telegram_call(t.token, 'sendMessage', jsonb_build_object('chat_id', t.chat_id, 'text', body, 'link_preview_options', '{"is_disabled":true}'::jsonb)),
    '{}', p_note, p_expires, p_tries, 'telegram');
end $$;

/* Runs every minute (scheduled in 0006). Replaces 0008's version: adds the daily reminder. */
create or replace function push.tick() returns void
language plpgsql security definer set search_path = '' as $$
declare q record; b record; a jsonb; note jsonb; again text[]; everyone text[]; telegram boolean; till timestamptz;
begin
  perform push.telegram_link();

  -- 1. Read the answers to earlier deliveries: forget devices that are gone, retry failures.
  for q in select r.*, h.id as answered, h.status_code, h.content
           from push.requests r left join net._http_response h on h.id = r.id loop
    if q.answered is null and q.created_at > now() - interval '5 minutes' then continue; end if;
    delete from push.requests where id = q.id;
    continue when q.answered is null;
    if q.channel = 'telegram' then
      if q.status_code = 200 then
        update push.telegram set problem = null where id;
      elsif q.status_code in (400, 401, 403, 404) then -- trying again won't help
        update push.telegram set problem = case when q.status_code in (401, 404) then 'token' else 'chat' end where id;
      elsif q.tries < 3 and q.expires > now() then
        perform push.telegram_send(q.note, q.expires, q.tries + 1);
      end if;
      continue;
    end if;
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
  if push.ensure_key() is not null then select array_agg(endpoint) into everyone from push.devices; end if;
  select token is not null and chat_id is not null into telegram from push.telegram;
  if everyone is null and telegram is not true then return; end if;
  begin
    perform push.daily_check(everyone);
  exception when others then raise warning 'Daily reminder failed: %', sqlerrm; -- never hold back the focus alerts
  end;
  for b in
    with due as (
      select id, 'start' as kind, starts_at as at from public.focus_blocks
        where status = 'planned' and starts_at <= now() and starts_at > now() - interval '10 minutes' and ends_at > now()
      union all
      select id, 'soon', starts_at - make_interval(mins => alert_minutes) from public.focus_blocks
        where status = 'planned' and starts_at > now() and starts_at - make_interval(mins => alert_minutes) <= now()
          and starts_at - make_interval(mins => alert_minutes) > now() - interval '10 minutes'
      union all
      select id, 'end', ends_at from public.focus_blocks
        where status = 'planned' and ends_at <= now() and ends_at > now() - interval '10 minutes'
    ), fresh as (
      insert into push.sent (block_id, kind, at) select id, kind, at from due on conflict do nothing returning block_id, kind
    )
    select f.kind, k.id, k.task, k.starts_at, k.ends_at, p.name as project
      from fresh f join public.focus_blocks k on k.id = f.block_id join public.projects p on p.id = k.project_id
  loop
    note := jsonb_build_object('kind', b.kind, 'id', b.id, 'project', b.project, 'task', b.task, 'starts_at', b.starts_at, 'ends_at', b.ends_at);
    till := case b.kind when 'soon' then b.starts_at when 'start' then b.ends_at else now() + interval '1 hour' end;
    if everyone is not null then perform push.deliver(everyone, note, till, 1); end if;
    if telegram then perform push.telegram_send(note, till, 1); end if;
  end loop;
end $$;

revoke all on all functions in schema push from public;

/* The "Send one now" button. At most once a minute, and only to what is already connected. */
create or replace function public.daily_test() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update push.telegram set daily_tested_at = now()
    where id and (daily_tested_at is null or daily_tested_at < now() - interval '1 minute');
  if not found then raise exception 'One was just sent. Wait a minute and try again.'; end if;
  perform push.daily_send((select array_agg(endpoint) from push.devices),
    (now() at time zone (select time_zone from public.daily_reminder))::date);
end $$;
revoke all on function public.daily_test() from public;
grant execute on function public.daily_test() to anon, authenticated;

-- Tell the API about the new table right away.
notify pgrst, 'reload schema';
