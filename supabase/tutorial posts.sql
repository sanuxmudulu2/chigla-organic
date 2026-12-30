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
  post_url text,                   -- the live post's own link, once the platform releases it (TikTok can take hours)
  platform_post_id text,           -- the platform's own post/video id, same timing as post_url
  post_id_resolved_late boolean not null default false,
  status text not null default 'pending',  -- pending | success | failed | flagged
  posted_at timestamptz,
  last_checked_at timestamptz,
  flagged_at timestamptz,
  replaced_count integer not null default 0,  -- how many times you've manually reposted this slot
  last_views integer,
  last_likes integer,
  views_baseline integer not null default 0,        -- the account's total post views, as of the last flag check
  tutorial_views_baseline integer,                  -- the tutorial post's own views, as of the last flag check
  error text,
  primary key (username, platform)
);

alter table public.tutorial_posts add column if not exists post_url text;
alter table public.tutorial_posts add column if not exists platform_post_id text;
alter table public.tutorial_posts add column if not exists post_id_resolved_late boolean not null default false;
alter table public.tutorial_posts add column if not exists last_views integer;
alter table public.tutorial_posts add column if not exists last_likes integer;
alter table public.tutorial_posts add column if not exists views_baseline integer not null default 0;
alter table public.tutorial_posts add column if not exists tutorial_views_baseline integer;

alter table public.tutorial_posts enable row level security;
