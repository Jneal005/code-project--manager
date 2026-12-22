-- 0005: To-do list, quick tasks that can stand alone or belong to a project.
-- Roadmap steps stay in roadmap_items; a to-do never counts toward progress.
-- Only adds one new table. Nothing existing is changed. Safe to run twice,
-- and it does not depend on 0003 or 0004.

create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete set null,
  title text not null check (title <> ''),
  due_date date,
  done_at timestamptz, -- null while it is still to do
  created_at timestamptz not null default now()
);

create index if not exists todos_user_id_idx on public.todos (user_id);
create index if not exists todos_project_id_idx on public.todos (project_id);

-- Same access rules as every other table (see 0001 and 0002).
alter table public.todos enable row level security;
do $$
begin
  if not exists (select from pg_policies where schemaname = 'public' and tablename = 'todos' and policyname = 'own rows') then
    create policy "own rows" on public.todos for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select from pg_policies where schemaname = 'public' and tablename = 'todos' and policyname = 'open access') then
    create policy "open access" on public.todos for all to anon, authenticated
      using (true) with check (true);
  end if;
end $$;
grant select, insert, update, delete on public.todos to anon, authenticated;

-- Tell the API about the new table right away.
notify pgrst, 'reload schema';
