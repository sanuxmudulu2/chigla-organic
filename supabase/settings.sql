-- Settings: the dashboard's editable values, one row per setting.
--
-- Purpose: session times, stagger and posting on/off. The Settings page reads and writes this
--          table (the active offer is read/written from the Post page instead). Posts always go
--          out public now - there's no privacy setting any more.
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
  ('active_offer', '""'),                                           -- which Clips/<name> folder to render from
  ('viral_tiers', '{"tiktok":[3000,10000,50000],"instagram":[3000,10000,50000],"youtube":[3000,10000,50000],"facebook":[3000,10000,50000]}')
                                                                     -- per platform: [Trending, Potential viral, Viral] view thresholds
on conflict (key) do nothing;

-- If you ran an older version of this file, leftover 'tags_per_platform', 'tiktok_privacy',
-- 'youtube_privacy', 'active_product' or 'unboxing_count' rows may still be here - harmless, the
-- app no longer reads any of them. Delete them if you'd like a clean table:
-- delete from public.settings where key in ('tags_per_platform', 'tiktok_privacy', 'youtube_privacy', 'active_product', 'unboxing_count');
