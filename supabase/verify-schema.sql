-- Run only in an isolated/disposable database after the README setup sequence.
-- The synthetic Auth/account/profile rows and every verification write are rolled back.
begin;

create function public.qwerty_schema_test_fail_profile_delete()
returns trigger language plpgsql as $$
begin
  if old.name = 'Secondary' then raise exception 'Synthetic profile deletion failure'; end if;
  return old;
end;
$$;

do $$
declare
  account_a uuid := gen_random_uuid();
  account_b uuid := gen_random_uuid();
  primary_a uuid := gen_random_uuid();
  primary_b uuid := gen_random_uuid();
  secondary_a uuid := gen_random_uuid();
  constraint_name text;
  table_row record;
  function_name text;
  attempt integer;
  saved_count integer;
begin
  for table_row in
    select c.relname, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'qwerty_%'
  loop
    if not table_row.relrowsecurity then raise exception 'RLS missing on %', table_row.relname; end if;
    if has_table_privilege('anon', 'public.' || table_row.relname, 'select,insert,update,delete')
      or has_table_privilege('authenticated', 'public.' || table_row.relname, 'select,insert,update,delete') then
      raise exception 'Client table access granted on %', table_row.relname;
    end if;
    if not (has_table_privilege('service_role', 'public.' || table_row.relname, 'select')
      and has_table_privilege('service_role', 'public.' || table_row.relname, 'insert')
      and has_table_privilege('service_role', 'public.' || table_row.relname, 'update')
      and has_table_privilege('service_role', 'public.' || table_row.relname, 'delete')) then
      raise exception 'Server table access missing on %', table_row.relname;
    end if;
  end loop;
  foreach function_name in array array[
    'public.qwerty_consume_login_attempt(text[])',
    'public.qwerty_replace_member_permissions(uuid,uuid,jsonb)',
    'public.qwerty_replace_global_content_rules(uuid,jsonb)',
    'public.qwerty_check_profile_limit()'
  ] loop
    if has_function_privilege('anon', function_name, 'execute')
      or has_function_privilege('authenticated', function_name, 'execute') then
      raise exception 'Client function access granted on %', function_name;
    end if;
    if not has_function_privilege('service_role', function_name, 'execute') then
      raise exception 'Server function access missing on %', function_name;
    end if;
  end loop;

  insert into auth.users(id) values (account_a), (account_b);
  insert into public.qwerty_members(user_id, username, role) values
    (account_a, 'schema-admin-' || left(account_a::text, 8), 'admin'),
    (account_b, 'schema-viewer-' || left(account_b::text, 8), 'viewer');
  insert into public.qwerty_profiles(id, user_id, name, is_primary) values
    (primary_a, account_a, 'Shared', true), (primary_b, account_b, 'Shared', true);
  begin
    insert into public.qwerty_profiles(user_id, name) values (account_a, ' shared ');
    raise exception 'Case-insensitive duplicate profile name was accepted';
  exception when unique_violation then
    get stacked diagnostics constraint_name = constraint_name;
    if constraint_name <> 'qwerty_profiles_user_unique_name_idx' then raise; end if;
  end;
  begin
    insert into public.qwerty_profiles(user_id, name, is_primary) values (account_a, 'Another main', true);
    raise exception 'Second Main Profile was accepted';
  exception when unique_violation then
    get stacked diagnostics constraint_name = constraint_name;
    if constraint_name <> 'qwerty_profiles_one_primary_per_user_idx' then raise; end if;
  end;
  insert into public.qwerty_profiles(id, user_id, name) values (secondary_a, account_a, 'Secondary');
  for attempt in 1..3 loop
    insert into public.qwerty_profiles(user_id, name) values (account_a, 'Secondary ' || attempt);
  end loop;
  begin
    insert into public.qwerty_profiles(user_id, name) values (account_a, 'Sixth profile');
    raise exception 'Sixth profile was accepted';
  exception when check_violation then
    get stacked diagnostics constraint_name = constraint_name;
    if constraint_name <> 'qwerty_profiles_account_limit' then raise; end if;
  end;
  if (select count(*) from public.qwerty_profiles where user_id = account_a) <> 5 then
    raise exception 'Profile capacity rejection changed existing profiles';
  end if;

  insert into public.qwerty_watchlist(user_id, profile_id, title_key, title) values
    (account_a, primary_a, 'movie:tmdb:550', '{"name":"Synthetic","mediaType":"movie","tmdbId":"550"}'),
    (account_a, secondary_a, 'movie:tmdb:550', '{"name":"Synthetic","mediaType":"movie","tmdbId":"550"}');
  insert into public.qwerty_watch_history(user_id, profile_id, title_key, title, media_type)
    values (account_a, secondary_a, 'movie:tmdb:550', '{}', 'movie');
  insert into public.qwerty_recommendation_feedback(user_id, profile_id, title_key, action)
    values (account_a, secondary_a, 'movie:tmdb:550', 'like');
  insert into public.qwerty_recommendation_cache(user_id, profile_id)
    values (account_a, secondary_a);
  begin
    insert into public.qwerty_watchlist(user_id, profile_id, title_key)
      values (account_b, secondary_a, 'movie:tmdb:550');
    raise exception 'Cross-account watchlist ownership was accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.qwerty_watch_history(user_id, profile_id, title_key, title, media_type)
      values (account_b, secondary_a, 'movie:tmdb:550', '{}', 'movie');
    raise exception 'Cross-account history ownership was accepted';
  exception when foreign_key_violation then null;
  end;

  saved_count := public.qwerty_replace_member_permissions(account_a, account_b,
    '[{"rule_type":"title","rule_value":"movie:550","effect":"deny"},
      {"rule_type":"title","rule_value":"tv:tt1234567","effect":"deny"},
      {"rule_type":"tmdbid","rule_value":"1399","effect":"allow"},
      {"rule_type":"language","rule_value":"hi","effect":"allow"},
      {"rule_type":"country","rule_value":"IN","effect":"allow"}]');
  if saved_count <> 5 then raise exception 'Valid permission contract was rejected'; end if;
  begin
    perform public.qwerty_replace_member_permissions(account_a, account_b,
      '[{"rule_type":"title","rule_value":"550","effect":"deny"}]');
    raise exception 'Unqualified legacy title rule was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid permission rule' then raise; end if;
  end;
  if (select count(*) from public.qwerty_member_permissions where user_id = account_b) <> 5 then
    raise exception 'Rejected permission update destroyed previous rules';
  end if;
  begin
    perform public.qwerty_replace_member_permissions(account_b, account_b, '[]');
    raise exception 'Viewer changed permissions';
  exception when raise_exception then
    if sqlerrm <> 'Admin access required' then raise; end if;
  end;
  insert into public.qwerty_collections(name, created_by) values ('Synthetic collection', account_a);
  insert into public.qwerty_audit_logs(actor_id, actor_username, action)
    values (account_a, 'schema-test', 'schema.verification');
  create trigger qwerty_schema_test_fail_profile_delete before delete on public.qwerty_profiles
    for each row execute function public.qwerty_schema_test_fail_profile_delete();
  begin
    delete from public.qwerty_profiles where id = secondary_a;
    raise exception 'Synthetic profile delete did not fail';
  exception when raise_exception then
    if sqlerrm <> 'Synthetic profile deletion failure' then raise; end if;
  end;
  if not exists(select 1 from public.qwerty_profiles where id = secondary_a)
    or not exists(select 1 from public.qwerty_watchlist where profile_id = secondary_a) then
    raise exception 'Failed profile deletion lost the profile or saved titles';
  end if;
  drop trigger qwerty_schema_test_fail_profile_delete on public.qwerty_profiles;
  delete from public.qwerty_profiles where id = secondary_a;
  if exists(select 1 from public.qwerty_watchlist where profile_id = secondary_a)
    or exists(select 1 from public.qwerty_watch_history where profile_id = secondary_a)
    or exists(select 1 from public.qwerty_recommendation_feedback where profile_id = secondary_a)
    or exists(select 1 from public.qwerty_recommendation_cache where profile_id = secondary_a) then
    raise exception 'Profile deletion did not cascade to viewing data';
  end if;
end;
$$;

-- Force an insert error after deletion to prove replacement rolls back old global blocks.
create function public.qwerty_schema_test_fail_insert()
returns trigger language plpgsql as $$
begin
  if new.rule_value = 'forced-insert-failure' then raise exception 'Synthetic insert failure'; end if;
  return new;
end;
$$;
create trigger qwerty_schema_test_fail_insert before insert on public.qwerty_global_content_rules
  for each row execute function public.qwerty_schema_test_fail_insert();

do $$
declare
  actor_id uuid;
  previous_rules jsonb;
begin
  insert into auth.users(id) values (gen_random_uuid()) returning id into actor_id;
  insert into public.qwerty_members(user_id, username, role)
    values (actor_id, 'schema-global-' || left(actor_id::text, 8), 'admin');
  perform public.qwerty_replace_global_content_rules(actor_id,
    '[{"rule_type":"genre","rule_value":"Horror","effect":"deny"},
      {"rule_type":"title","rule_value":"movie:550","effect":"deny","active":false}]');
  select jsonb_agg(to_jsonb(rule) order by id) into previous_rules from public.qwerty_global_content_rules rule;
  begin
    perform public.qwerty_replace_global_content_rules(actor_id,
      '[{"rule_type":"genre","rule_value":"forced-insert-failure","effect":"allow"}]');
    raise exception 'Synthetic insert did not fail';
  exception when raise_exception then
    if sqlerrm <> 'Synthetic insert failure' then raise; end if;
  end;
  if (select jsonb_agg(to_jsonb(rule) order by id) from public.qwerty_global_content_rules rule) is distinct from previous_rules then
    raise exception 'Failed global replacement destroyed existing blocks';
  end if;
  begin
    perform public.qwerty_replace_global_content_rules(actor_id,
      '[{"rule_type":"tmdbid","rule_value":"broken","effect":"deny"}]');
    raise exception 'Invalid global ID was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid global rule' then raise; end if;
  end;
  if (select jsonb_agg(to_jsonb(rule) order by id) from public.qwerty_global_content_rules rule) is distinct from previous_rules then
    raise exception 'Invalid global rules destroyed existing blocks';
  end if;
end;
$$;

rollback;
