-- Starting tags for J's projects, based on their names and descriptions (2026-12-23).
-- General names from the reusable list in migration 0009, as J asked. Run after that migration.
-- Only fills projects that have no tags yet, so it never overwrites J's own.
-- Left blank because nothing in the list clearly fits yet: Burrow, Modular tools,
-- Vibrant vibrations, Questionnaire app.

update public.projects p set tags = t.tags
from (values
  ('The Bible search and ask', array['Bible']),
  ('Bible the Game', array['Game','Bible']),
  ('Do Greater creatives app', array['Community']),
  ('3D room modeller', array['3D']),
  ('Work-life balance assistant', array['Organizer']),
  ('Trading bot (multi-strategy)', array['Bot','Finance']),
  ('Market Barter', array['Shopping']),
  ('Galaxt', array['Simulator']),
  ('Type Delight', array['Game']),
  ('Job application bot (jobpilot)', array['Bot','Jobs']),
  ('N Charge', array['Vehicles']),
  ('Escape room hint system', array['AI','Game']),
  ('Multi-screen pong', array['Game']),
  ('AI for businesses', array['AI','Business']),
  ('Content clip automator', array['Social media']),
  ('Social media ad manager', array['Social media','Business']),
  ('Fleet management system', array['Vehicles','Business']),
  ('Piano improv coach', array['Music','Education']),
  ('Cooking simulator', array['Game','Simulator']),
  ('One-command dev setup', array['Dev tools']),
  ('Game modding tool', array['Game','Dev tools']),
  ('Browser extensions', array['Dev tools']),
  ('Meetup finder for like-minded groups', array['Community']),
  ('Collect (x) : Roblox', array['Game','Roblox','Education']),
  ('Job Finder', array['Jobs']),
  ('Research Bot', array['Bot'])
) as t(name, tags)
where p.name = t.name and p.tags = '{}';
