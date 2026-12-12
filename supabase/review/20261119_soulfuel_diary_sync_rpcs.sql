-- REVIEW ONLY — do not apply until Session 4 and the owner approve Development use.
-- Depends on the previously reviewed public.nutrition_entries baseline in
-- supabase/soulfuel_v1.sql. The authenticated user's identity is always auth.uid();
-- no RPC accepts a caller-supplied user UUID and no service-role key is used.
do $$ begin
  if to_regclass('public.nutrition_entries') is null then
    raise exception 'SoulFuel diary RPC review requires the approved nutrition_entries baseline';
  end if;
end $$;

create or replace function public.soulfuel_diary_list(p_day date)
returns setof public.nutrition_entries
language plpgsql
stable
security invoker
set search_path = pg_catalog, public
set row_security = on
as $$
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if p_day is null then raise exception 'day is required' using errcode = '22023'; end if;
  return query
    select entry.*
    from public.nutrition_entries as entry
    where entry.user_id = auth.uid()
      and coalesce(nullif(entry.nutrients->>'local_day',''), (entry.consumed_at at time zone 'UTC')::date::text) = p_day::text
    order by entry.consumed_at, entry.created_at;
end
$$;

create or replace function public.soulfuel_diary_upsert(
  p_entry_id uuid,
  p_consumed_at timestamptz,
  p_meal_type text,
  p_food_name text,
  p_quantity numeric,
  p_serving_description text,
  p_nutrients jsonb,
  p_source text,
  p_barcode text default null
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = pg_catalog, public
set row_security = on
as $$
declare v_uid uuid := auth.uid(); v_saved uuid;
begin
  if v_uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if p_entry_id is null or p_consumed_at is null or p_meal_type is null or p_meal_type not in ('breakfast','lunch','dinner','snack')
     or p_food_name is null or length(trim(p_food_name)) not between 1 and 150
     or p_quantity is null or p_quantity <= 0
     or p_serving_description is null or length(p_serving_description) > 80
     or p_nutrients is null or jsonb_typeof(p_nutrients) <> 'object'
     or p_source is null or p_source not in ('manual','barcode','custom')
     or (p_barcode is not null and p_barcode !~ '^\d{8,14}$') then
    raise exception 'invalid diary entry' using errcode = '22023';
  end if;
  insert into public.nutrition_entries as existing
    (id, user_id, consumed_at, meal_type, food_name, quantity, serving_description, nutrients, source, barcode)
  values
    (p_entry_id, v_uid, p_consumed_at, p_meal_type, trim(p_food_name), p_quantity, trim(p_serving_description), p_nutrients, p_source, p_barcode)
  on conflict (id) do update set
    consumed_at = excluded.consumed_at,
    meal_type = excluded.meal_type,
    food_name = excluded.food_name,
    quantity = excluded.quantity,
    serving_description = excluded.serving_description,
    nutrients = excluded.nutrients,
    source = excluded.source,
    barcode = excluded.barcode
  where existing.user_id = v_uid
  returning id into v_saved;
  if v_saved is null then raise exception 'diary entry unavailable' using errcode = '42501'; end if;
  return v_saved;
end
$$;

create or replace function public.soulfuel_diary_delete(p_entry_id uuid)
returns boolean
language plpgsql
volatile
security invoker
set search_path = pg_catalog, public
set row_security = on
as $$
declare v_uid uuid := auth.uid(); v_count integer;
begin
  if v_uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if p_entry_id is null then raise exception 'entry ID is required' using errcode = '22023'; end if;
  delete from public.nutrition_entries where id = p_entry_id and user_id = v_uid;
  get diagnostics v_count = row_count;
  return v_count = 1;
end
$$;

revoke all on function public.soulfuel_diary_list(date) from public, anon;
revoke all on function public.soulfuel_diary_upsert(uuid,timestamptz,text,text,numeric,text,jsonb,text,text) from public, anon;
revoke all on function public.soulfuel_diary_delete(uuid) from public, anon;
grant execute on function public.soulfuel_diary_list(date) to authenticated;
grant execute on function public.soulfuel_diary_upsert(uuid,timestamptz,text,text,numeric,text,jsonb,text,text) to authenticated;
grant execute on function public.soulfuel_diary_delete(uuid) to authenticated;

comment on function public.soulfuel_diary_list(date) is 'Authenticated member-only SoulFuel diary read; member identity is derived from auth.uid().';
comment on function public.soulfuel_diary_upsert(uuid,timestamptz,text,text,numeric,text,jsonb,text,text) is 'Idempotent authenticated SoulFuel diary upsert; member identity is derived from auth.uid().';
comment on function public.soulfuel_diary_delete(uuid) is 'Authenticated owner-only SoulFuel diary delete; member identity is derived from auth.uid().';
