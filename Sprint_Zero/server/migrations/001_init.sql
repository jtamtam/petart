-- PetArt schema. Safe to run many times.

create table if not exists public.uploads (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid null references auth.users(id) on delete set null,
  guest_id     uuid null,
  storage_path text not null,
  dog_check    jsonb not null,
  created_at   timestamptz not null default now()
);

create table if not exists public.portraits (
  id             uuid primary key default gen_random_uuid(),
  upload_id      uuid not null references public.uploads(id) on delete cascade,
  user_id        uuid null references auth.users(id) on delete set null,
  guest_id       uuid null,
  background     text not null check (background in ('black', 'white', 'red', 'green', 'blue')),
  storage_path   text not null,
  width          int not null,
  height         int not null,
  prompt_version text not null,
  created_at     timestamptz not null default now()
);

create sequence if not exists public.order_number_seq start with 1001;

create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique default ('PA-' || nextval('public.order_number_seq')),
  portrait_id      uuid not null references public.portraits(id),
  user_id          uuid null references auth.users(id) on delete set null,
  guest_id         uuid null,
  print_size       text not null check (print_size in ('8x10', '12x16', '18x24')),
  background       text not null check (background in ('black', 'white', 'red', 'green', 'blue')),
  customer_name    text not null,
  customer_email   text not null,
  ship_line1       text not null,
  ship_line2       text null,
  ship_city        text not null,
  ship_postal_code text not null,
  ship_country     text not null,
  status           text not null default 'confirmed' check (status in ('confirmed', 'emailed', 'email_failed')),
  email_error      text null,
  created_at       timestamptz not null default now()
);

create table if not exists public.rate_limit_events (
  id         bigserial primary key,
  kind       text not null check (kind in ('check', 'generate')),
  subject    text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_lookup on public.rate_limit_events (kind, subject, created_at);
create index if not exists uploads_owner on public.uploads (user_id, guest_id);
create index if not exists portraits_upload on public.portraits (upload_id, created_at);
create index if not exists portraits_owner on public.portraits (user_id, guest_id);
create index if not exists orders_owner on public.orders (user_id, guest_id);

-- Row-level security on, with no policies: the publishable key alone can read nothing.
alter table public.uploads enable row level security;
alter table public.portraits enable row level security;
alter table public.orders enable row level security;
alter table public.rate_limit_events enable row level security;

-- The server uses the secret key (service_role), which bypasses RLS but still needs grants.
grant usage on schema public to service_role;
grant all on public.uploads, public.portraits, public.orders, public.rate_limit_events to service_role;
grant usage, select on sequence public.order_number_seq, public.rate_limit_events_id_seq to service_role;
