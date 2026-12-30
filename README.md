# Code Project Management

One hub for all my software projects, from first idea to public launch.

Built with React + TypeScript (Vite) and Supabase (database + sign-in). Hosted on Vercel.

## What works now (version 1: Library)

- Home: a clean start page with the AI chat open and a greeting that changes on each visit (`src/lib/greeting.ts`)
- Today: linked from Home. Today's focus blocks on a timeline, the projects in the Now lane with their next step, and
  the to-dos that are due (or the next few when none are)
- Project cards: name, one-line description, stage pipeline, progress bar, open problems, last updated
- Focus: plan blocks of time for a project (date, start, end, feature); a countdown bar runs on every page during a block, and time in finished blocks adds up. Table: `supabase/migrations/0004_focus_blocks.sql`
- Notifications: a push notification when a focus block starts and when it ends, even with the site closed,
  plus an optional early alert picked on each block. Turned on per device on
  the Focus page. See "Notifications" below
- To-do: quick tasks with an optional project and due date. Separate from the roadmap: a to-do never counts toward progress, and
  "Move to roadmap" turns one into a step. Table: `supabase/migrations/0005_todos.sql`
- Problems: bugs and blockers across all projects, each with a severity, a status, a comment thread and a recorded solution.
  Each project page shows its own (`src/lib/problems.ts`)
- Calendar: a month view of everything with a date (focus blocks, roadmap deadlines, to-dos, updates). Pick a day to see it in full,
  plan a block or add a to-do there. It reads the existing tables and stores nothing of its own (`src/lib/calendar.ts`)
- GitHub sync: link a project to its repo; merged pull requests, issues and the last code push then show up by themselves. See "GitHub sync" below
- Grid view and Board view (grouped by stage)
- Add, edit, archive and restore projects; click a pipeline step to change stage
- Likes, comments, playlists
- Idea inbox: capture one-line ideas and promote them to projects
- Project page: details, "where I left off" note, dated updates (version history), comments
- Ask AI: a chat button on every page. The AI (Google Gemini, free tier) reads your project data, answers questions like
  "what should I work on today?", and suggests next steps you can add to a project's roadmap with one tap
- Roadmap: steps and milestones with status, priority, due dates and ordering; a "Next up" pick; a milestone timeline. Progress bars come from completed milestones
- Health label (`src/lib/health.ts`): At risk = a roadmap step is overdue; Stalled = 14 days without activity; On track = recent activity and
  open steps. Next and Later projects are only checked for overdue steps; Parked, Dropped and archived ones are not checked.
  When the data can't back a label, none is shown and the project page says why. Nothing is stored

Progress comes only from completed roadmap milestones, and open problems from the problems table.
Nothing is a manual number.

## Data tables

| Table | Purpose |
|---|---|
| projects | One row per project |
| playlists | Named groups of projects |
| playlist_projects | Links projects to playlists (many-to-many) |
| ideas | One-line ideas; `promoted_project_id` is set when promoted |
| comments | Comments on a project or on a problem |
| updates | Dated updates; the version history |
| roadmap_items | Milestones and steps; drives the progress bar |
| problems | Bugs/blockers with severity, status and solution |
| focus_blocks | Time set aside for a project: start, end, task, and planned / done / skipped |
| todos | Quick tasks, optionally linked to a project; `done_at` is set when checked off |
| push.* (private) | Devices with notifications on, the signing key, and what was already sent |
| github_items | Which pull requests and issues the GitHub sync already brought in, and the row each became |
| reminders | "Work on X at 5pm" (feature comes later) |

Who can read and write them is decided by the lock, see "Google sign-in and the lock".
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
4. Run `supabase/migrations/0002_open_access.sql` in the SQL Editor (open until you lock it).
5. Run `supabase/seed.sql` to add the starting projects.
6. Open the site's Priority, Focus or To-do page and use **Copy the setup code**, then paste it into the
   SQL Editor and run it. That single paste (built in `src/lib/setupSql.ts`) covers all three pages:
   migrations 0003 to 0012, J's 24 projects and lane playlists, and the first focus block and to-dos.
   It never deletes anything, and it leaves out the 24-project part once lanes are loaded.

**Tags and card summaries** (`supabase/migrations/0009_tags_and_summary.sql`): each project has editable tags, usable as a
Library filter. They come from a reusable list (table `tags`); after a new tag is typed, the form asks whether to add it to that
list or use it on that project only. Each project also has an optional short summary for its card. **Edit > Summarize with AI** suggests a summary and tags; nothing
is saved until accepted, and the full description is always kept. Until the migration runs, these fields stay hidden.
`supabase/seed_2026-12-23_tags.sql` holds starting tags and only fills projects that have none.

**Priority lanes:** each project can sit in one lane (Now, Next, Later, Parked, Dropped). Change it
with **Edit > Priority lane**: the project moves to the end of that lane and into the matching
playlist. "(suggested)" marks a lane order Claude proposed that J hasn't confirmed.
**Progress** still comes only from finished milestones. An idea with none shows 0%; a project past
Idea with none shows "Progress not set yet" until its milestones are added.

## Google sign-in and the lock

Until it is locked, anyone with the site link can see and edit everything. Once locked, only the owner's Google account can.

1. **Google Cloud**: create a project, then an OAuth client of type *Web application* with the redirect URI
   `https://<project ref>.supabase.co/auth/v1/callback`. Leave the app in *Testing* and add yourself as the only test user.
2. **Supabase > Authentication > Sign In / Providers > Google**: switch it on and paste the client ID and secret (never into this repo).
   Under **URL Configuration**, set the Site URL to the site's address.
3. On the site, open **Lock this site** (the open padlock), sign in, copy the lock code and run it in the SQL editor.

How it holds: `site_lock.owner` (migration 0013) stores one account id, and the lock code contains the id that is signed in, so it can't
be run before sign-in works. Two layers check it: row level security on every table, and `site_lock.gate()`, which runs before each data API request.
`api/_owner.ts` does the same check for the server functions; private data may only be returned on `'owner'`.

- **Locked out?** Run `select site_lock.unlock();` in the SQL editor.
- **New migrations** that add a table or function should end with the `site_lock.relock()` block from the end of 0012.
- `user_id` stays empty on purpose: rows with it are deleted along with the account. Real multi-user accounts are on the Later list.

## AI assistant setup (free)

The assistant runs in a Vercel server function (`api/assistant.ts`) and uses Google's Gemini API
free tier. The key lives only there, as a Vercel environment variable, so it never reaches the
browser or this public repo. Once the site is locked only the owner can use the chat; until then anyone with the link can.
The server allows at most 40 messages per 10 minutes and 300 per day, and the free tier has no
billing attached, so the worst case is hitting the limit, not a bill. Google may use free-tier prompts to improve its products.

1. Get a free key at aistudio.google.com: sign in with a Google account, click **Get API key >
   Create API key**, and copy it. Don't add billing.
2. In Vercel: **Project > Settings > Environment Variables**, add
   - `GEMINI_API_KEY` = the key (mark it Sensitive)
3. **Deployments > ⋯ on the latest > Redeploy** so the function picks it up.
4. Open the site and click **✦ Ask AI**.

Model: `gemini-3.5-flash-lite` (fast on the free tier). To switch, add `GEMINI_MODEL` in Vercel and
redeploy. If the model is busy (503), out of free quota (429) or slow (20 s), the server tries
`gemini-3.1-flash-lite`, then `gemini-3.8-flash`, within a 50 second budget (change the list with
`GEMINI_FALLBACK_MODELS`). Your current limits are at aistudio.google.com/rate-limit. Your current limits are at aistudio.google.com/rate-limit.

## Notifications

How a notification gets to a device, using only free plans and no extra keys to set up:

1. Every minute, a job inside Supabase (`pg_cron`) runs `push.tick()`, which finds focus blocks that just started or ended.
   (Vercel's free plan runs scheduled jobs only once a day, so the clock lives in the database.)
2. It calls `api/push.ts` on Vercel, which encrypts and signs the message and hands it to the browser's own push service.
3. The browser wakes `public/sw.js`, which shows the notification.

The signing key is created by the server during setup and kept in the database's private `push` schema, which the website can't
read. Everything is in `supabase/migrations/0006_push.sql`. A failed delivery is tried up to 3 times, a minute apart. To see
recent runs: `select * from cron.job_run_details order by start_time desc limit 5;`. If the site moves to a new address, run
`update push.config set site_url = 'https://new-address' where id;`. Devices have to be turned on again there.

**Telegram:** the same job also sends each alert to a Telegram chat, straight from the database (`0007_telegram.sql`). The Focus
page walks through connecting a bot. The bot token is entered only in the Supabase SQL editor and, like the chat id, stays in the
private `push` schema. `select push.telegram_off();` disconnects it. Message times are in US Eastern; change that with
`update push.telegram set time_zone = 'America/Chicago' where id;`.

**Project check-ins:** at the times you pick (10 AM, 5 PM and 7 PM to start with), the same job asks how one Now project is going (`0010_daily_reminder.sql`, `0011_project_checkins.sql`).
The projects take turns, longest ago first. Tapping it opens `#checkin/<project id>/<number>`: the AI chat, already asking about that project. There, steps, milestones,
deadlines and finished steps J states are saved right away, each with an Undo. The AI's own ideas, and everything in other chats, still wait for a tap.
The times and an off switch are on the Focus page.

**iPhone and iPad:** Apple only allows website notifications for a site on the Home Screen (iOS 16.4 or later). The Focus page shows
the steps there. `public/manifest.webmanifest` and the icons in `public/` make it open like an app.

Limits of browser notifications on computers: the browser must be running, at least in the background (otherwise the notification arrives when it next opens). A free
Supabase project pauses after about a week without use, and notifications stop until it is resumed.

## GitHub sync

Link a project to its repo on the project page. The site checks linked repos when it is opened (at most every 15 minutes each) or when
**Sync now** is pressed. `api/github.ts` reads GitHub, and `github_apply` (`supabase/migrations/0012_github_sync.sql`) saves the result in one step.

| On GitHub | On the site |
|---|---|
| A pull request is merged | A dated update, with a link |
| A merged pull request has a line `Step: <exact step name>`, or that name as its title | The step is ticked off |
| An issue is open | A problem. Labels with critical, high or low set the severity |
| An issue is closed | Its problem is marked solved |
| Any branch is pushed | The project's "last updated" date moves |

It only reads from GitHub, and brings each thing in once: a step un-ticked or a problem deleted on the site stays that way.

**Key:** public repos work without one, but GitHub allows very few requests that way. Create a
[fine-grained token](https://github.com/settings/personal-access-tokens/new?name=Project+site+sync&expires_in=366) with access to public repositories only,
and save it in Vercel as `GITHUB_TOKEN`, then redeploy. When it expires, sync says so.

**Private repos:** without the lock, anything synced can be read by anyone with the link. A private repo is refused unless its
name is in the Vercel variable `GITHUB_PRIVATE_REPOS` (`owner/one, owner/two`), which visitors can't change. The token then also needs those repos
selected, with read access to **Issues** and **Pull requests**.

## Local development

```bash
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

`npm run dev` serves the app only. To try the assistant locally, use `npx vercel dev` with the two
variables above in `.env.local`. Tests: `npm test`.

## Coming next

AI roadmap, Reminders.
