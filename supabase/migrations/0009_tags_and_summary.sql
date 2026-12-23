-- 0009: Tags and card summaries (2026-12-23).
-- Only adds: two columns on projects and one small table. Nothing existing is
-- changed or deleted. Safe to run twice.
--   projects.tags     what kind of project it is (Game, Bot, AI, ...)
--   projects.summary  short text for the card; the full description is always kept as well
--   tags              J's reusable tags, offered on every project. A project can
--                     also have a tag of its own that isn't in this list.

alter table public.projects
  add column if not exists tags text[] not null default '{}',
  add column if not exists summary text not null default '';

create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users on delete cascade,
  name text not null check (name <> ''),
  created_at timestamptz not null default now()
);
-- "Game" and "game" are the same tag.
create unique index if not exists tags_name_idx on public.tags (coalesce(user_id, '00000000-0000-0000-0000-000000000000'), lower(name));

-- Same access rules as every other table (see 0001 and 0002).
alter table public.tags enable row level security;
do $$
begin
  if not exists (select from pg_policies where schemaname = 'public' and tablename = 'tags' and policyname = 'own rows') then
    create policy "own rows" on public.tags for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select from pg_policies where schemaname = 'public' and tablename = 'tags' and policyname = 'open access') then
    create policy "open access" on public.tags for all to anon, authenticated
      using (true) with check (true);
  end if;
end $$;
grant select, insert, update, delete on public.tags to anon, authenticated;

-- A first list to pick from. Skipped once the list has anything in it.
insert into public.tags (name)
select unnest(array['Game','Roblox','Simulator','Music','Website','Organizer','AI','Bot','Mobile app',
  'Business','Finance','Jobs','Shopping','Social media','Community','Education','Bible','3D','Vehicles','Dev tools'])
where not exists (select from public.tags);

notify pgrst, 'reload schema';
