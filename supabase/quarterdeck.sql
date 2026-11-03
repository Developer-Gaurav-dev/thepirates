-- Grandline Quarterdeck: persistent admin features
create table if not exists public.qwerty_platform_config (
  id boolean primary key default true check (id = true),
  settings jsonb not null default '{"maintenanceMode":false,"registrationEnabled":false,"homepageNotice":""}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.qwerty_platform_config (id) values (true) on conflict (id) do nothing;

create table if not exists public.qwerty_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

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

create table if not exists public.qwerty_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  actor_username text not null,
  action text not null,
  target text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.qwerty_platform_config enable row level security;
alter table public.qwerty_announcements enable row level security;
alter table public.qwerty_collections enable row level security;
alter table public.qwerty_audit_logs enable row level security;
revoke all on public.qwerty_platform_config, public.qwerty_announcements, public.qwerty_collections, public.qwerty_audit_logs from anon, authenticated;
grant all on public.qwerty_platform_config, public.qwerty_announcements, public.qwerty_collections, public.qwerty_audit_logs to service_role;
