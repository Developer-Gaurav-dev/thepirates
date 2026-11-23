-- Additive, profile-scoped storage for Grand Line recommendations.
-- Apply after netflix-profiles.sql. Existing account, profile, watchlist and
-- viewing-history data are not modified.
begin;

create table if not exists public.qwerty_recommendation_feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  title_key text not null check (
    title_key ~ '^(movie|tv):tmdb:[1-9][0-9]{0,11}$'
  ),
  title jsonb not null default '{}'::jsonb
    check (jsonb_typeof(title) = 'object' and octet_length(title::text) <= 32000),
  action text not null check (action in ('like','dislike','not_interested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qwerty_recommendation_feedback_profile_owner_fk
    foreign key (user_id, profile_id)
    references public.qwerty_profiles(user_id, id) on delete cascade,
  constraint qwerty_recommendation_feedback_profile_title_uq
    unique (profile_id, title_key)
);

create index if not exists qwerty_recommendation_feedback_profile_action_idx
  on public.qwerty_recommendation_feedback(profile_id, action);

create table if not exists public.qwerty_recommendation_cache (
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  recommendations jsonb not null default '{}'::jsonb
    check (jsonb_typeof(recommendations) = 'object' and octet_length(recommendations::text) <= 500000),
  computed_at timestamptz not null default now(),
  primary key (profile_id),
  constraint qwerty_recommendation_cache_profile_owner_fk
    foreign key (user_id, profile_id)
    references public.qwerty_profiles(user_id, id) on delete cascade
);

create index if not exists qwerty_recommendation_cache_freshness_idx
  on public.qwerty_recommendation_cache(computed_at);

alter table public.qwerty_recommendation_feedback enable row level security;
alter table public.qwerty_recommendation_cache enable row level security;
revoke all on public.qwerty_recommendation_feedback, public.qwerty_recommendation_cache
  from public, anon, authenticated;
grant all on public.qwerty_recommendation_feedback, public.qwerty_recommendation_cache
  to service_role;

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

commit;
