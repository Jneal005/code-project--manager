-- 0003: Priority lanes and project details (2026-12-21).
-- Adds columns only. Nothing is deleted or reset; existing projects get blanks.
--   lane            Now / Next / Later / Parked / Dropped (blank = not in a lane yet)
--   lane_position   order inside the lane (1 = first)
--   lane_suggested  true = Claude's suggested order, J hasn't confirmed it
--   focus_role      main / side / background (J's "one of each" rule)
--   key_features    one feature per line
--   status_note     J's own words on where the project stands
--   notes           other context J gave (where it lives, who to pitch, ...)

alter table public.projects
  add column if not exists lane text check (lane in ('now','next','later','parked','dropped')),
  add column if not exists lane_position int,
  add column if not exists lane_suggested boolean not null default false,
  add column if not exists focus_role text check (focus_role in ('main','side','background')),
  add column if not exists key_features text not null default '',
  add column if not exists status_note text not null default '',
  add column if not exists notes text not null default '';
