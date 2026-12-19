-- Code Project Management: version 1 schema
-- Every table belongs to one signed-in user (user_id) and Row Level Security
-- makes sure each person can only read and write their own rows.

create extension if not exists pgcrypto;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  description text not null default '',
  stage text not null default 'idea'
    check (stage in ('idea','planning','building','testing','launch','public')),
  where_left_off text not null default '',
  liked boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

-- Join table: a project can be in many playlists.
create table public.playlist_projects (
  playlist_id uuid not null references public.playlists on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  position bigint not null default 0,
  created_at timestamptz not null default now(),
  primary key (playlist_id, project_id)
);

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  text text not null,
  promoted_project_id uuid references public.projects on delete set null,
  created_at timestamptz not null default now()
);

-- Comments attach to a project now, and to a problem later.
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  parent_type text not null check (parent_type in ('project','problem')),
  parent_id uuid not null,
  body text not null,
  created_at timestamptz not null default now()
);

-- Dated updates J writes; together they are the version history.
create table public.updates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  date date not null default current_date,
  version text not null default '',
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now()
);

-- Roadmap steps. Progress = done milestones / all milestones.
create table public.roadmap_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  title text not null,
  status text not null default 'todo' check (status in ('todo','doing','done')),
  is_milestone boolean not null default false,
  priority int not null default 0,
  position int not null default 0,
  due_date date,
  created_at timestamptz not null default now()
);

create table public.problems (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  title text not null,
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','investigating','solved')),
  solution text not null default '',
  created_at timestamptz not null default now(),
  solved_at timestamptz
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete set null,
  remind_at timestamptz not null,
  note text not null default '',
  done boolean not null default false,
  created_at timestamptz not null default now()
);

-- Owner-only access on every table.
do $$
declare t text;
begin
  foreach t in array array['projects','playlists','playlist_projects','ideas','comments',
                           'updates','roadmap_items','problems','reminders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create index on public.%I (user_id)', t);
  end loop;
end $$;
