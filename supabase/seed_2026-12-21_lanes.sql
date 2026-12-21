-- Adds J's 24 projects (message of 2026-12-21), the 5 lane playlists, and each
-- listed next step as the first roadmap step. Includes migration 0003 at the top,
-- so this one file is all you need to paste.
-- Safe to run more than once: it never deletes, and it only fills in a project
-- that has no lane yet, so edits made in the app are kept.

begin;

-- ===== Migration 0003 (same as migrations/0003_lanes_and_details.sql) =====
alter table public.projects
  add column if not exists lane text check (lane in ('now','next','later','parked','dropped')),
  add column if not exists lane_position int,
  add column if not exists lane_suggested boolean not null default false,
  add column if not exists focus_role text check (focus_role in ('main','side','background')),
  add column if not exists key_features text not null default '',
  add column if not exists status_note text not null default '',
  add column if not exists notes text not null default '';


-- Existing rows from the first seed, renamed to how J spells them now.
update public.projects set name = 'Galaxt' where name = 'galaxt' and not exists (select 1 from public.projects where name = 'Galaxt');
update public.projects set name = 'Bible the Game' where name = 'Bible: The game' and not exists (select 1 from public.projects where name = 'Bible the Game');

-- Projects
insert into public.projects (name) select 'Trading bot (multi-strategy)' where not exists (select 1 from public.projects where name = 'Trading bot (multi-strategy)');
update public.projects set lane = 'now', lane_position = 1, lane_suggested = false, focus_role = 'main', stage = 'building', description = case when description = '' then 'Multi-strategy trading bot.' else description end, key_features = 'Multiple trading strategies', status_note = 'Has been run. Results unknown.', notes = 'Lives in the Claude project "MT5 trading bot research".', updated_at = now() where name = 'Trading bot (multi-strategy)' and lane is null;
insert into public.projects (name) select 'Type Delight' where not exists (select 1 from public.projects where name = 'Type Delight');
update public.projects set lane = 'now', lane_position = 2, lane_suggested = false, focus_role = 'side', stage = 'idea', description = case when description = '' then 'Custom typing game: type words within a time limit.' else description end, key_features = 'Type words within a time limit
Choose categories
Race your previous times
Fun, accurate visuals of typing speed', status_note = 'Not started.', notes = '', updated_at = now() where name = 'Type Delight' and lane is null;
insert into public.projects (name) select 'Bible the Game' where not exists (select 1 from public.projects where name = 'Bible the Game');
update public.projects set lane = 'now', lane_position = 3, lane_suggested = false, focus_role = 'background', stage = 'building', description = case when description = '' then '' else description end, key_features = '', status_note = 'Being built with Claude. Story and development are in Exodus.', notes = 'Wants to do a lot with the design. A bit each week, no deadline.', updated_at = now() where name = 'Bible the Game' and lane is null;
insert into public.projects (name) select 'Job application bot (jobpilot)' where not exists (select 1 from public.projects where name = 'Job application bot (jobpilot)');
update public.projects set lane = 'next', lane_position = 1, lane_suggested = true, focus_role = null, stage = 'building', description = case when description = '' then 'Applies to jobs from a resume and preferences.' else description end, key_features = 'Applies from a resume and preferences
Draft queue for custom questions
Pulls job links
Fills applications', status_note = 'Pulls job links and fills applications inside Codex, but not on the real website yet.', notes = 'Built with Codex.', updated_at = now() where name = 'Job application bot (jobpilot)' and lane is null;
insert into public.projects (name) select 'N Charge' where not exists (select 1 from public.projects where name = 'N Charge');
update public.projects set lane = 'next', lane_position = 2, lane_suggested = true, focus_role = null, stage = 'building', description = case when description = '' then 'On-demand mobile EV charging app.' else description end, key_features = 'Customer role
Employee role
Admin role', status_note = 'Build looks usable.', notes = '', updated_at = now() where name = 'N Charge' and lane is null;
insert into public.projects (name) select 'Escape room hint system' where not exists (select 1 from public.projects where name = 'Escape room hint system');
update public.projects set lane = 'later', lane_position = 1, lane_suggested = true, focus_role = null, stage = 'idea', description = case when description = '' then 'Computer vision that gives escape room players hints when they ask.' else description end, key_features = 'Hints when players ask by voice
Hints when players press a button
Staff don''t have to watch the screen', status_note = '', notes = 'Knows a room to test it in.', updated_at = now() where name = 'Escape room hint system' and lane is null;
insert into public.projects (name) select 'Do Greater creatives app' where not exists (select 1 from public.projects where name = 'Do Greater creatives app');
update public.projects set lane = 'later', lane_position = 2, lane_suggested = true, focus_role = null, stage = 'idea', description = case when description = '' then 'Connects creatives by profile, for the Do Greater community in Charlotte.' else description end, key_features = 'Connects creatives by profile', status_note = '', notes = 'Knows someone at Do Greater to pitch.', updated_at = now() where name = 'Do Greater creatives app' and lane is null;
insert into public.projects (name) select 'Multi-screen pong' where not exists (select 1 from public.projects where name = 'Multi-screen pong');
update public.projects set lane = 'parked', lane_position = 1, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Pong across several screens at once.' else description end, key_features = 'Play several games at once
Paddles synced across screens
Or separate controls per screen', status_note = '', notes = 'Next side project after Type Delight.', updated_at = now() where name = 'Multi-screen pong' and lane is null;
insert into public.projects (name) select 'Work-life balance assistant' where not exists (select 1 from public.projects where name = 'Work-life balance assistant');
update public.projects set lane = 'parked', lane_position = 2, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Recommends and tracks progress on work requirements and personal goals.' else description end, key_features = 'Enter work requirements
Enter personal goals
Recommendations
Progress tracking', status_note = '', notes = '', updated_at = now() where name = 'Work-life balance assistant' and lane is null;
insert into public.projects (name) select 'AI for businesses' where not exists (select 1 from public.projects where name = 'AI for businesses');
update public.projects set lane = 'parked', lane_position = 3, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Specialized AI for barbershops, nail shops, middle schools and high schools.' else description end, key_features = '', status_note = '', notes = 'For businesses big and small.', updated_at = now() where name = 'AI for businesses' and lane is null;
insert into public.projects (name) select 'Questionnaire app' where not exists (select 1 from public.projects where name = 'Questionnaire app');
update public.projects set lane = 'parked', lane_position = 4, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'General or custom questions by category.' else description end, key_features = 'General or custom questions by category
Optional AI to tailor questions
Version history with answer times
Re-answering
Question playlists
Shared profiles
Add other people''s questions to your library', status_note = '', notes = '', updated_at = now() where name = 'Questionnaire app' and lane is null;
insert into public.projects (name) select 'Content clip automator' where not exists (select 1 from public.projects where name = 'Content clip automator');
update public.projects set lane = 'parked', lane_position = 5, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Cuts long videos into clips and auto-posts them.' else description end, key_features = 'Cuts long videos into clips
Free to run
Auto-posts to platforms
Learns from clip performance data', status_note = '', notes = 'Personal use first.', updated_at = now() where name = 'Content clip automator' and lane is null;
insert into public.projects (name) select 'Social media ad manager' where not exists (select 1 from public.projects where name = 'Social media ad manager');
update public.projects set lane = 'parked', lane_position = 6, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Agent that posts ads, reviews results and adjusts.' else description end, key_features = 'Posts ads
Reviews results and adjusts
Studies years of past ads
Builds new templates', status_note = '', notes = 'May share an engine with the Content clip automator.', updated_at = now() where name = 'Social media ad manager' and lane is null;
insert into public.projects (name) select 'Fleet management system' where not exists (select 1 from public.projects where name = 'Fleet management system');
update public.projects set lane = 'parked', lane_position = 7, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Monitors trucks and plans routes around predicted trouble.' else description end, key_features = 'Monitors battery, engine and fuel
Detects issues through an API
Plans routes around gas stations and company locations
Adds a service stop when trouble is predicted
Admin portal for drivers and trucks', status_note = '', notes = '', updated_at = now() where name = 'Fleet management system' and lane is null;
insert into public.projects (name) select 'Market Barter' where not exists (select 1 from public.projects where name = 'Market Barter');
update public.projects set lane = 'parked', lane_position = 8, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Collector alerts: watch for an item and get pinged when it appears.' else description end, key_features = 'Collector alerts: watch for an item, ping when it appears (first)
Later: find deals
Later: draft messages that I send myself', status_note = '', notes = '', updated_at = now() where name = 'Market Barter' and lane is null;
insert into public.projects (name) select 'Galaxt' where not exists (select 1 from public.projects where name = 'Galaxt');
update public.projects set lane = 'parked', lane_position = 9, lane_suggested = false, focus_role = null, stage = 'building', description = case when description = '' then 'Background app with explorable places.' else description end, key_features = 'Explorable places: space, racetrack, jungle', status_note = 'Space, racetrack and jungle exist already.', notes = '', updated_at = now() where name = 'Galaxt' and lane is null;
insert into public.projects (name) select '3D room modeller' where not exists (select 1 from public.projects where name = '3D room modeller');
update public.projects set lane = 'parked', lane_position = 10, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Builds a 3D model of a space for decorators.' else description end, key_features = '3D model of a space
Social feed of projects
Tap-to-buy product links', status_note = '', notes = '', updated_at = now() where name = '3D room modeller' and lane is null;
insert into public.projects (name) select 'Cooking simulator' where not exists (select 1 from public.projects where name = 'Cooking simulator');
update public.projects set lane = 'parked', lane_position = 11, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Cooking game with a visual kitchen and virtual stores.' else description end, key_features = 'Visual kitchen
Virtual stores modelled on real ones
Playground mode for mixing ingredients
Tournaments against AI
Online 1v1, 2v2 and 3v3', status_note = '', notes = 'Playground mode first.', updated_at = now() where name = 'Cooking simulator' and lane is null;
insert into public.projects (name) select 'Piano improv coach' where not exists (select 1 from public.projects where name = 'Piano improv coach');
update public.projects set lane = 'parked', lane_position = 12, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Coaches piano improvisation and hears you play.' else description end, key_features = 'Templates
Courses
Game modes
Keyboard connection so it hears me play
Call-and-response practice', status_note = '', notes = '', updated_at = now() where name = 'Piano improv coach' and lane is null;
insert into public.projects (name) select 'One-command dev setup' where not exists (select 1 from public.projects where name = 'One-command dev setup');
update public.projects set lane = 'parked', lane_position = 13, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then '' else description end, key_features = '', status_note = 'Seed idea, still thinking.', notes = '', updated_at = now() where name = 'One-command dev setup' and lane is null;
insert into public.projects (name) select 'Game modding tool' where not exists (select 1 from public.projects where name = 'Game modding tool');
update public.projects set lane = 'parked', lane_position = 14, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then '' else description end, key_features = '', status_note = 'Seed idea, title only.', notes = '', updated_at = now() where name = 'Game modding tool' and lane is null;
insert into public.projects (name) select 'Modular tools' where not exists (select 1 from public.projects where name = 'Modular tools');
update public.projects set lane = 'parked', lane_position = 15, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then '' else description end, key_features = '', status_note = 'Seed idea, title only.', notes = '', updated_at = now() where name = 'Modular tools' and lane is null;
insert into public.projects (name) select 'Browser extensions' where not exists (select 1 from public.projects where name = 'Browser extensions');
update public.projects set lane = 'parked', lane_position = 16, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then '' else description end, key_features = '', status_note = 'Seed idea, title only.', notes = '', updated_at = now() where name = 'Browser extensions' and lane is null;
insert into public.projects (name) select 'Meetup finder for like-minded groups' where not exists (select 1 from public.projects where name = 'Meetup finder for like-minded groups');
update public.projects set lane = 'dropped', lane_position = 1, lane_suggested = false, focus_role = null, stage = 'idea', description = case when description = '' then 'Finds meetups for like-minded groups.' else description end, key_features = '', status_note = '', notes = 'Dropped: using Meetup instead.', updated_at = now() where name = 'Meetup finder for like-minded groups' and lane is null;

-- Lane playlists (created a moment apart so they show in lane order)
insert into public.playlists (name, description, created_at) select 'Now', 'Priority lane: what I''m working on now', now() + interval '0 millisecond' where not exists (select 1 from public.playlists where name = 'Now');
insert into public.playlists (name, description, created_at) select 'Next', 'Priority lane: up next', now() + interval '1 millisecond' where not exists (select 1 from public.playlists where name = 'Next');
insert into public.playlists (name, description, created_at) select 'Later', 'Priority lane: later', now() + interval '2 millisecond' where not exists (select 1 from public.playlists where name = 'Later');
insert into public.playlists (name, description, created_at) select 'Parked', 'Priority lane: parked ideas', now() + interval '3 millisecond' where not exists (select 1 from public.playlists where name = 'Parked');
insert into public.playlists (name, description, created_at) select 'Dropped', 'Priority lane: dropped', now() + interval '4 millisecond' where not exists (select 1 from public.playlists where name = 'Dropped');

-- Put each laned project in its lane's playlist, in lane order
insert into public.playlist_projects (playlist_id, project_id, position)
select l.id, p.id, coalesce(p.lane_position, 0)
from public.projects p
join public.playlists l on l.name = case p.lane when 'now' then 'Now' when 'next' then 'Next' when 'later' then 'Later' when 'parked' then 'Parked' when 'dropped' then 'Dropped' end
on conflict (playlist_id, project_id) do nothing;

-- Listed next steps become the first roadmap step (a step, not a milestone)
insert into public.roadmap_items (project_id, title, position) select p.id, 'Open it and review what it actually did', 0 from public.projects p where p.name = 'Trading bot (multi-strategy)' and not exists (select 1 from public.roadmap_items r where r.project_id = p.id and r.title = 'Open it and review what it actually did');
insert into public.roadmap_items (project_id, title, position) select p.id, 'Real-page dry runs', 0 from public.projects p where p.name = 'Job application bot (jobpilot)' and not exists (select 1 from public.roadmap_items r where r.project_id = p.id and r.title = 'Real-page dry runs');
insert into public.roadmap_items (project_id, title, position) select p.id, 'Test whether it is fully functional', 0 from public.projects p where p.name = 'N Charge' and not exists (select 1 from public.roadmap_items r where r.project_id = p.id and r.title = 'Test whether it is fully functional');

commit;

-- Check: should list 24 rows with a lane
select lane, lane_position, name from public.projects where lane is not null order by array_position(array['now','next','later','parked','dropped'], lane), lane_position;
