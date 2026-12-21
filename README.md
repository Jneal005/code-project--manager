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
4. Create the owner account: Supabase **Authentication > Users > Add user > Create new user**,
   enter your email and a password, tick **Auto Confirm User**.
5. Lock out everyone else: **Authentication > Sign In / Providers**, turn off **Allow new users to sign up**.
6. Open the site and sign in with that password. You stay signed in on each device.
7. Back in the Supabase SQL Editor, run `supabase/seed.sql` to add the starting projects to your account.

Single-owner for now: real multi-user accounts are on the Later list.

## Local development

```bash
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

## Coming next

AI roadmap, Problems & Solutions center, Reminders, pop-up AI assistant.
