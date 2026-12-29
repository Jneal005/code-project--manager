-- 0011: The daily reminder becomes a check-in about one project.
-- Instead of listing the whole Now lane, each reminder asks how one project is
-- going, and tapping it opens the AI chat about that project. The Now projects
-- take turns: the one asked about longest ago is next.
-- Replaces three functions from 0010 and adds one small private table. No data
-- is changed, and the times and off switch stay as they are. Safe to run twice.
-- Run it after 0010.

-- When each project was last asked about.
create table if not exists push.checkins (
  project_id uuid primary key references public.projects on delete cascade,
  asked_at timestamptz not null
);

/* The next project to ask about, as a notification, or null when the Now lane is empty.
   The next step is picked like nextStep() in src/lib/roadmap.ts, and the words match checkinQuestion() in src/lib/checkin.ts. */
create or replace function push.next_checkin(p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p record; s record;
begin
  select j.id, left(j.name, 80) as name into p from public.projects j left join push.checkins c on c.project_id = j.id
    where j.lane = 'now' and not j.archived
    order by c.asked_at nulls first, array_position(array['main', 'side', 'background'], j.focus_role) nulls last, j.lane_position nulls last, j.name limit 1;
  if not found then return null; end if;
  select left(r.title, 140) as title, r.status into s from public.roadmap_items r where r.project_id = p.id and r.status <> 'done'
    order by (r.status = 'doing') desc, coalesce(r.due_date < p_today, false) desc, r.priority desc, r.due_date nulls last, r.position, r.title limit 1;
  insert into push.checkins values (p.id, clock_timestamp()) on conflict (project_id) do update set asked_at = excluded.asked_at;
  return jsonb_build_object('kind', 'daily', 'title', 'Project check-in',
    'text', 'How much have you gotten done for ' || p.name || '?' || E'\n'
      || case when s.title is null then 'It has no next step yet.' when s.status = 'doing' then 'In progress: ' || s.title else 'Next up: ' || s.title end
      || E'\nAre you adding anything else?',
    -- The number makes each check-in its own address, so a new one starts a fresh chat.
    'url', '/#checkin/' || p.id || '/' || extract(epoch from now())::bigint);
end $$;

create or replace function push.daily_send(p_devices text[], p_today date) returns void
language plpgsql security definer set search_path = '' as $$
declare note jsonb := push.next_checkin(p_today);
begin
  if note is null then return; end if;
  if p_devices is not null then perform push.deliver(p_devices, note, now() + interval '3 hours', 1); end if;
  perform push.telegram_send(note, now() + interval '3 hours', 1); -- does nothing until Telegram is connected
end $$;

/* Replaces 0010's version: the daily reminder is now a check-in whose link opens the chat about that project. */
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
    when 'daily' then (p_note->>'text') || E'\n\n' || 'Tap to talk it through:'
    when 'linked' then 'Connected. You will get a message here when a focus block starts and when it ends.'
    else 'Telegram alerts work.' end || E'\n' || c.site_url || coalesce(p_note->>'url', '/#focus');
  insert into push.requests (id, targets, note, expires, tries, channel) values (
    push.telegram_call(t.token, 'sendMessage', jsonb_build_object('chat_id', t.chat_id, 'text', body, 'link_preview_options', '{"is_disabled":true}'::jsonb)),
    '{}', p_note, p_expires, p_tries, 'telegram');
end $$;

drop function if exists push.daily_text(date); -- the old list

revoke all on all functions in schema push from public;
