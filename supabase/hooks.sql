-- Hooks: short lines of text burned onto the combined videos as on-screen text.
--
-- Purpose: the Text page (hooks card). One hook is picked per combined video, cycling so every
--          post in a day uses a different hook (see lib/scene-pick.ts). Turn a hook off with
--          active = false instead of deleting it.
-- Writes:  the Text page (server, secret key) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

create table public.hooks (
  id bigint generated always as identity primary key,
  text text not null check (char_length(text) between 1 and 200),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.hooks enable row level security;
