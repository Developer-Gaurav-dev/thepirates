-- Additive, profile-scoped storage for Grand Line recommendations.
-- Apply after netflix-profiles.sql. Existing account, profile, watchlist and
-- viewing-history data are not modified.
begin;

create table if not exists public.qwerty_recommendation_feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  title_key text not null check (title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12}) not null check (action in ('like','dislike','not_interested')),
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

commit;
),
  title jsonb not null default '{}'::jsonb check (jsonb_typeof(title) = 'object' and octet_length(title::text) <= 32000),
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
  recommendations jsonb not null default '[]'::jsonb
    check (jsonb_typeof(recommendations) = 'array' and octet_length(recommendations::text) <= 500000),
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

commit;
