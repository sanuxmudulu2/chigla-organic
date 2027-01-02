-- Post analytics: our own cache of each post's view/like counts from Upload-Post.
--
-- Purpose: the Home page's "today's views" and "viral watch" sections read this table instead of
--          calling Upload-Post directly - its live analytics endpoint is rate-limited to 100
--          requests per 5 minutes, account-wide, and that budget has to be shared across every
--          page view. lib/post-analytics.ts refreshes a few of the stalest rows at a time,
--          triggered from the browser while the Home page is open.
-- Volume:  up to 25 posts x 4 platforms = 100 rows per day.
-- Writes:  the analytics refresher (server, secret key) only.
-- Reads:   the Home page (server) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again after an
-- update - every statement below is idempotent (create/add "if not exists").

create table if not exists public.post_analytics (
  post_date date not null,
  post_number smallint not null,
  platform text not null
    check (platform in ('tiktok', 'instagram', 'youtube', 'facebook')),
  profile text not null,
  views bigint not null default 0,
  likes bigint not null default 0,
  prev_views bigint,              -- views as of the previous refresh, so the Home page can show momentum
  prev_fetched_at timestamptz,
  fetched_at timestamptz not null default now(),
  error text,                     -- set when the last refresh failed (e.g. post not public yet)
  primary key (post_date, post_number, platform)
);

-- views/likes above are Upload-Post's running lifetime totals, not a daily count. These two hold
-- the "views today" baseline lib/post-analytics.ts's refreshStalePostAnalytics rolls forward: the
-- post's views as of the start of baseline_date (New York time) - so "views gained today" is
-- views - baseline_views, summed across every post, once baseline_date = today.
alter table public.post_analytics add column if not exists baseline_views bigint;
alter table public.post_analytics add column if not exists baseline_date date;

alter table public.post_analytics enable row level security;
