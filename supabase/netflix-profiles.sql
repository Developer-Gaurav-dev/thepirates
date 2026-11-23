-- Netflix-style profiles and profile-scoped viewing data for Grand Line.
-- Additive migration: existing accounts and watchlists are preserved.
begin;

create table if not exists public.qwerty_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 32),
  avatar text not null default 'blue',
  is_kids boolean not null default false,
  is_primary boolean not null default false,
  password_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
alter table public.qwerty_profiles add column if not exists is_primary boolean not null default false;
alter table public.qwerty_profiles add column if not exists password_hash text;

-- Existing accounts get a stable Main Profile (their earliest profile).
with ranked as (
  select id, row_number() over (partition by user_id order by created_at, id) as position
  from public.qwerty_profiles
)
update public.qwerty_profiles p set is_primary = true from ranked r where p.id = r.id and r.position = 1
  and not exists (select 1 from public.qwerty_profiles x where x.user_id = p.user_id and x.is_primary);

create unique index if not exists qwerty_profiles_one_primary_per_user_idx
  on public.qwerty_profiles(user_id) where is_primary;

create index if not exists qwerty_profiles_user_created_idx
  on public.qwerty_profiles(user_id, created_at);

create table if not exists public.qwerty_watch_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  title_key text not null check (title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12})$'),
  title jsonb not null check (jsonb_typeof(title) = 'object' and octet_length(title::text) <= 32000),
  media_type text not null check (media_type in ('movie','tv')),
  season integer check (season is null or season >= 1),
  episode integer check (episode is null or episode >= 1),
  progress_seconds integer not null default 0 check (progress_seconds >= 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds > 0),
  completed boolean not null default false,
  last_watched_at timestamptz not null default now(),
  device_label text,
  constraint qwerty_history_profile_owner_fk
    foreign key (user_id, profile_id) references public.qwerty_profiles(user_id, id) on delete cascade
);
create index if not exists qwerty_history_profile_recent_idx
  on public.qwerty_watch_history(profile_id, last_watched_at desc);
create index if not exists qwerty_history_user_recent_idx
  on public.qwerty_watch_history(user_id, last_watched_at desc);

-- Existing watchlists become profile-scoped; a default profile is created lazily by the API.
alter table public.qwerty_watchlist add column if not exists profile_id uuid;

-- Create Main Profiles for provisioned accounts and preserve their existing saved titles.
insert into public.qwerty_profiles(user_id,name,avatar,is_primary)
select m.user_id, m.username, 'blue', true
from public.qwerty_members m
where not exists (select 1 from public.qwerty_profiles p where p.user_id = m.user_id);

update public.qwerty_watchlist w
set profile_id = p.id
from public.qwerty_profiles p
where w.user_id = p.user_id and p.is_primary and w.profile_id is null;

-- A title can now be saved independently by each profile in the same account.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.qwerty_watchlist'::regclass
      and conname = 'qwerty_watchlist_pkey'
      and pg_get_constraintdef(oid) = 'PRIMARY KEY (user_id, title_key)'
  ) then
    alter table public.qwerty_watchlist drop constraint qwerty_watchlist_pkey;
  end if;
end;
$$;
create unique index if not exists qwerty_watchlist_user_profile_title_key_idx
  on public.qwerty_watchlist(user_id, profile_id, title_key);
create index if not exists qwerty_watchlist_profile_idx on public.qwerty_watchlist(profile_id, title_key);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.qwerty_watchlist'::regclass
      and conname = 'qwerty_watchlist_profile_owner_fk'
  ) then
    alter table public.qwerty_watchlist
      add constraint qwerty_watchlist_profile_owner_fk
      foreign key (user_id, profile_id) references public.qwerty_profiles(user_id, id) on delete cascade;
  end if;
end;
$$;

alter table public.qwerty_profiles enable row level security;
alter table public.qwerty_watch_history enable row level security;
revoke all on public.qwerty_profiles, public.qwerty_watch_history from public, anon, authenticated;
grant all on public.qwerty_profiles, public.qwerty_watch_history to service_role;

-- Serialize inserts per account so two simultaneous requests cannot exceed five profiles.
create or replace function public.qwerty_check_profile_limit()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.user_id = new.user_id then return new; end if;
  perform 1 from public.qwerty_members where user_id = new.user_id for update;
  if not found then
    raise exception 'Profile account must be provisioned' using errcode = '23503';
  end if;
  if (select count(*) from public.qwerty_profiles where user_id = new.user_id) >= 5 then
    raise exception 'qwerty_profiles_account_limit: You can have up to 5 profiles per account.'
      using errcode = '23514', constraint = 'qwerty_profiles_account_limit';
  end if;
  return new;
end;
$$;
revoke all on function public.qwerty_check_profile_limit() from public, anon, authenticated;
grant execute on function public.qwerty_check_profile_limit() to service_role;
drop trigger if exists qwerty_profiles_account_limit on public.qwerty_profiles;
create trigger qwerty_profiles_account_limit
  before insert or update of user_id on public.qwerty_profiles
  for each row execute function public.qwerty_check_profile_limit();

commit;
