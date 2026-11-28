-- Grand Line user intelligence and viewing analytics.
-- Apply once in the Supabase SQL Editor. Safe to re-run.
begin;

create table if not exists public.qwerty_login_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  logged_in_at timestamptz not null default now(),
  country text,
  region text,
  city text,
  device_type text not null default 'Unknown',
  device_model text,
  operating_system text not null default 'Unknown',
  browser text not null default 'Unknown',
  ip_masked text
);
create index if not exists qwerty_login_events_user_time_idx
  on public.qwerty_login_events(user_id, logged_in_at desc);
create index if not exists qwerty_login_events_time_idx
  on public.qwerty_login_events(logged_in_at desc);

create table if not exists public.qwerty_watch_activity_events (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  title_key text not null check (title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12})$'),
  title jsonb not null check (jsonb_typeof(title) = 'object' and octet_length(title::text) <= 32000),
  active_seconds integer not null check (active_seconds between 1 and 45),
  recorded_at timestamptz not null default now(),
  constraint qwerty_watch_activity_profile_owner_fk
    foreign key (user_id, profile_id) references public.qwerty_profiles(user_id, id) on delete cascade
);
create index if not exists qwerty_watch_activity_user_time_idx
  on public.qwerty_watch_activity_events(user_id, recorded_at desc);
create index if not exists qwerty_watch_activity_profile_time_idx
  on public.qwerty_watch_activity_events(profile_id, recorded_at desc);

alter table public.qwerty_login_events enable row level security;
alter table public.qwerty_watch_activity_events enable row level security;
revoke all on public.qwerty_login_events from public, anon, authenticated;
revoke all on public.qwerty_watch_activity_events from public, anon, authenticated;
grant all on public.qwerty_login_events to service_role;
grant all on public.qwerty_watch_activity_events to service_role;

commit;
