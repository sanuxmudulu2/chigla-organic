-- Settings: the dashboard's editable values, one row per setting.
--
-- Purpose: session times, stagger, posting on/off, and privacy defaults. The Settings page reads
--          and writes this table (the active offer/product are read/written from the Post page
--          instead).
-- Writes:  the Settings page (server, secret key). Nothing in the browser can touch it.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

create table if not exists public.settings (
  key text primary key,                 -- e.g. 'session_times'
  value jsonb not null,                 -- the setting's value, stored as JSON
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;

-- Starting values. Safe to run again: existing rows are left alone.
insert into public.settings (key, value) values
  ('session_times', '["07:00","10:00","13:00","18:00","21:00"]'),  -- New York time, HH:MM, max 5
  ('stagger_minutes', '5'),                                         -- gap between accounts in a session
  ('posting_enabled', 'true'),                                      -- false pauses all posting
  ('tiktok_privacy', '"SELF_ONLY"'),                                -- SELF_ONLY = only you can see it
  ('youtube_privacy', '"private"'),                                 -- private | unlisted | public
  ('active_offer', '""'),                                           -- which Offers/<name> folder to render from
  ('active_product', '""'),                                         -- which Shopping/<name> sub-folder to render from
  ('unboxing_count', '7'),                                          -- of today's videos, how many end in Unboxing
  ('viral_tiers', '{"tiktok":[3000,10000,50000],"instagram":[3000,10000,50000],"youtube":[3000,10000,50000],"facebook":[3000,10000,50000]}')
                                                                     -- per platform: [Trending, Potential viral, Viral] view thresholds
on conflict (key) do nothing;

-- If you ran an older version of this file, a leftover 'tags_per_platform' row may still be
-- here - harmless, the app no longer reads it. Delete it if you'd like a clean table:
-- delete from public.settings where key = 'tags_per_platform';
