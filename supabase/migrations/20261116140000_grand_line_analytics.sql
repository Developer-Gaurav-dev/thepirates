-- Grand Line account-level traffic analytics.
-- Events are written only by the authenticated server using the service-role client.
create table if not exists public.qwerty_analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  event_type text not null check (event_type in ('page_view')),
  path text not null check (path like '/%' and length(path) <= 180),
  created_at timestamptz not null default now()
);

create index if not exists qwerty_analytics_events_created_at_idx
  on public.qwerty_analytics_events (created_at desc);
create index if not exists qwerty_analytics_events_user_created_idx
  on public.qwerty_analytics_events (user_id, created_at desc);
create index if not exists qwerty_analytics_events_type_created_idx
  on public.qwerty_analytics_events (event_type, created_at desc);

alter table public.qwerty_analytics_events enable row level security;
revoke all on public.qwerty_analytics_events from anon, authenticated;
grant all on public.qwerty_analytics_events to service_role;
