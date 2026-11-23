-- One read-only result preserves every catalog section through connectors returning the final result only.
-- No account/profile/password/save/history values are returned. Capture before and after activation.
select jsonb_build_object(
  'columns',(select jsonb_agg(to_jsonb(item) order by table_name,ordinal_position) from (
    select table_name,column_name,ordinal_position,data_type,is_nullable,column_default,is_identity
    from information_schema.columns where table_schema='public' and table_name in (
      'qwerty_members','qwerty_profiles','qwerty_watchlist','qwerty_watch_history',
      'qwerty_recommendation_feedback','qwerty_recommendation_cache','qwerty_member_permissions',
      'qwerty_global_content_rules','qwerty_collections','qwerty_audit_logs',
      'qwerty_platform_config','qwerty_announcements','qwerty_analytics_events','qwerty_watch_progress'
    )
  ) item),
  'objects',(select jsonb_agg(to_jsonb(item) order by object_name) from (
    select c.relname as object_name,c.relkind,c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname like 'qwerty_%' and c.relkind in ('r','v')
  ) item),
  'constraints',(select jsonb_agg(to_jsonb(item) order by table_name,conname) from (
    select c.relname as table_name,k.conname,pg_get_constraintdef(k.oid) as definition,k.convalidated
    from pg_constraint k join pg_class c on c.oid=k.conrelid
    where c.relnamespace='public'::regnamespace and c.relname in (
      'qwerty_profiles','qwerty_watchlist','qwerty_watch_progress',
      'qwerty_platform_config','qwerty_announcements','qwerty_analytics_events'
    )
  ) item),
  'indexes',(select jsonb_agg(to_jsonb(item) order by tablename,indexname) from (
    select tablename,indexname,indexdef from pg_indexes where schemaname='public'
      and tablename in ('qwerty_profiles','qwerty_watch_progress','qwerty_analytics_events')
  ) item),
  'grants',(select jsonb_agg(to_jsonb(item) order by table_name,grantee,privilege_type) from (
    select table_name,grantee,privilege_type from information_schema.role_table_grants
    where table_schema='public' and table_name like 'qwerty_%' and grantee in ('PUBLIC','anon','authenticated','service_role')
  ) item),
  'functions',(select jsonb_agg(to_jsonb(item) order by proname) from (
    select p.proname,pg_get_function_identity_arguments(p.oid) as arguments,
      pg_get_function_result(p.oid) as result,p.prosecdef as security_definer,p.proconfig,
      has_function_privilege('anon',p.oid,'execute') as anon_execute,
      has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,
      has_function_privilege('service_role',p.oid,'execute') as server_execute
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in (
      'qwerty_replace_member_permissions','qwerty_replace_global_content_rules','qwerty_check_profile_limit',
      'qwerty_save_watch_progress','qwerty_clear_watch_history','qwerty_record_activity','qwerty_set_platform_maintenance'
    )
  ) item),
  'counts',jsonb_build_object(
    'existing_profiles',(select count(*) from public.qwerty_profiles),
    'duplicate_name_groups',(select count(*) from (select 1 from public.qwerty_profiles group by user_id,lower(btrim(name)) having count(*)>1) duplicates),
    'over_limit_accounts',(select count(*) from (select 1 from public.qwerty_profiles group by user_id having count(*)>5) over_limit),
    'legacy_oversized_broadcasts',(select count(*) from public.qwerty_announcements where char_length(title)>100 or char_length(body)>1000),
    'existing_activity_events',(select count(*) from public.qwerty_analytics_events)
  )
) as platform_preflight;
