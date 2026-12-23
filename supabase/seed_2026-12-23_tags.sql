-- Starting tags for J's projects, based on their names and descriptions (2026-12-23).
-- Run after migration 0009. Only fills projects that have no tags yet, so it never overwrites J's own.
-- Left blank because nothing says what they are yet: Burrow, Modular tools, Vibrant vibrations.

update public.projects p set tags = t.tags
from (values
  ('The Bible search and ask', array['Bible','Search']),
  ('Bible the Game', array['Game','Bible']),
  ('Do Greater creatives app', array['Community']),
  ('3D room modeller', array['3D']),
  ('Work-life balance assistant', array['Productivity']),
  ('Trading bot (multi-strategy)', array['Bot','Finance']),
  ('Market Barter', array['Alerts','Shopping']),
  ('Galaxt', array['Explore']),
  ('Type Delight', array['Game']),
  ('Job application bot (jobpilot)', array['Bot','Jobs']),
  ('N Charge', array['Mobile']),
  ('Escape room hint system', array['AI','Game']),
  ('Multi-screen pong', array['Game']),
  ('AI for businesses', array['AI','Business']),
  ('Questionnaire app', array['Productivity']),
  ('Content clip automator', array['Social media','Bot']),
  ('Social media ad manager', array['Social media','Bot','Business']),
  ('Fleet management system', array['Business']),
  ('Piano improv coach', array['Music']),
  ('Cooking simulator', array['Game']),
  ('One-command dev setup', array['Dev tools']),
  ('Game modding tool', array['Game','Dev tools']),
  ('Browser extensions', array['Browser']),
  ('Meetup finder for like-minded groups', array['Community']),
  ('Collect (x) : Roblox', array['Game','Roblox']),
  ('Job Finder', array['Jobs','Alerts']),
  ('Research Bot', array['Bot','AI'])
) as t(name, tags)
where p.name = t.name and p.tags = '{}';
