-- Enforce unique profile names within each account (case-insensitive).
-- Existing duplicate names are given stable numbered names before the constraint is added.
begin;

do $$
declare
  duplicate_row record;
  candidate text;
  suffix integer;
  base_name text;
begin
  for duplicate_row in
    select p.id, p.user_id, p.name
    from public.qwerty_profiles p
    where exists (
      select 1
      from public.qwerty_profiles other
      where other.user_id = p.user_id
        and other.id <> p.id
        and lower(btrim(other.name)) = lower(btrim(p.name))
    )
    and p.id not in (
      select distinct on (user_id, lower(btrim(name))) id
      from public.qwerty_profiles
      order by user_id, lower(btrim(name)), created_at, id
    )
    order by p.user_id, p.created_at, p.id
  loop
    base_name := left(btrim(duplicate_row.name), 24);
    suffix := 2;
    loop
      candidate := left(base_name, 32 - length(suffix::text) - 3) || ' (' || suffix::text || ')';
      exit when not exists (
        select 1 from public.qwerty_profiles existing
        where existing.user_id = duplicate_row.user_id
          and existing.id <> duplicate_row.id
          and lower(btrim(existing.name)) = lower(candidate)
      );
      suffix := suffix + 1;
    end loop;

    update public.qwerty_profiles
    set name = candidate, updated_at = now()
    where id = duplicate_row.id and user_id = duplicate_row.user_id;
  end loop;
end $$;

create unique index if not exists qwerty_profiles_user_unique_name_idx
  on public.qwerty_profiles (user_id, lower(btrim(name)));

commit;
