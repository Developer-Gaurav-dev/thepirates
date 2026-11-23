-- Run this in the Supabase SQL Editor before deploying QWERTY.
-- Only the Vercel server-side service-role key may access this table.
create table if not exists public.qwerty_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  role text not null default 'viewer' check (role in ('admin', 'viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);

create unique index if not exists qwerty_members_username_lower_uq
  on public.qwerty_members (lower(username));

alter table public.qwerty_members enable row level security;
revoke all on public.qwerty_members from public, anon, authenticated;
grant all on public.qwerty_members to service_role;

-- Bootstrap your owner account manually:
-- 1. In Supabase Dashboard > Authentication > Users, create a user with email
--    ownerid@login.qwerty.invalid and a strong password; confirm the user.
-- 2. Copy that user's UUID and run the insert below, replacing both values.
-- insert into public.qwerty_members (user_id, username, role, active)
-- values ('AUTH-USER-UUID-HERE', 'ownerid', 'admin', true);
