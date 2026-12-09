-- Rendered videos: the combined videos the render step produces, one row per post.
--
-- Purpose: the Create page lists these so each one can be previewed and sent. Records which
--          clips and hook went into it, and the finished video's URL in Vercel Blob storage.
-- Volume:  up to 25 rows per day.
-- Writes:  the render step (server, secret key) only.
-- Reads:   the Create page (server) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

create table public.rendered_videos (
  id bigint generated always as identity primary key,
  post_date date not null,
  post_number smallint not null,  -- 1 to (sessions x accounts), same numbering as post_log
  session smallint not null,
  account smallint not null,
  offer text not null,
  hook_text text not null,
  blob_url text not null,
  entry_name text,
  shopping_name text,
  checkout_name text,             -- which clip went in, for a human to double check
  created_at timestamptz not null default now(),
  unique (post_date, post_number)
);

alter table public.rendered_videos enable row level security;
