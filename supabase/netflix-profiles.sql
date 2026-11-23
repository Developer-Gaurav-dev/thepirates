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
alter table public.qwerty_profiles add column if not exists preferences jsonb not null
  default '{"genres":[],"languages":[],"autoplayNext":false,"onboarded":false,"subtitleLanguage":"","audioLanguage":""}'::jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.qwerty_profiles'::regclass and conname='qwerty_profiles_preferences_check') then
    alter table public.qwerty_profiles add constraint qwerty_profiles_preferences_check check (
      jsonb_typeof(preferences)='object' and octet_length(preferences::text)<=4096
      and (not preferences ? 'genres' or case when jsonb_typeof(preferences->'genres')='array' then jsonb_array_length(preferences->'genres')<=8 else false end)
      and (not preferences ? 'languages' or case when jsonb_typeof(preferences->'languages')='array' then jsonb_array_length(preferences->'languages')<=6 else false end)
      and (not preferences ? 'autoplayNext' or jsonb_typeof(preferences->'autoplayNext')='boolean')
      and (not preferences ? 'onboarded' or jsonb_typeof(preferences->'onboarded')='boolean')
      and (not preferences ? 'subtitleLanguage' or (jsonb_typeof(preferences->'subtitleLanguage')='string' and preferences->>'subtitleLanguage' ~ '^([a-z]{2})?$'))
      and (not preferences ? 'audioLanguage' or (jsonb_typeof(preferences->'audioLanguage')='string' and preferences->>'audioLanguage' ~ '^([a-z]{2})?$'))
    ) not valid;
  end if;
end;
$$;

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

create table if not exists public.qwerty_watch_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  title_key text not null check (title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12})$'),
  season integer not null,
  episode integer not null,
  title jsonb not null check (jsonb_typeof(title)='object' and octet_length(title::text)<=32000),
  progress_seconds integer not null default 0 check (progress_seconds between 0 and 86400),
  duration_seconds integer check (duration_seconds between 1 and 86400),
  completed boolean not null default false,
  dismissed boolean not null default false,
  source text not null check (source in ('manual','provider')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id,profile_id,title_key,season,episode),
  constraint qwerty_progress_episode_check check (
    (title_key like 'movie:%' and season=0 and episode=0)
    or (title_key like 'tv:%' and season between 1 and 1000 and episode between 1 and 10000)
  ),
  constraint qwerty_progress_profile_owner_fk
    foreign key(user_id,profile_id) references public.qwerty_profiles(user_id,id) on delete cascade
);
create index if not exists qwerty_progress_profile_recent_idx on public.qwerty_watch_progress(profile_id,updated_at desc);
alter table public.qwerty_watch_progress enable row level security;
revoke all on public.qwerty_watch_progress from public,anon,authenticated;
grant all on public.qwerty_watch_progress to service_role;

create or replace function public.qwerty_save_watch_progress(
  owner_id uuid,target_profile uuid,target_key text,target_season integer,target_episode integer,
  snapshot jsonb,seconds integer,duration integer,is_completed boolean,is_dismissed boolean,
  event_source text,expected_updated_at timestamptz
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved public.qwerty_watch_progress%rowtype;
begin
  if not exists (select 1 from public.qwerty_profiles p join public.qwerty_members m on m.user_id=p.user_id
    where p.id=target_profile and p.user_id=owner_id and m.active and m.role in ('admin','viewer')) then
    raise exception 'Profile access required' using errcode='42501';
  end if;
  if expected_updated_at is null then
    insert into public.qwerty_watch_progress(user_id,profile_id,title_key,season,episode,title,progress_seconds,duration_seconds,completed,dismissed,source)
      values(owner_id,target_profile,target_key,target_season,target_episode,snapshot,seconds,duration,is_completed,is_dismissed,event_source)
      on conflict(user_id,profile_id,title_key,season,episode) do nothing returning * into saved;
  else
    update public.qwerty_watch_progress p set title=snapshot,progress_seconds=seconds,duration_seconds=duration,
      completed=is_completed,dismissed=is_dismissed,source=event_source,
      updated_at=greatest(clock_timestamp(),p.updated_at+interval '1 microsecond')
      where p.user_id=owner_id and p.profile_id=target_profile and p.title_key=target_key
        and p.season=target_season and p.episode=target_episode and p.updated_at=expected_updated_at
      returning p.* into saved;
  end if;
  if not found then return null; end if;
  return to_jsonb(saved);
end;
$$;
revoke all on function public.qwerty_save_watch_progress(uuid,uuid,text,integer,integer,jsonb,integer,integer,boolean,boolean,text,timestamptz) from public,anon,authenticated;
grant execute on function public.qwerty_save_watch_progress(uuid,uuid,text,integer,integer,jsonb,integer,integer,boolean,boolean,text,timestamptz) to service_role;

create or replace view public.qwerty_continue_watching with(security_invoker=true) as
  select distinct on(p.user_id,p.profile_id,p.title_key) p.*,split_part(p.title_key,':',1) as media_type
  from public.qwerty_watch_progress p
  order by p.user_id,p.profile_id,p.title_key,p.updated_at desc,p.season desc,p.episode desc;
revoke all on public.qwerty_continue_watching from public,anon,authenticated;
grant select on public.qwerty_continue_watching to service_role;

commit;
