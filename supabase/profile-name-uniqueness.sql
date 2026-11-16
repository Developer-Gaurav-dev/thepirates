-- Enforce unique profile names within each account (case-insensitive).
-- Existing duplicate names are given stable numbered names before the constraint is added.
begin;

with ranked as (
  select id, user_id, name,
         row_number() over (
           partition by user_id, lower(btrim(name))
           order by created_at, id
         ) as duplicate_number
  from public.qwerty_profiles
)
update public.qwerty_profiles p
set name = left(btrim(r.name), 26) || ' ' || r.duplicate_number::text,
    updated_at = now()
from ranked r
where p.id = r.id and r.duplicate_number > 1;

create unique index if not exists qwerty_profiles_user_unique_name_idx
  on public.qwerty_profiles (user_id, lower(btrim(name)));

commit;
