-- Rendered videos: the combined videos the render step produces, one row per post.
--
-- Purpose: the Post page lists these so each one can be previewed and sent. Records which
--          product and clips went into it, whether it ends in Checkout or Unboxing, and the
--          finished video's URL in Vercel Blob storage.
-- Volume:  up to 25 rows per day.
-- Writes:  the render step (server, secret key) only.
-- Reads:   the Post page (server) only.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again, including on
-- a table created before products/Unboxing existed - the `alter table` statements below are
-- no-ops once applied.

create table if not exists public.rendered_videos (
  id bigint generated always as identity primary key,
  post_date date not null,
  post_number smallint not null,  -- 1 to (sessions x accounts), same numbering as post_log
  session smallint not null,
  account smallint not null,
  offer text not null,
  product text not null default '',
  video_type text not null default 'checkout',  -- 'checkout' | 'unboxing' - which ending clip went in
  hook_text text not null,
  blob_url text not null,
  entry_name text,
  shopping_name text,
  checkout_name text,             -- set when video_type = 'checkout'
  unboxing_name text,             -- set when video_type = 'unboxing'
  created_at timestamptz not null default now(),
  unique (post_date, post_number)
);

alter table public.rendered_videos add column if not exists product text not null default '';
alter table public.rendered_videos add column if not exists video_type text not null default 'checkout';
alter table public.rendered_videos add column if not exists unboxing_name text;

alter table public.rendered_videos enable row level security;
