-- 0009: Tags and card summaries (2026-12-23).
-- Adds two columns only. Nothing is deleted or reset; existing projects start with blanks.
--   tags     what kind of project it is (Game, Bot, AI, ...), J can edit them
--   summary  short text for the card; the full description is always kept as well

alter table public.projects
  add column if not exists tags text[] not null default '{}',
  add column if not exists summary text not null default '';

notify pgrst, 'reload schema';
