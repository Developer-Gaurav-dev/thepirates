-- Grand Line Spotlight configuration. Additive; existing watchlists and histories are untouched.
begin;
create table if not exists public.qwerty_spotlight_config (
  id integer primary key check (id=1),
  enabled boolean not null default true,
  pinned_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(pinned_ids)='array' and jsonb_array_length(pinned_ids)<=100),
  excluded_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(excluded_ids)='array' and jsonb_array_length(excluded_ids)<=100),
  starts_at timestamptz,
  ends_at timestamptz,
  mood text not null default 'all' check (mood in ('all','action','comedy','romance','thriller','scifi','anime','family','chill')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.qwerty_spotlight_config enable row level security;
revoke all on public.qwerty_spotlight_config from public,anon,authenticated;
grant all on public.qwerty_spotlight_config to service_role;
insert into public.qwerty_spotlight_config(id) values(1) on conflict(id) do nothing;
commit;
