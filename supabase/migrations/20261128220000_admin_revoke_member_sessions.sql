create or replace function public.admin_revoke_member_sessions(target_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  revoked_count integer;
begin
  if target_user_id is null then
    raise exception 'target_user_id is required';
  end if;

  delete from auth.sessions
  where user_id = target_user_id;

  get diagnostics revoked_count = row_count;
  return revoked_count;
end;
$$;

revoke all on function public.admin_revoke_member_sessions(uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_member_sessions(uuid) to service_role;
