-- PetArt v2, one photo per portrait (2026-12-02). Additive, and safe to run many times:
-- migrate.js runs every file in migrations/ on every run.

-- 1. Photos: the capture date and the lens, read from the original upload before re-encoding.
--    Never returned to the client.
alter table public.photos add column if not exists taken_at timestamptz null;
alter table public.photos add column if not exists focal35 int null;

-- 2. Portraits: one photo each. From now on v2 rows are the ones with photo_id set;
--    photo_ids is no longer written (old rows keep it, as history).
alter table public.portraits add column if not exists photo_id uuid null;
update public.portraits
  set photo_id = photo_ids[1]
  where photo_id is null and photo_ids is not null and cardinality(photo_ids) >= 1;
create index if not exists portraits_photo_id on public.portraits (photo_id);

-- The same-dog check is gone, so its failure code goes too. Rows are changed BEFORE the
-- check is replaced, so the new check never meets an old value.
update public.portraits set failure = 'generation_failed' where failure = 'different_dogs';
alter table public.portraits drop constraint if exists portraits_failure_check;
alter table public.portraits add constraint portraits_failure_check
  check (failure is null or failure = 'generation_failed');

-- 3. Orders: no colour any more. v2 orders store null; v1 rows keep theirs.
alter table public.orders alter column background drop not null;

-- 4. Spend: which provider a row is from. Every existing row is an OpenAI call.
alter table public.spend_events add column if not exists provider text not null default 'openai';
alter table public.spend_events drop constraint if exists spend_events_provider_check;
alter table public.spend_events add constraint spend_events_provider_check
  check (provider in ('openai', 'google'));
create index if not exists spend_events_day_provider on public.spend_events (day, provider);

-- Let the Supabase API see the new columns straight away.
notify pgrst, 'reload schema';
