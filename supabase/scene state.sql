-- Scene state: the last clip used for each scene of each offer (and, for Shopping/Unboxing,
-- each product), so a new render batch doesn't immediately repeat the very last pick from the
-- previous one. Entry and Checkout are offer-level, so their rows use product = ''.
--
-- Purpose: the render step (lib/render.ts) reads and writes this. Nothing in the browser
--          reads or writes it.
-- Writes:  the render step (server, secret key) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again, including on
-- a table created before products existed - the two `alter table` statements below are no-ops
-- once applied.

create table if not exists public.scene_state (
  offer text not null,
  product text not null default '',
  scene text not null,
  last_file_id text not null,
  updated_at timestamptz not null default now()
);

alter table public.scene_state add column if not exists product text not null default '';
alter table public.scene_state drop constraint if exists scene_state_pkey;
alter table public.scene_state add primary key (offer, product, scene);

alter table public.scene_state enable row level security;
