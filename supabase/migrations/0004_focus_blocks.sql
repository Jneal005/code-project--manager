-- 0004: Focus blocks, the time you set aside for a project.
-- Example: 5pm to 6pm, "Bible search and ask", "Edit and upgrade CSS layout".
-- Only adds one new table. Nothing existing is changed. Safe to run twice,
-- and it does not depend on 0003.

create table if not exists public.focus_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  task text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned','done','skipped')),
  created_at timestamptz not null default now(),
  constraint focus_blocks_ends_after_start check (ends_at > starts_at)
);

create index if not exists focus_blocks_user_id_idx on public.focus_blocks (user_id);
create index if not exists focus_blocks_project_id_idx on public.focus_blocks (project_id);

-- Same access rules as every other table (see 0001 and 0002).
alter table public.focus_blocks enable row level security;
do $$
begin
  if not exists (select from pg_policies where schemaname = 'public' and tablename = 'focus_blocks' and policyname = 'own rows') then
    create policy "own rows" on public.focus_blocks for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select from pg_policies where schemaname = 'public' and tablename = 'focus_blocks' and policyname = 'open access') then
    create policy "open access" on public.focus_blocks for all to anon, authenticated
      using (true) with check (true);
  end if;
end $$;
grant select, insert, update, delete on public.focus_blocks to anon, authenticated;

-- Tell the API about the new table right away.
notify pgrst, 'reload schema';
