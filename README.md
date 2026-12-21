# Code Project Management

One hub for all my software projects, from first idea to public launch.

Built with React + TypeScript (Vite) and Supabase (database + sign-in). Hosted on Vercel.

## What works now (version 1: Library)

- Project cards: name, one-line description, stage pipeline, progress bar, open problems, last updated
- Grid view and Board view (grouped by stage)
- Add, edit, archive and restore projects; click a pipeline step to change stage
- Likes, comments, playlists
- Idea inbox: capture one-line ideas and promote them to projects
- Project page: details, "where I left off" note, dated updates (version history), comments
- Roadmap: steps and milestones with status, priority, due dates and ordering; a "Next up" pick; a milestone timeline. Progress bars come from completed milestones

Progress comes only from completed roadmap milestones, and open problems from the problems table.
Nothing is a manual number.

## Data tables

| Table | Purpose |
|---|---|
| projects | One row per project |
| playlists | Named groups of projects |
| playlist_projects | Links projects to playlists (many-to-many) |
| ideas | One-line ideas; `promoted_project_id` is set when promoted |
| comments | Comments on a project (later also on a problem) |
| updates | Dated updates; the version history |
| roadmap_items | Milestones and steps; drives the progress bar |
| problems | Bugs/blockers with severity, status and solution |
| reminders | "Work on X at 5pm" (feature comes later) |

Every row has a `user_id`, and Row Level Security means each signed-in person sees only their own rows.
Schema: [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
Never reset data: change the schema with a new migration file that keeps existing rows.

## Setup (one time)

1. **Supabase**: create a free project at supabase.com. Open **SQL Editor**, paste the contents of
   `supabase/migrations/0001_init.sql`, and run it.
2. In Supabase **Authentication > URL Configuration**, set **Site URL** to your Vercel address
   (and add `http://localhost:5173` under Redirect URLs for local dev).
3. **Vercel**: import this GitHub repo at vercel.com/new (framework: Vite). Under
   **Environment Variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from Supabase
   **Project Settings > API**. Deploy.
4. Run `supabase/migrations/0002_open_access.sql` in the SQL Editor (no login for now).
5. Run `supabase/seed.sql` to add the starting projects.
6. Run `supabase/migrations/0003_lanes_and_details.sql` (priority lanes, status, key features,
   notes), then `supabase/seed_2026-12-21_lanes.sql` (J's 24 projects, the Now / Next / Later /
   Parked / Dropped playlists, and each listed next step as the first roadmap step). Both are safe
   to run twice.

**Priority lanes:** each project can sit in one lane (Now, Next, Later, Parked, Dropped). Change it
with **Edit > Priority lane**: the project moves to the end of that lane and into the matching
playlist. "(suggested)" marks a lane order Claude proposed that J hasn't confirmed.
**Progress** still comes only from finished milestones. An idea with none shows 0%; a project past
Idea with none shows "Progress not set yet" until its milestones are added.

**No login for now:** anyone with the site link can see and edit. To bring the lock back later:
create your user in Supabase (**Authentication > Users > Add user**, tick Auto Confirm), run
`supabase/later/lock_to_owner.sql`, set `REQUIRE_LOGIN = true` in `src/lib/config.ts`, and push.
Real multi-user accounts are on the Later list.

## Local development

```bash
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

## Coming next

AI roadmap, Problems & Solutions center, Reminders, pop-up AI assistant.
