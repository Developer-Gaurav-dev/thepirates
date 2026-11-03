-- Verification after api-hardening.sql. Synthetic limiter rows are rolled back.
-- Does not read or change member/account data.
begin;
set local role service_role;
do $$
declare
  ip_key text := md5(random()::text) || md5(random()::text);
  account_key text := md5(random()::text) || md5(random()::text);
  result jsonb;
  attempt integer;
begin
  for attempt in 1..8 loop
    result := public.qwerty_consume_login_attempt(array[ip_key, account_key]);
    if not (result->>'allowed')::boolean then raise exception 'Valid login attempt rejected'; end if;
  end loop;
  result := public.qwerty_consume_login_attempt(array[ip_key, account_key]);
  if (result->>'allowed')::boolean or (result->>'retry_after')::integer < 1 then
    raise exception 'Account throttle did not activate';
  end if;
  update public.qwerty_login_attempts set expires_at = now() - interval '1 second' where bucket_key in (ip_key, account_key);
  result := public.qwerty_consume_login_attempt(array[ip_key, account_key]);
  if not (result->>'allowed')::boolean then raise exception 'Expired throttle did not reset'; end if;
end;
$$;
reset role;
select
  not has_table_privilege('anon', 'public.qwerty_login_attempts', 'select') as anonymous_table_blocked,
  not has_table_privilege('authenticated', 'public.qwerty_login_attempts', 'select') as viewer_table_blocked,
  not has_function_privilege('anon', 'public.qwerty_consume_login_attempt(text[])', 'execute') as anonymous_limiter_blocked,
  not has_function_privilege('authenticated', 'public.qwerty_replace_member_permissions(uuid,uuid,jsonb)', 'execute') as viewer_permission_write_blocked,
  has_function_privilege('service_role', 'public.qwerty_consume_login_attempt(text[])', 'execute') as server_limiter_allowed;
rollback;
