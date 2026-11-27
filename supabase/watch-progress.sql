-- Cloud-backed, profile-scoped episode/movie progress for Grand Line.
-- Safe to re-run: existing progress rows and the table are preserved.
begin;

create table if not exists public.qwerty_watch_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  title_key text not null check (title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12})$'),
  season integer not null,
  episode integer not null,
  title jsonb not null check (jsonb_typeof(title) = 'object' and octet_length(title::text) <= 32000),
  progress_seconds integer not null default 0 check (progress_seconds between 0 and 86400),
  duration_seconds integer check (duration_seconds between 1 and 86400),
  completed boolean not null default false,
  dismissed boolean not null default false,
  source text not null check (source in ('manual','provider')),
  updated_at timestamptz not null default clock_timestamp(),
  constraint qwerty_watch_progress_profile_owner_fk
    foreign key (user_id, profile_id) references public.qwerty_profiles(user_id, id) on delete cascade,
  constraint qwerty_watch_progress_episode_key
    primary key (user_id, profile_id, title_key, season, episode),
  constraint qwerty_watch_progress_media_position
    check (
      (title_key like 'movie:%' and season = 0 and episode = 0)
      or (title_key like 'tv:%' and season between 1 and 1000 and episode between 1 and 10000)
    )
);

create index if not exists qwerty_watch_progress_profile_updated_idx
  on public.qwerty_watch_progress(profile_id, updated_at desc);

alter table public.qwerty_watch_progress enable row level security;
revoke all on public.qwerty_watch_progress from public, anon, authenticated;
grant all on public.qwerty_watch_progress to service_role;

commit;
