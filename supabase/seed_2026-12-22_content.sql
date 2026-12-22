-- First content for the Focus and To-do pages, from what J has already said.
-- Needs migrations 0004 and 0005 and the lanes seed (src/lib/setupSql.ts puts
-- them in order). Safe to run twice: it never deletes or changes a row, and it
-- skips anything already there.

begin;

-- Focus: J's block for 12/22/2026, 5pm to 6pm Eastern.
insert into public.projects (name)
select 'The Bible search and ask'
where not exists (select 1 from public.projects where name ilike '%bible search and ask%');

insert into public.focus_blocks (project_id, task, starts_at, ends_at)
select p.id, 'Edit and upgrade CSS layout',
       timestamp '2026-12-22 17:00' at time zone 'America/New_York',
       timestamp '2026-12-22 18:00' at time zone 'America/New_York'
from (select id from public.projects where name ilike '%bible search and ask%' order by created_at limit 1) p
where not exists (
  select 1 from public.focus_blocks b
  where b.project_id = p.id and b.starts_at = timestamp '2026-12-22 17:00' at time zone 'America/New_York');

-- To-do: the open questions J still owes the app. J's listed next steps are
-- already roadmap steps, so they are not repeated here.
insert into public.todos (title)
select 'Confirm or change the suggested order in Next and Later'
where not exists (select 1 from public.todos where title = 'Confirm or change the suggested order in Next and Later');

insert into public.todos (title)
select 'Pick a priority lane for Burrow, The Bible search and ask, Collect (x), Job Finder and Research Bot'
where not exists (select 1 from public.todos where title = 'Pick a priority lane for Burrow, The Bible search and ask, Collect (x), Job Finder and Research Bot');

insert into public.todos (project_id, title)
select p.id, 'List what''s done and what''s left, to set the progress bar'
from public.projects p
where p.name in ('Trading bot (multi-strategy)', 'Bible the Game', 'Job application bot (jobpilot)', 'N Charge', 'Galaxt')
  and not exists (select 1 from public.todos t where t.project_id = p.id and t.title = 'List what''s done and what''s left, to set the progress bar');

commit;

-- Check: 24 projects in lanes, and at least 1 focus block and 7 to-dos.
select (select count(*) from public.projects where lane is not null) as projects_in_lanes,
       (select count(*) from public.focus_blocks) as focus_blocks,
       (select count(*) from public.todos) as todos;
