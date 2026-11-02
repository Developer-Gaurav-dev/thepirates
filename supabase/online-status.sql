-- Add heartbeat-based online presence to existing QWERTY installations.
alter table public.qwerty_members
  add column if not exists last_seen timestamptz;
