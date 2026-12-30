-- Rendered videos: the videos the render step produces, one row per post.
--
-- Purpose: the Post page lists these so each one can be previewed and sent. Records which clip
--          and hook went into it, and the finished video's URL in Vercel Blob storage.
-- Volume:  up to 25 rows per day.
-- Writes:  the render step (server, secret key) only.
-- Reads:   the Post page (server) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again, including on
-- a table created before the Entry/Shopping/Checkout/Unboxing pipeline was replaced with ready-
-- made clips - the `alter table` statements below add/drop the right columns either way.

create table if not exists public.rendered_videos (
  id bigint generated always as identity primary key,
  post_date date not null,
  post_number smallint not null,  -- 1 to (sessions x accounts), same numbering as post_log
  session smallint not null,
  account smallint not null,
  offer text not null,
  clip_name text not null default '',
  hook_text text not null,
  blob_url text not null,
  created_at timestamptz not null default now(),
  unique (post_date, post_number)
);

alter table public.rendered_videos add column if not exists clip_name text not null default '';
alter table public.rendered_videos drop column if exists product;
alter table public.rendered_videos drop column if exists video_type;
alter table public.rendered_videos drop column if exists entry_name;
alter table public.rendered_videos drop column if exists shopping_name;
alter table public.rendered_videos drop column if exists checkout_name;
alter table public.rendered_videos drop column if exists unboxing_name;

alter table public.rendered_videos enable row level security;
