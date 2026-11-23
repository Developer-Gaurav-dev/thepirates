-- Apply before deploying the cross-device watchlist. Existing local lists remain untouched.
create table if not exists public.qwerty_watchlist (
  user_id uuid not null references auth.users(id) on delete cascade,
  title_key text not null check (title_key ~ '^(movie|tv):(tmdb:[1-9][0-9]{0,11}|imdb:tt[0-9]{6,12})$|^legacy:([1-9][0-9]{0,11}|tt[0-9]{6,12})$'),
  title jsonb check (title is null or (jsonb_typeof(title) = 'object' and octet_length(title::text) <= 32000)),
  updated_at timestamptz not null default now(),
  primary key (user_id, title_key)
);

alter table public.qwerty_watchlist enable row level security;
revoke all on public.qwerty_watchlist from public, anon, authenticated;
grant all on public.qwerty_watchlist to service_role;
