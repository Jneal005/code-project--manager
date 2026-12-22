-- 0008: An optional early alert for each focus block, such as 10 minutes before it starts.
-- Adds one column to focus_blocks (empty means no early alert, so existing
-- blocks stay as they are) and updates the functions from 0006 and 0007.
-- Safe to run twice. Run it after 0007.

alter table public.focus_blocks add column if not exists alert_minutes int
  check (alert_minutes between 1 and 1440);

alter table push.sent drop constraint if exists sent_kind_check;
alter table push.sent add constraint sent_kind_check check (kind in ('soon','start','end'));

/* Alerts that are already in the past when a block is saved are not sent. Replaces 0006's version. */
create or replace function push.skip_past() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.starts_at <= now() + interval '10 seconds' then
    insert into push.sent values (new.id, 'start', new.starts_at) on conflict do nothing;
  end if;
  if new.ends_at <= now() then
    insert into push.sent values (new.id, 'end', new.ends_at) on conflict do nothing;
  end if;
  -- Planned (or moved) too close to the start for its early alert: skip it, like a calendar does.
  if new.starts_at - make_interval(mins => new.alert_minutes) <= now() + interval '10 seconds' then
    insert into push.sent values (new.id, 'soon', new.starts_at - make_interval(mins => new.alert_minutes)) on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists push_skip_past on public.focus_blocks;
create trigger push_skip_past after insert or update of starts_at, ends_at, alert_minutes on public.focus_blocks
  for each row execute function push.skip_past();

/* Replaces 0007's version: adds the early alert's message. */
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
    when 'linked' then 'Connected. You will get a message here when a focus block starts and when it ends.'
    else 'Telegram alerts work.' end || E'\n' || c.site_url || '/#focus';
  insert into push.requests (id, targets, note, expires, tries, channel) values (
    push.telegram_call(t.token, 'sendMessage', jsonb_build_object('chat_id', t.chat_id, 'text', body, 'link_preview_options', '{"is_disabled":true}'::jsonb)),
    '{}', p_note, p_expires, p_tries, 'telegram');
end $$;

/* Runs every minute (scheduled in 0006). Replaces 0007's version: adds the early alert. */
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

-- Tell the API about the new column right away.
notify pgrst, 'reload schema';
