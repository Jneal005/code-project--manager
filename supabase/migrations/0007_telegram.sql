-- 0007: Focus block alerts in Telegram, next to the browser notifications (0006).
-- Only adds things and updates 0006's once-a-minute function. Safe to run twice.
-- Run it after 0006.
--
-- The site has no login, so everything private stays in the "push" schema,
-- which the website can't read: the bot token, the chat id and the link code.
-- Connecting a bot is only possible from the Supabase SQL editor:
--   select push.telegram_connect('the token from BotFather');
-- It answers with a code. The first private chat to send that code to the bot
-- gets the alerts, so a stranger who finds the bot can't take them over.
-- To stop:  select push.telegram_off();

create table if not exists push.telegram (
  id boolean primary key default true check (id), -- one row only
  token text,
  chat_id text,
  code text,                -- waiting for this code to arrive in the bot's chat
  code_expires timestamptz,
  poll_request bigint,      -- the pg_net request that is reading the bot's messages
  polled_at timestamptz,
  problem text,             -- 'token' (Telegram refused it) or 'chat' (the bot was blocked)
  tested_at timestamptz,
  time_zone text not null default 'America/New_York'
);
insert into push.telegram default values on conflict do nothing;

alter table push.requests add column if not exists channel text not null default 'web';

create or replace function push.telegram_connect(p_token text) returns table (send_this_code_to_your_bot text)
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 10));
begin
  if trim(p_token) !~ '^[0-9]+:[A-Za-z0-9_-]{30,}$' then
    raise exception 'That does not look like a bot token. Copy the whole line BotFather gave you, like 123456789:AAE...';
  end if;
  update push.telegram set token = trim(p_token), chat_id = null, code = v_code, code_expires = now() + interval '1 day',
    poll_request = null, polled_at = null, problem = null where id;
  return query select v_code;
end $$;

create or replace function push.telegram_off() returns void
language sql security definer set search_path = '' as $$
  update push.telegram set token = null, chat_id = null, code = null, poll_request = null, problem = null where id
$$;

/* Calls one Telegram method. The answer arrives later in net._http_response. */
create or replace function push.telegram_call(p_token text, p_method text, p_body jsonb) returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(url := 'https://api.telegram.org/bot' || p_token || '/' || p_method, body := p_body, timeout_milliseconds := 15000)
$$;

/* While a code is waiting: look for it in the bot's messages. */
create or replace function push.telegram_link() returns void
language plpgsql security definer set search_path = '' as $$
declare t push.telegram; r record; v_chat text;
begin
  select * into t from push.telegram where code is not null and code_expires > now() for update skip locked;
  if not found then return; end if;
  if t.poll_request is not null then
    select status_code, content into r from net._http_response where id = t.poll_request;
    if found then
      delete from net._http_response where id = t.poll_request;
      update push.telegram set poll_request = null, problem = case when r.status_code in (401, 404) then 'token' end where id;
      if r.status_code = 200 then
        begin
          select u->'message'->'chat'->>'id' into v_chat from jsonb_array_elements(r.content::jsonb->'result') u
            where u->'message'->'chat'->>'type' = 'private' and upper(trim(u->'message'->>'text')) = t.code limit 1;
        exception when others then v_chat := null;
        end;
        if v_chat is not null then
          update push.telegram set chat_id = v_chat, code = null where id;
          perform push.telegram_send('{"kind":"linked"}', now() + interval '5 minutes', 1);
          return;
        end if;
      end if;
    elsif t.polled_at > now() - interval '30 seconds' then
      return; -- still on its way
    end if;
  end if;
  if t.polled_at is null or t.polled_at < now() - interval '2 seconds' then
    -- offset -100: the newest 100 messages, so old ones can't hide the code.
    update push.telegram set polled_at = now(),
      poll_request = push.telegram_call(t.token, 'getUpdates', '{"offset":-100,"allowed_updates":["message"]}') where id;
  end if;
end $$;

create or replace function push.telegram_send(p_note jsonb, p_expires timestamptz, p_tries int) returns void
language plpgsql security definer set search_path = '' as $$
declare t push.telegram; c push.config; what text; body text;
begin
  select * into t from push.telegram;
  if t.token is null or t.chat_id is null then return; end if;
  select * into c from push.config;
  what := left((p_note->>'project') || coalesce(': ' || nullif(p_note->>'task', ''), ''), 1000);
  body := case p_note->>'kind'
    when 'start' then 'Time to focus' || E'\n' || what || E'\n'
      || to_char((p_note->>'starts_at')::timestamptz at time zone t.time_zone, 'FMHH12:MI AM') || ' – '
      || to_char((p_note->>'ends_at')::timestamptz at time zone t.time_zone, 'FMHH12:MI AM')
    when 'end' then 'Time''s up. Did you do it?' || E'\n' || what
    when 'linked' then 'Connected. You will get a message here when a focus block starts and when it ends.'
    else 'Telegram alerts work.' end || E'\n' || c.site_url || '/#focus';
  insert into push.requests (id, targets, note, expires, tries, channel) values (
    push.telegram_call(t.token, 'sendMessage', jsonb_build_object('chat_id', t.chat_id, 'text', body, 'link_preview_options', '{"is_disabled":true}'::jsonb)),
    '{}', p_note, p_expires, p_tries, 'telegram');
end $$;

/* Runs every minute (scheduled in 0006). Replaces 0006's version and does the same for Telegram. */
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
      select id, 'end', ends_at from public.focus_blocks
        where status = 'planned' and ends_at <= now() and ends_at > now() - interval '10 minutes'
    ), fresh as (
      insert into push.sent (block_id, kind, at) select id, kind, at from due on conflict do nothing returning block_id, kind
    )
    select f.kind, k.id, k.task, k.starts_at, k.ends_at, p.name as project
      from fresh f join public.focus_blocks k on k.id = f.block_id join public.projects p on p.id = k.project_id
  loop
    note := jsonb_build_object('kind', b.kind, 'id', b.id, 'project', b.project, 'task', b.task, 'starts_at', b.starts_at, 'ends_at', b.ends_at);
    till := case b.kind when 'start' then b.ends_at else now() + interval '1 hour' end;
    if everyone is not null then perform push.deliver(everyone, note, till, 1); end if;
    if telegram then perform push.telegram_send(note, till, 1); end if;
  end loop;
end $$;

revoke all on all functions in schema push from public;

-- What the website may do: see whether Telegram is connected, and send a test to the chat that is already connected.

/* off, waiting (for the code), on, bad_token or blocked. Never the token, the code or the chat id. */
create or replace function public.telegram_status() returns text
language plpgsql security definer set search_path = '' as $$
declare t push.telegram;
begin
  perform push.telegram_link();
  select * into t from push.telegram;
  return case when t.token is null then 'off' when t.problem = 'token' then 'bad_token' when t.problem = 'chat' then 'blocked'
    when t.chat_id is not null then 'on' when t.code_expires > now() then 'waiting' else 'off' end;
end $$;

create or replace function public.telegram_test() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update push.telegram set tested_at = now()
    where chat_id is not null and (tested_at is null or tested_at < now() - interval '20 seconds');
  if found then perform push.telegram_send('{"kind":"test"}', now() + interval '5 minutes', 3); end if;
end $$;

revoke all on function public.telegram_status(), public.telegram_test() from public;
grant execute on function public.telegram_status(), public.telegram_test() to anon, authenticated;

-- Tell the API about the new functions right away.
notify pgrst, 'reload schema';
