-- The current tutorial (pinned explainer) post for each account on each platform.
--
-- One row per (username, platform) - only the current tutorial, not a history. "flagged" means
-- the post-analytics call that used to succeed for this post started failing, which is our best
-- available signal that it was taken down (see lib/tutorial.ts for why this is a heuristic, not
-- a certainty, and what happens when it fires).
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.

create table if not exists public.tutorial_posts (
  username text not null,
  platform text not null,
  offer text not null,
  media_id text not null,          -- Drive file id of the photo/video used, from Clips/Tutorial/<offer>
  media_name text not null,
  media_kind text not null default 'image',  -- 'image' | 'video'
  upload_request_id text,
  status text not null default 'pending',  -- pending | success | failed | flagged
  posted_at timestamptz,
  last_checked_at timestamptz,
  flagged_at timestamptz,
  replaced_count integer not null default 0,  -- how many times auto-repost has fired for this slot
  error text,
  primary key (username, platform)
);

alter table public.tutorial_posts enable row level security;
