-- Adds a manual "slot" number (1-5) to profile_settings, so the Post page's account-matching
-- stays stable even when a flagged account gets swapped out for a newly-connected one under the
-- same Upload-Post profile name change. Slot numbers are assigned by hand on the Accounts page.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.

alter table public.profile_settings add column if not exists slot integer;

-- Two profiles can't claim the same slot (nulls - "no slot assigned yet" - are unrestricted).
drop index if exists profile_settings_slot_idx;
create unique index profile_settings_slot_idx on public.profile_settings (slot) where slot is not null;
