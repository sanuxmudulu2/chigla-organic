-- Scene state: the last clip used for each scene of each offer, so a new render batch doesn't
-- immediately repeat the very last pick from the previous one.
--
-- Purpose: the render step (lib/render.ts) reads and writes this. Nothing in the browser
--          reads or writes it.
-- Writes:  the render step (server, secret key) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

create table public.scene_state (
  offer text not null,
  scene text not null,
  last_file_id text not null,
  updated_at timestamptz not null default now(),
  primary key (offer, scene)
);

alter table public.scene_state enable row level security;
