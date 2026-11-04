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
alter table public.qwerty_collections enable row level security;
revoke all on public.qwerty_collections from public, anon, authenticated;
grant all on public.qwerty_collections to service_role;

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
      or (rule_type in ('title','tmdbid') and rule_value !~ '^[1-9][0-9]{0,11}$')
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

commit;
