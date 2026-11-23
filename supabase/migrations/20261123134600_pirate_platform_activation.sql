-- Additive activation for the existing fourteen-table QWERTY deployment.
-- Created with Supabase CLI 3.3.0; apply in one migration transaction.
-- SQL editor execution must wrap this file in BEGIN/COMMIT.
-- No account/profile/save/history/settings rows are backfilled, renamed, deleted, or seeded.
-- Function bodies only run on future authenticated API calls.
-- Capture the read-only platform-activation-preflight.sql output before/after activation.
set local lock_timeout='5s';
set local statement_timeout='60s';

do $$
declare required_table text; expected record; observed_type text;
begin
  foreach required_table in array array[
    'qwerty_members','qwerty_profiles','qwerty_login_attempts','qwerty_member_permissions',
    'qwerty_watchlist','qwerty_watch_history','qwerty_recommendation_feedback','qwerty_recommendation_cache',
    'qwerty_global_content_rules','qwerty_collections','qwerty_audit_logs',
    'qwerty_analytics_events','qwerty_announcements','qwerty_platform_config'
  ] loop
    if to_regclass('public.'||required_table) is null then
      raise exception 'Activation requires existing public.%: use README fresh setup for a new database',required_table;
    end if;
    if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||required_table))
      or has_table_privilege('anon','public.'||required_table,'select,insert,update,delete')
      or has_table_privilege('authenticated','public.'||required_table,'select,insert,update,delete') then
      raise exception 'Activation requires private existing table public.%: review RLS and client grants',required_table;
    end if;
  end loop;
  for expected in select * from(values
    ('qwerty_members','user_id','uuid'),('qwerty_members','username','text'),('qwerty_members','active','boolean'),('qwerty_members','role','text'),
    ('qwerty_profiles','id','uuid'),('qwerty_profiles','user_id','uuid'),('qwerty_profiles','name','text'),('qwerty_profiles','is_primary','boolean'),('qwerty_profiles','password_hash','text'),
    ('qwerty_watchlist','profile_id','uuid'),('qwerty_watchlist','user_id','uuid'),
    ('qwerty_platform_config','id','boolean'),('qwerty_platform_config','settings','jsonb'),
    ('qwerty_announcements','body','text'),('qwerty_announcements','title','text'),('qwerty_announcements','id','uuid'),
    ('qwerty_analytics_events','id','bigint'),('qwerty_analytics_events','user_id','uuid'),('qwerty_analytics_events','username','text'),('qwerty_analytics_events','path','text'),('qwerty_analytics_events','event_type','text')
  ) as baseline(table_name,column_name,data_type) loop
    select c.data_type into observed_type from information_schema.columns c
      where c.table_schema='public' and c.table_name=expected.table_name and c.column_name=expected.column_name;
    if observed_type is distinct from expected.data_type then
      raise exception 'Unexpected activation baseline for %.%: expected %, found %',expected.table_name,expected.column_name,expected.data_type,observed_type;
    end if;
  end loop;
end;
$$;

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

-- Enforce existing advertised name uniqueness only when it needs no data cleanup.
do $$
begin
  if exists(select 1 from public.qwerty_profiles group by user_id,lower(btrim(name)) having count(*)>1) then
    raise notice 'Profile-name index skipped: existing duplicates require separate review; no names changed';
  else
    create unique index if not exists qwerty_profiles_user_unique_name_idx
      on public.qwerty_profiles(user_id,lower(btrim(name)));
  end if;
end;
$$;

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

create or replace function public.qwerty_clear_watch_history(owner_id uuid,target_profile uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.qwerty_profiles p join public.qwerty_members m on m.user_id=p.user_id
    where p.id=target_profile and p.user_id=owner_id and m.active and m.role in ('admin','viewer')) then
    raise exception 'Profile access required' using errcode='42501';
  end if;
  delete from public.qwerty_watch_history where user_id=owner_id and profile_id=target_profile;
  delete from public.qwerty_watch_progress where user_id=owner_id and profile_id=target_profile;
  delete from public.qwerty_recommendation_cache where user_id=owner_id and profile_id=target_profile;
  return true;
end;
$$;
revoke all on function public.qwerty_clear_watch_history(uuid,uuid) from public,anon,authenticated;
grant execute on function public.qwerty_clear_watch_history(uuid,uuid) to service_role;

create or replace function public.qwerty_replace_global_content_rules(actor_id uuid, new_rules jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare saved_count integer;
begin
  if not exists (select 1 from public.qwerty_members where user_id = actor_id and role = 'admin' and active) then
    raise exception 'Admin access required';
  end if;
  if new_rules is null or jsonb_typeof(new_rules) <> 'array' or jsonb_array_length(new_rules) > 500 then
    raise exception 'Invalid global rules';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(new_rules) as rule(rule_type text, rule_value text, effect text, active boolean)
    where rule_type is null or rule_type not in ('title','tmdbid','media_type','genre','language','country')
      or rule_value is null or length(trim(rule_value)) not between 1 and 120
      or effect is null or effect not in ('allow','deny')
      or (rule_type = 'media_type' and rule_value not in ('movie','tv'))
      or (rule_type = 'tmdbid' and rule_value !~ '^[1-9][0-9]{0,11}$')
      or (rule_type = 'title' and rule_value !~ '^(movie|tv):([1-9][0-9]{0,11}|tt[0-9]{6,12})$')
      or (rule_type = 'language' and rule_value !~ '^[a-zA-Z]{2,3}$')
      or (rule_type = 'country' and rule_value !~ '^[a-zA-Z]{2}$')
  ) or exists (
    select 1 from jsonb_array_elements(new_rules) as rule
    where rule ? 'active' and jsonb_typeof(rule->'active') <> 'boolean'
  ) then raise exception 'Invalid global rule'; end if;
  lock table public.qwerty_global_content_rules in share row exclusive mode;
  delete from public.qwerty_global_content_rules;
  insert into public.qwerty_global_content_rules(rule_type, rule_value, effect, active, created_by)
    select rule_type, trim(rule_value), effect, coalesce(active, true), actor_id
    from jsonb_to_recordset(new_rules) as rule(rule_type text, rule_value text, effect text, active boolean);
  get diagnostics saved_count = row_count;
  return saved_count;
end;
$$;
revoke all on function public.qwerty_replace_global_content_rules(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.qwerty_replace_global_content_rules(uuid, jsonb) to service_role;

-- Reuse the existing singleton settings contract; preserve unrelated settings on maintenance edits.
create table if not exists public.qwerty_platform_config (
  id boolean primary key default true check(id=true),
  settings jsonb not null default '{"homepageNotice":"","maintenanceMode":false,"registrationEnabled":false}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.qwerty_platform_config enable row level security;
revoke all on public.qwerty_platform_config from public,anon,authenticated;
grant all on public.qwerty_platform_config to service_role;

create or replace function public.qwerty_set_platform_maintenance(actor_id uuid,maintenance_settings jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare normalized jsonb;
begin
  if not exists(select 1 from public.qwerty_members where user_id=actor_id and role='admin' and active) then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  if maintenance_settings is null or jsonb_typeof(maintenance_settings)<>'object'
    or jsonb_typeof(maintenance_settings->'enabled') is distinct from 'boolean'
    or jsonb_typeof(maintenance_settings->'message') is distinct from 'string'
    or length(maintenance_settings->>'message')>300
    or (maintenance_settings->'enabled'='true'::jsonb and length(btrim(maintenance_settings->>'message'))=0)
    or octet_length(maintenance_settings::text)>4096 then
    raise exception 'Invalid maintenance settings';
  end if;
  if (maintenance_settings->>'startsAt')::timestamptz is not null
    and (maintenance_settings->>'endsAt')::timestamptz is not null
    and (maintenance_settings->>'endsAt')::timestamptz <= (maintenance_settings->>'startsAt')::timestamptz then
    raise exception 'Maintenance end must follow start';
  end if;
  normalized=jsonb_build_object('enabled',maintenance_settings->'enabled','message',btrim(maintenance_settings->>'message'),
    'startsAt',maintenance_settings->'startsAt','endsAt',maintenance_settings->'endsAt');
  insert into public.qwerty_platform_config(id,settings,updated_at,updated_by)
    values(true,jsonb_build_object('maintenance',normalized,'maintenanceMode',normalized->'enabled',
      'maintenanceMessage',normalized->>'message'),clock_timestamp(),actor_id)
    on conflict(id) do update set settings=qwerty_platform_config.settings||excluded.settings,
      updated_at=excluded.updated_at,updated_by=excluded.updated_by;
  return normalized;
end;
$$;
revoke all on function public.qwerty_set_platform_maintenance(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.qwerty_set_platform_maintenance(uuid,jsonb) to service_role;

create table if not exists public.qwerty_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  severity text not null default 'info'
);
alter table public.qwerty_announcements add column if not exists updated_at timestamptz not null default now();
alter table public.qwerty_announcements add column if not exists severity text not null default 'info';
do $$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.qwerty_announcements'::regclass and conname='qwerty_announcements_content_check') then
    alter table public.qwerty_announcements add constraint qwerty_announcements_content_check check (
      char_length(title) between 1 and 100 and char_length(body) between 1 and 1000
      and severity in ('info','warning','success') and (starts_at is null or ends_at is null or ends_at>starts_at)
    ) not valid;
  end if;
end;
$$;
create index if not exists qwerty_announcements_schedule_idx on public.qwerty_announcements(active,starts_at,ends_at);
alter table public.qwerty_announcements enable row level security;
revoke all on public.qwerty_announcements from public,anon,authenticated;
grant all on public.qwerty_announcements to service_role;

create table if not exists public.qwerty_analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  event_type text not null,
  path text not null check(path like '/%' and length(path)<=180),
  created_at timestamptz not null default now()
);
alter table public.qwerty_analytics_events add column if not exists profile_id uuid;
alter table public.qwerty_analytics_events add column if not exists title_key text;
alter table public.qwerty_analytics_events add column if not exists media_type text;
alter table public.qwerty_analytics_events add column if not exists server text;
alter table public.qwerty_analytics_events drop constraint if exists qwerty_analytics_events_event_type_check;
alter table public.qwerty_analytics_events add constraint qwerty_analytics_events_event_type_check
  check(event_type in ('page_view','player_open','server_change','playback_error','manual_completion','progress','provider_play'));
do $$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.qwerty_analytics_events'::regclass and conname='qwerty_analytics_profile_owner_fk') then
    alter table public.qwerty_analytics_events add constraint qwerty_analytics_profile_owner_fk
      foreign key(user_id,profile_id) references public.qwerty_profiles(user_id,id) on delete cascade;
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.qwerty_analytics_events'::regclass and conname='qwerty_analytics_fields_check') then
    alter table public.qwerty_analytics_events add constraint qwerty_analytics_fields_check check (
      (title_key is null or title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12})$')
      and (media_type is null or media_type in ('movie','tv'))
      and (title_key is null or media_type is null or media_type=split_part(title_key,':',1))
      and (server is null or char_length(server)<=80)
    ) not valid;
  end if;
end;
$$;
create index if not exists qwerty_analytics_created_idx on public.qwerty_analytics_events(created_at desc);
create index if not exists qwerty_analytics_profile_created_idx on public.qwerty_analytics_events(profile_id,created_at desc);
alter table public.qwerty_analytics_events enable row level security;
revoke all on public.qwerty_analytics_events from public,anon,authenticated;
grant all on public.qwerty_analytics_events to service_role;

create or replace function public.qwerty_record_activity(owner_id uuid,selected_profile uuid,event_kind text,
  selected_title text,selected_media text,selected_server text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare member_username text; event_path text;
begin
  perform 1 from public.qwerty_profiles where id=selected_profile and user_id=owner_id for update;
  if not found then raise exception 'Profile access required' using errcode='42501'; end if;
  select username into member_username from public.qwerty_members
    where user_id=owner_id and active and role in ('admin','viewer');
  if not found then raise exception 'Active account required' using errcode='42501'; end if;
  if event_kind not in ('page_view','player_open','server_change','playback_error','manual_completion','progress','provider_play')
    or event_kind is null then raise exception 'Invalid activity event'; end if;
  if (select count(*) from public.qwerty_analytics_events where profile_id=selected_profile
    and created_at>=clock_timestamp()-interval '60 seconds')>=30 then return false; end if;
  event_path=case when selected_title is null then '/' else '/'||split_part(selected_title,':',1)||'/'||split_part(selected_title,':',3) end;
  insert into public.qwerty_analytics_events(user_id,username,profile_id,event_type,path,title_key,media_type,server)
    values(owner_id,member_username,selected_profile,event_kind,event_path,selected_title,selected_media,selected_server);
  return true;
end;
$$;
revoke all on function public.qwerty_record_activity(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.qwerty_record_activity(uuid,uuid,text,text,text,text) to service_role;
