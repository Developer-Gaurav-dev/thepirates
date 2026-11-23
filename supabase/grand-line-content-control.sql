-- GRAND LINE content-control expansion (additive; preserves existing permissions)
begin;

alter table public.qwerty_member_permissions
  drop constraint if exists qwerty_member_permissions_rule_type_check;
alter table public.qwerty_member_permissions
  add constraint qwerty_member_permissions_rule_type_check
  check (rule_type in ('title','tmdbid','media_type','genre','language','country'));

alter table public.qwerty_members
  add column if not exists content_expires_at timestamptz,
  add column if not exists content_settings jsonb not null default '{}'::jsonb;

create table if not exists public.qwerty_global_content_rules (
  id bigint generated always as identity primary key,
  rule_type text not null check (rule_type in ('title','tmdbid','media_type','genre','language','country')),
  rule_value text not null check (length(trim(rule_value)) between 1 and 120),
  effect text not null check (effect in ('allow','deny')),
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists qwerty_global_content_rules_active_idx
  on public.qwerty_global_content_rules(active, rule_type, rule_value);
alter table public.qwerty_global_content_rules enable row level security;
revoke all on public.qwerty_global_content_rules from public, anon, authenticated;
grant all on public.qwerty_global_content_rules to service_role;

-- Collections are admin-managed and referenced by member settings.
create table if not exists public.qwerty_collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  items jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.qwerty_collections enable row level security;
revoke all on public.qwerty_collections from public, anon, authenticated;
grant all on public.qwerty_collections to service_role;

create table if not exists public.qwerty_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  actor_username text not null,
  action text not null,
  target text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.qwerty_audit_logs enable row level security;
revoke all on public.qwerty_audit_logs from public, anon, authenticated;
grant all on public.qwerty_audit_logs to service_role;

create or replace function public.qwerty_replace_member_permissions(actor_id uuid, member_id uuid, new_rules jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare saved_count integer;
begin
  if not exists (select 1 from public.qwerty_members where user_id = actor_id and role = 'admin' and active) then
    raise exception 'Admin access required';
  end if;
  perform 1 from public.qwerty_members where user_id = member_id and role = 'viewer' for update;
  if not found then raise exception 'Viewer account not found'; end if;
  if new_rules is null or jsonb_typeof(new_rules) <> 'array' or jsonb_array_length(new_rules) > 200 then
    raise exception 'Invalid permission rules';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(new_rules) as rule(rule_type text, rule_value text, effect text)
    where rule_type is null or rule_type not in ('title','tmdbid','media_type','genre','language','country')
      or rule_value is null or length(trim(rule_value)) not between 1 and 120
      or effect is null or effect not in ('allow','deny')
      or (rule_type = 'media_type' and rule_value not in ('movie','tv'))
      or (rule_type = 'tmdbid' and rule_value !~ '^[1-9][0-9]{0,11}$')
      or (rule_type = 'title' and rule_value !~ '^(movie|tv):([1-9][0-9]{0,11}|tt[0-9]{6,12})$')
      or (rule_type = 'language' and rule_value !~ '^[a-zA-Z]{2,3}$')
      or (rule_type = 'country' and rule_value !~ '^[a-zA-Z]{2}$')
  ) then raise exception 'Invalid permission rule'; end if;
  delete from public.qwerty_member_permissions where user_id = member_id;
  insert into public.qwerty_member_permissions (user_id, rule_type, rule_value, effect)
    select distinct member_id, rule_type, trim(rule_value), effect
    from jsonb_to_recordset(new_rules) as rule(rule_type text, rule_value text, effect text);
  get diagnostics saved_count = row_count;
  return saved_count;
end;
$$;
revoke all on function public.qwerty_replace_member_permissions(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.qwerty_replace_member_permissions(uuid, uuid, jsonb) to service_role;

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

commit;
