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
    'public.qwerty_check_profile_limit()',
    'public.qwerty_save_watch_progress(uuid,uuid,text,integer,integer,jsonb,integer,integer,boolean,boolean,text,timestamptz)',
    'public.qwerty_clear_watch_history(uuid,uuid)',
    'public.qwerty_record_activity(uuid,uuid,text,text,text,text)',
    'public.qwerty_set_platform_maintenance(uuid,jsonb)'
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

create function public.qwerty_schema_test_fail_progress_delete()
returns trigger language plpgsql as $$
begin raise exception 'Synthetic progress deletion failure'; end;
$$;

do $$
declare
  owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
  profile_a uuid:=gen_random_uuid(); profile_b uuid:=gen_random_uuid();
  saved jsonb; revised jsonb; second_episode jsonb; settings_result jsonb;
  previous_count integer; attempt integer;
begin
  if has_table_privilege('anon','public.qwerty_continue_watching','select')
    or has_table_privilege('authenticated','public.qwerty_continue_watching','select')
    or not has_table_privilege('service_role','public.qwerty_continue_watching','select') then
    raise exception 'Continue Watching view access is not server-only';
  end if;
  insert into auth.users(id) values(owner_id),(other_id);
  insert into public.qwerty_members(user_id,username,role) values
    (owner_id,'platform-owner-'||left(owner_id::text,8),'admin'),
    (other_id,'platform-other-'||left(other_id::text,8),'viewer');
  insert into public.qwerty_profiles(id,user_id,name,is_primary) values
    (profile_a,owner_id,'Platform Main',true),(profile_b,other_id,'Other Main',true);
  if (select preferences->>'subtitleLanguage' from public.qwerty_profiles where id=profile_a)<>'' then
    raise exception 'Player language defaults missing';
  end if;
  update public.qwerty_profiles set preferences='{"genres":["Drama"],"languages":["en"],"autoplayNext":true,"onboarded":true,"subtitleLanguage":"hi","audioLanguage":"en"}' where id=profile_a;
  begin
    update public.qwerty_profiles set preferences='{"genres":"Drama"}' where id=profile_a;
    raise exception 'Invalid preferences accepted';
  exception when check_violation then null; end;

  saved=public.qwerty_save_watch_progress(owner_id,profile_a,'movie:tmdb:550',0,0,
    '{"name":"Synthetic film","mediaType":"movie","tmdbId":"550"}',20,100,false,false,'provider',null);
  if saved is null or (saved->>'progress_seconds')::integer<>20 then raise exception 'Progress insert failed'; end if;
  if public.qwerty_save_watch_progress(owner_id,profile_a,'movie:tmdb:550',0,0,
    '{"name":"Stale create"}',99,100,false,false,'provider',null) is not null then
    raise exception 'Stale progress creation overwrote a bookmark';
  end if;
  revised=public.qwerty_save_watch_progress(owner_id,profile_a,'movie:tmdb:550',0,0,
    '{"name":"Synthetic film"}',35,100,false,false,'provider',(saved->>'updated_at')::timestamptz);
  if revised is null or (revised->>'updated_at')::timestamptz<=(saved->>'updated_at')::timestamptz then
    raise exception 'Progress revision did not advance';
  end if;
  if public.qwerty_save_watch_progress(owner_id,profile_a,'movie:tmdb:550',0,0,
    '{"name":"Stale update"}',1,100,false,false,'manual',(saved->>'updated_at')::timestamptz) is not null then
    raise exception 'Stale progress update overwrote newer state';
  end if;
  begin
    perform public.qwerty_save_watch_progress(owner_id,profile_b,'movie:tmdb:550',0,0,'{}',1,null,false,false,'manual',null);
    raise exception 'Foreign progress ownership accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.qwerty_save_watch_progress(owner_id,profile_a,'tv:tmdb:1399',0,0,'{}',1,null,false,false,'manual',null);
    raise exception 'Invalid TV episode accepted';
  exception when check_violation then null; end;
  perform public.qwerty_save_watch_progress(other_id,profile_b,'movie:tmdb:550',0,0,'{}',3,null,false,false,'manual',null);
  perform public.qwerty_save_watch_progress(owner_id,profile_a,'tv:tmdb:1399',1,1,'{}',100,100,true,false,'provider',null);
  second_episode=public.qwerty_save_watch_progress(owner_id,profile_a,'tv:tmdb:1399',1,2,'{}',15,100,false,false,'provider',null);
  if (select episode from public.qwerty_continue_watching where profile_id=profile_a and title_key='tv:tmdb:1399')<>2 then
    raise exception 'Continue Watching selected an older episode';
  end if;
  perform public.qwerty_save_watch_progress(owner_id,profile_a,'tv:tmdb:1399',1,2,'{}',15,100,false,true,'provider',(second_episode->>'updated_at')::timestamptz);
  if exists(select 1 from public.qwerty_continue_watching where profile_id=profile_a and title_key='tv:tmdb:1399' and not dismissed) then
    raise exception 'A dismissed series resurrected an older episode';
  end if;

  if not public.qwerty_record_activity(owner_id,profile_a,'page_view',null,null,null) then
    raise exception 'Navigation activity was rejected';
  end if;
  if not exists(select 1 from public.qwerty_analytics_events where profile_id=profile_a and event_type='page_view' and path='/') then
    raise exception 'Navigation activity was not stored';
  end if;
  for attempt in 1..29 loop
    if not public.qwerty_record_activity(owner_id,profile_a,'provider_play','movie:tmdb:550','movie','Nitro') then
      raise exception 'Activity throttle rejected an allowed event';
    end if;
  end loop;
  if public.qwerty_record_activity(owner_id,profile_a,'player_open',null,null,null) then
    raise exception 'Activity throttle accepted a thirty-first event';
  end if;
  if exists(select 1 from public.qwerty_analytics_events where profile_id=profile_a and
    (username<>'platform-owner-'||left(owner_id::text,8) or path<>case when event_type='page_view' then '/' else '/movie/550' end)) then
    raise exception 'Activity identity or path was not server derived';
  end if;
  begin
    perform public.qwerty_record_activity(owner_id,profile_b,'player_open',null,null,null);
    raise exception 'Foreign activity profile accepted';
  exception when insufficient_privilege then null; end;

  insert into public.qwerty_platform_config(id,settings) values(true,'{"homepageNotice":"Preserve notice","customTheme":"legacy","registrationEnabled":false}')
    on conflict(id) do update set settings=excluded.settings;
  settings_result=public.qwerty_set_platform_maintenance(owner_id,
    '{"enabled":true,"message":"Synthetic shipyard","startsAt":"2027-01-01T12:00:00Z","endsAt":"2027-01-01T13:00:00Z"}');
  if settings_result->>'message'<>'Synthetic shipyard' or (select settings->>'customTheme' from public.qwerty_platform_config where id)<>'legacy'
    or (select settings->>'homepageNotice' from public.qwerty_platform_config where id)<>'Preserve notice' then
    raise exception 'Maintenance overwrote unrelated platform settings';
  end if;
  settings_result=public.qwerty_set_platform_maintenance(owner_id,'{"enabled":false,"message":"","startsAt":null,"endsAt":null}');
  if settings_result->>'message'<>'' or (settings_result->>'enabled')::boolean
    or (select settings->>'customTheme' from public.qwerty_platform_config where id)<>'legacy'
    or (select settings->>'homepageNotice' from public.qwerty_platform_config where id)<>'Preserve notice'
    or (select settings->>'maintenanceMode' from public.qwerty_platform_config where id)::boolean then
    raise exception 'Disabling maintenance with an empty message lost settings';
  end if;
  begin
    perform public.qwerty_set_platform_maintenance(owner_id,'{"enabled":true,"message":""}');
    raise exception 'Enabled maintenance accepted an empty message';
  exception when raise_exception then
    if sqlerrm<>'Invalid maintenance settings' then raise; end if;
  end;
  begin
    perform public.qwerty_set_platform_maintenance(other_id,'{"enabled":false,"message":"Unauthorized"}');
    raise exception 'Viewer changed maintenance';
  exception when insufficient_privilege then null; end;
  begin
    perform public.qwerty_set_platform_maintenance(owner_id,'{"enabled":true,"message":"Bad dates","startsAt":"2027-01-01T13:00:00Z","endsAt":"2027-01-01T12:00:00Z"}');
    raise exception 'Invalid maintenance schedule accepted';
  exception when raise_exception then
    if sqlerrm<>'Maintenance end must follow start' then raise; end if;
  end;
  insert into public.qwerty_announcements(title,body,severity,starts_at,ends_at,created_by)
    values('Synthetic broadcast','Safe scheduled notice','warning','2027-01-01','2027-01-02',owner_id);
  begin
    insert into public.qwerty_announcements(title,body,severity) values('Bad broadcast','Invalid severity','other');
    raise exception 'Invalid broadcast accepted';
  exception when check_violation then null; end;

  insert into public.qwerty_watch_history(user_id,profile_id,title_key,title,media_type)
    values(owner_id,profile_a,'movie:tmdb:550','{}','movie');
  insert into public.qwerty_recommendation_cache(user_id,profile_id,recommendations) values(owner_id,profile_a,'{}');
  select count(*) into previous_count from public.qwerty_watch_progress where profile_id=profile_a;
  create trigger qwerty_schema_test_fail_progress_delete before delete on public.qwerty_watch_progress
    for each row execute function public.qwerty_schema_test_fail_progress_delete();
  begin
    perform public.qwerty_clear_watch_history(owner_id,profile_a);
    raise exception 'Synthetic history clearing did not fail';
  exception when raise_exception then
    if sqlerrm<>'Synthetic progress deletion failure' then raise; end if;
  end;
  if not exists(select 1 from public.qwerty_watch_history where profile_id=profile_a)
    or (select count(*) from public.qwerty_watch_progress where profile_id=profile_a)<>previous_count
    or not exists(select 1 from public.qwerty_recommendation_cache where profile_id=profile_a) then
    raise exception 'Failed history clear partially deleted state';
  end if;
  drop trigger qwerty_schema_test_fail_progress_delete on public.qwerty_watch_progress;
  begin
    perform public.qwerty_clear_watch_history(owner_id,profile_b);
    raise exception 'Foreign history clear accepted';
  exception when insufficient_privilege then null; end;
  perform public.qwerty_clear_watch_history(owner_id,profile_a);
  if exists(select 1 from public.qwerty_watch_history where profile_id=profile_a)
    or exists(select 1 from public.qwerty_watch_progress where profile_id=profile_a)
    or exists(select 1 from public.qwerty_recommendation_cache where profile_id=profile_a)
    or not exists(select 1 from public.qwerty_watch_progress where profile_id=profile_b) then
    raise exception 'History clear was incomplete or crossed profiles';
  end if;
end;
$$;

rollback;
