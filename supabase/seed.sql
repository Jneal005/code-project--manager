-- Seeds J's current projects. Safe to run more than once: it skips names
-- that already exist. Works with or without a signed-in user.
insert into public.projects (user_id, name, stage)
select (select id from auth.users order by created_at limit 1), p.name, 'idea'
from (values
  ('The Bible search and ask'),
  ('galaxt'),
  ('Burrow'),
  ('Bible: The game')
) as p(name)
where not exists (select 1 from public.projects x where x.name = p.name);
