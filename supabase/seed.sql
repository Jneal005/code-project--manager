-- Seeds J's current projects. Run this in the Supabase SQL editor AFTER you
-- have signed in to the app once, so your user exists. Safe to run twice.
with me as (select id from auth.users order by created_at limit 1)
insert into public.projects (user_id, name, stage)
select me.id, p.name, 'idea'
from me, (values
  ('The Bible search and ask'),
  ('galaxt'),
  ('Burrow'),
  ('Bible: The game')
) as p(name)
where not exists (
  select 1 from public.projects x where x.user_id = me.id and x.name = p.name
);
