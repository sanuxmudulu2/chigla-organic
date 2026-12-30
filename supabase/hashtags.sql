-- Hashtags: three pools. Every post uses 5 tags total - 1 broad tag (random), 2 company tags
-- (for whichever offer is active), 2 product tags (whichever are turned on right now).
--
-- Purpose: the Text page (hashtags card). Turn a tag off with active = false instead of
--          deleting it. See lib/content.ts composePostText for the selection logic.
-- Writes:  the Text page (server, secret key) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run again, and safe to run against the older one-pool version of this table: the
-- "add column if not exists" lines below bring an existing table up to date without losing data.

create table if not exists public.hashtags (
  id bigint generated always as identity primary key,
  tag text not null check (char_length(tag) between 2 and 100),  -- includes the #
  category text not null default 'product' check (category in ('broad', 'company', 'product')),
  offer text,  -- required for 'company' tags (which Clips/<name> offer this belongs to); unused otherwise
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.hashtags add column if not exists category text not null default 'product' check (category in ('broad', 'company', 'product'));
alter table public.hashtags add column if not exists offer text;

alter table public.hashtags enable row level security;
