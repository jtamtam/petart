-- PetArt v2. Additive: every v1 row stays. Safe to run many times.

-- 1. Photos: one screened photo, stored as a re-encoded JPEG without metadata.
create table if not exists public.photos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid null references auth.users(id) on delete set null,
  guest_id     uuid null,
  storage_path text not null,
  width        int not null,
  height       int not null,
  "check"      jsonb not null, -- { model, verdict } ("check" is a reserved word, hence the quotes)
  created_at   timestamptz not null default now()
);

-- 2. Portraits: v1 columns become optional, v2 columns are added. v1 rows have photo_ids null.
alter table public.portraits
  alter column upload_id drop not null,
  alter column background drop not null,
  alter column storage_path drop not null,
  alter column width drop not null,
  alter column height drop not null,
  alter column prompt_version drop not null;

alter table public.portraits add column if not exists status text not null default 'ready';
alter table public.portraits add column if not exists failure text null;
alter table public.portraits add column if not exists photo_ids uuid[] null;
alter table public.portraits add column if not exists head_path text null;
alter table public.portraits add column if not exists engine text null;
alter table public.portraits add column if not exists metadata jsonb null;
alter table public.portraits add column if not exists error text null;

alter table public.portraits drop constraint if exists portraits_status_check;
alter table public.portraits add constraint portraits_status_check
  check (status in ('generating', 'ready', 'failed'));
alter table public.portraits drop constraint if exists portraits_failure_check;
alter table public.portraits add constraint portraits_failure_check
  check (failure is null or failure in ('different_dogs', 'generation_failed'));

-- 3. Orders: the new landscape sizes (v1 sizes stay valid for old rows) and the order file.
alter table public.orders drop constraint if exists orders_print_size_check;
alter table public.orders add constraint orders_print_size_check
  check (print_size in ('8x10', '12x16', '18x24', '12x8', '18x12', '24x16'));
alter table public.orders add column if not exists file_path text null;

-- 4. Spend: one row per metered OpenAI call, and OpenAI's own daily figure.
create table if not exists public.spend_events (
  id          bigserial primary key,
  day         date not null, -- UTC
  kind        text not null check (kind in ('photo_check', 'same_dog', 'portrait', 'other')),
  portrait_id uuid null,
  model       text not null,
  usage       jsonb not null,
  usd         numeric(10, 6) not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.openai_reported_spend (
  day        date primary key,
  usd        numeric(10, 4) not null,
  fetched_at timestamptz not null default now()
);

-- 5. Email helpers. Gmail aliases count as one address.
create or replace function public.normalize_email(addr text) returns text
language sql immutable security definer set search_path = ''
as $$
  select case
    when split_part(lower(trim(addr)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(trim(addr)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else lower(trim(addr))
  end
$$;

create or replace function public.email_account_exists(normalized text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from auth.users u where public.normalize_email(u.email) = normalized)
$$;

revoke execute on function public.normalize_email(text) from public, anon, authenticated;
revoke execute on function public.email_account_exists(text) from public, anon, authenticated;
grant execute on function public.normalize_email(text) to service_role;
grant execute on function public.email_account_exists(text) to service_role;

-- 6. Indexes.
create index if not exists photos_owner_time on public.photos (user_id, guest_id, created_at);
create index if not exists portraits_status_time on public.portraits (status, created_at);
create index if not exists portraits_owner_time on public.portraits (user_id, guest_id, created_at);
create index if not exists spend_events_day on public.spend_events (day);
create index if not exists spend_events_kind_time on public.spend_events (kind, created_at);

-- 7. Row-level security on, no policies: only the server's secret key can read or write.
alter table public.photos enable row level security;
alter table public.spend_events enable row level security;
alter table public.openai_reported_spend enable row level security;

grant all on public.photos, public.spend_events, public.openai_reported_spend to service_role;
grant usage, select on sequence public.spend_events_id_seq to service_role;

-- Let the Supabase API see the new tables and functions straight away.
notify pgrst, 'reload schema';
