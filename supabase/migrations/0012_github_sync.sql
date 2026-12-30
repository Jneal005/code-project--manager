-- 0012: GitHub sync. Each project can be linked to one repo; the site then turns
-- merged pull requests into updates, ticks off the roadmap steps they name,
-- copies issues into problems, and remembers when code was last pushed.
--
-- Only adds things. Nothing existing is changed. Safe to run twice.

alter table public.projects
  add column if not exists github_repo text,             -- "owner/name"
  add column if not exists github_since timestamptz,     -- merges before this are left out
  add column if not exists github_pushed_at timestamptz, -- last push to any branch
  add column if not exists github_synced_at timestamptz;

-- What was already brought in, so nothing arrives twice. It also means a step J
-- un-ticks stays un-ticked, and a problem J deletes stays deleted.
create table if not exists public.github_items (
  project_id uuid not null references public.projects on delete cascade,
  repo_id bigint not null,  -- GitHub's own number for the repo: it survives a rename
  kind text not null check (kind in ('pr','issue')),
  number int not null,
  user_id uuid default auth.uid() references auth.users on delete cascade,
  url text not null,
  state text not null default 'open' check (state in ('open','closed')),
  update_id uuid references public.updates on delete set null,
  problem_id uuid references public.problems on delete set null,
  created_at timestamptz not null default now(),
  primary key (project_id, repo_id, kind, number)
);
create index if not exists github_items_update_idx on public.github_items (update_id);
create index if not exists github_items_problem_idx on public.github_items (problem_id);
create index if not exists github_items_user_idx on public.github_items (user_id);

alter table public.github_items enable row level security;
drop policy if exists "own rows" on public.github_items;
create policy "own rows" on public.github_items for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No login for now, like every other table (see 0002).
drop policy if exists "open access" on public.github_items;
create policy "open access" on public.github_items for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.github_items to anon, authenticated;

/* Saves one sync, all or nothing. Runs with the caller's own rights.
   p_prs:    [{number, title, url, date, steps: [step titles the pull request names]}]
   p_issues: [{number, title, url, state, severity}] */
create or replace function public.github_apply(p_project uuid, p_repo text, p_repo_id bigint, p_pushed_at timestamptz, p_prs jsonb, p_issues jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare x jsonb; ticked text[]; new_id uuid; old public.github_items; n_up int := 0; n_step int := 0; n_new int := 0; n_solved int := 0;
begin
  -- The lock makes two open tabs take turns.
  perform 1 from public.projects where id = p_project and lower(github_repo) = lower(p_repo) for update;
  if not found then raise exception 'This project is no longer linked to that repo.'; end if;

  for x in select value from jsonb_array_elements(p_prs) loop
    insert into public.github_items (project_id, repo_id, kind, number, url, state)
      values (p_project, p_repo_id, 'pr', (x->>'number')::int, x->>'url', 'closed') on conflict do nothing;
    continue when not found;
    -- Same words, ignoring capitals, spacing and any markdown around them.
    with named as (
      select lower(regexp_replace(btrim(s, E' \t\r\n.*_`"'), '\s+', ' ', 'g')) as t
        from (select jsonb_array_elements_text(x->'steps') as s union all select x->>'title') q
    ), hit as (
      update public.roadmap_items set status = 'done'
        where project_id = p_project and status <> 'done'
          and lower(regexp_replace(btrim(title, E' \t\r\n.*_`"'), '\s+', ' ', 'g')) in (select t from named where t <> '')
        returning title
    ) select coalesce(array_agg(title), '{}') into ticked from hit;
    insert into public.updates (project_id, date, title, body)
      values (p_project, (x->>'date')::date, x->>'title',
        case when cardinality(ticked) > 0 then 'Ticked off: ' || array_to_string(ticked, ', ') else '' end)
      returning id into new_id;
    update public.github_items set update_id = new_id
      where project_id = p_project and repo_id = p_repo_id and kind = 'pr' and number = (x->>'number')::int;
    n_up := n_up + 1;
    n_step := n_step + cardinality(ticked);
  end loop;

  for x in select value from jsonb_array_elements(p_issues) loop
    select * into old from public.github_items
      where project_id = p_project and repo_id = p_repo_id and kind = 'issue' and number = (x->>'number')::int;
    if not found then
      continue when x->>'state' <> 'open'; -- closed before we ever saw it
      insert into public.problems (project_id, title, severity) values (p_project, x->>'title', x->>'severity') returning id into new_id;
      insert into public.github_items (project_id, repo_id, kind, number, url, problem_id)
        values (p_project, p_repo_id, 'issue', (x->>'number')::int, x->>'url', new_id);
      n_new := n_new + 1;
    elsif old.state <> x->>'state' then
      -- Only a change on GitHub moves the problem, so J's own status on the site stands. The solution is J's to write.
      update public.github_items set state = x->>'state'
        where project_id = p_project and repo_id = p_repo_id and kind = 'issue' and number = old.number;
      if x->>'state' = 'closed' then
        update public.problems set status = 'solved', solved_at = now() where id = old.problem_id and status <> 'solved';
        if found then n_solved := n_solved + 1; end if;
      else
        update public.problems set status = 'open', solved_at = null where id = old.problem_id and status = 'solved';
      end if;
    end if;
  end loop;

  update public.projects set github_pushed_at = p_pushed_at, github_synced_at = now() where id = p_project;
  return jsonb_build_object('updates', n_up, 'steps', n_step, 'problems', n_new, 'solved', n_solved);
end $$;
revoke all on function public.github_apply(uuid, text, bigint, timestamptz, jsonb, jsonb) from public;
grant execute on function public.github_apply(uuid, text, bigint, timestamptz, jsonb, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

-- If the site is locked to its owner (0013), put the lock back over what this file just opened.
do $$ begin
  if to_regprocedure('site_lock.relock()') is not null then perform site_lock.relock(); end if;
end $$;
