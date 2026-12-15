-- Production membership preparation based on the hosted V1 rehearsal.
-- Entitlements are empty initially. Existing members and program policies are preserved.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '90s';
select pg_advisory_xact_lock(hashtextextended('soulanova production v1 membership', 0));

do $$
begin
  if to_regclass('public.membership_entitlements') is not null
     or to_regclass('public.membership_admin_roles') is not null then
    raise exception 'Membership already exists. Review this release before applying.';
  end if;
end
$$;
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
-- Source v2-member-management/supabase/review/20261120_soulfuel_member_sync.sql
-- REVIEW ONLY — Development-only SoulFuel saved-data tables.
-- Do not apply until the owner approves the exact SQL and the read-only preflight passes.
-- Existing nutrition_entries/nutrition_goals and their RPCs are intentionally untouched.

DO $$
BEGIN
  IF to_regclass('public.nutrition_entries') IS NULL OR to_regclass('public.nutrition_goals') IS NULL
     OR to_regprocedure('public.soulfuel_diary_list(date)') IS NULL
     OR to_regprocedure('public.soulfuel_diary_upsert(uuid,timestamp with time zone,text,text,numeric,text,jsonb,text,text)') IS NULL
     OR to_regprocedure('public.soulfuel_diary_delete(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SOULFUEL_BASELINE_NOT_VERIFIED';
  END IF;
  IF to_regclass('public.nutrition_favorites') IS NOT NULL
     OR to_regclass('public.nutrition_saved_recipes') IS NOT NULL
     OR to_regclass('public.nutrition_saved_meals') IS NOT NULL
     OR to_regclass('public.nutrition_saved_meal_items') IS NOT NULL THEN
    RAISE EXCEPTION 'SOULFUEL_SAVED_DATA_OBJECT_COLLISION';
  END IF;
END $$;

CREATE TABLE public.nutrition_favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('usda_fdc','open_food_facts','manual')),
  external_food_id text NOT NULL CHECK (length(external_food_id) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, external_food_id)
);
CREATE TABLE public.nutrition_saved_recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipe_id text NOT NULL CHECK (recipe_id ~ '^[a-z][a-z0-9-]{1,79}$'),
  catalog_version text NOT NULL CHECK (length(catalog_version) BETWEEN 1 AND 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, recipe_id)
);
CREATE TABLE public.nutrition_saved_meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meal_name text NOT NULL CHECK (length(trim(meal_name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE TABLE public.nutrition_saved_meal_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meal_id uuid NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 49),
  item_name text NOT NULL CHECK (length(trim(item_name)) BETWEEN 1 AND 150),
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0 AND quantity <= 100000),
  unit text NOT NULL CHECK (length(trim(unit)) BETWEEN 1 AND 40),
  source text NOT NULL CHECK (source IN ('manual','usda_fdc','open_food_facts')),
  external_food_id text CHECK (external_food_id IS NULL OR length(external_food_id) BETWEEN 1 AND 128),
  UNIQUE (user_id, meal_id, position),
  FOREIGN KEY (meal_id, user_id) REFERENCES public.nutrition_saved_meals(id, user_id) ON DELETE CASCADE,
  CHECK ((source = 'manual' AND external_food_id IS NULL) OR (source <> 'manual' AND external_food_id IS NOT NULL))
);
CREATE INDEX nutrition_favorites_user_created_idx ON public.nutrition_favorites(user_id, created_at DESC);
CREATE INDEX nutrition_saved_recipes_user_created_idx ON public.nutrition_saved_recipes(user_id, created_at DESC);
CREATE INDEX nutrition_saved_meals_user_updated_idx ON public.nutrition_saved_meals(user_id, updated_at DESC);
CREATE INDEX nutrition_saved_meal_items_user_meal_idx ON public.nutrition_saved_meal_items(user_id, meal_id, position);

ALTER TABLE public.nutrition_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_favorites FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_saved_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_saved_recipes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_saved_meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_saved_meals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_saved_meal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_saved_meal_items FORCE ROW LEVEL SECURITY;

CREATE POLICY nutrition_favorites_owner_all ON public.nutrition_favorites FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY nutrition_saved_recipes_owner_all ON public.nutrition_saved_recipes FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY nutrition_saved_meals_owner_all ON public.nutrition_saved_meals FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY nutrition_saved_meal_items_owner_all ON public.nutrition_saved_meal_items FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE FUNCTION public.soulfuel_saved_meal_replace(p_meal_id uuid, p_meal_name text, p_items jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog, public SET row_security = on AS $$
DECLARE v_uid uuid := auth.uid(); v_saved uuid; v_item jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING errcode='28000'; END IF;
  IF p_meal_id IS NULL OR p_meal_name IS NULL OR length(trim(p_meal_name)) NOT BETWEEN 1 AND 120
     OR p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR octet_length(p_items::text) > 12000 THEN
    RAISE EXCEPTION 'invalid saved meal' USING errcode='22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'invalid saved meal item count' USING errcode='22023';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN RAISE EXCEPTION 'invalid saved meal item' USING errcode='22023'; END IF;
    IF jsonb_object_length(v_item) <> 5 OR NOT (v_item ?& ARRAY['item_name','quantity','unit','source','external_food_id']) THEN
      RAISE EXCEPTION 'invalid saved meal item shape' USING errcode='22023';
    END IF;
    IF jsonb_typeof(v_item->'item_name') <> 'string' OR length(trim(v_item->>'item_name')) NOT BETWEEN 1 AND 150
       OR jsonb_typeof(v_item->'quantity') <> 'number' OR length(v_item->>'quantity') > 18
       OR jsonb_typeof(v_item->'unit') <> 'string' OR length(trim(v_item->>'unit')) NOT BETWEEN 1 AND 40
       OR jsonb_typeof(v_item->'source') <> 'string' OR v_item->>'source' NOT IN ('manual','usda_fdc','open_food_facts') THEN
      RAISE EXCEPTION 'invalid saved meal item' USING errcode='22023';
    END IF;
    IF (v_item->>'quantity')::numeric <= 0 OR (v_item->>'quantity')::numeric > 100000 THEN RAISE EXCEPTION 'invalid saved meal quantity' USING errcode='22023'; END IF;
    IF v_item->>'source' = 'manual' THEN
      IF jsonb_typeof(v_item->'external_food_id') <> 'null' THEN RAISE EXCEPTION 'invalid saved meal source' USING errcode='22023'; END IF;
    ELSE
      IF jsonb_typeof(v_item->'external_food_id') <> 'string' OR length(v_item->>'external_food_id') NOT BETWEEN 1 AND 128 THEN
        RAISE EXCEPTION 'invalid saved meal source' USING errcode='22023';
      END IF;
    END IF;
  END LOOP;
  INSERT INTO public.nutrition_saved_meals AS existing(id,user_id,meal_name)
    VALUES(p_meal_id,v_uid,trim(p_meal_name))
    ON CONFLICT(id) DO UPDATE SET meal_name=excluded.meal_name,updated_at=now()
      WHERE existing.user_id=v_uid
    RETURNING id INTO v_saved;
  IF v_saved IS NULL THEN RAISE EXCEPTION 'saved meal unavailable' USING errcode='42501'; END IF;
  DELETE FROM public.nutrition_saved_meal_items WHERE user_id=v_uid AND meal_id=v_saved;
  INSERT INTO public.nutrition_saved_meal_items(user_id,meal_id,position,item_name,quantity,unit,source,external_food_id)
    SELECT v_uid,v_saved,(item.ordinality-1)::smallint,item.value->>'item_name',(item.value->>'quantity')::numeric,
      item.value->>'unit',item.value->>'source',NULLIF(item.value->>'external_food_id','null')
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS item(value,ordinality);
  RETURN v_saved;
END $$;

REVOKE ALL ON FUNCTION public.soulfuel_saved_meal_replace(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soulfuel_saved_meal_replace(uuid,text,jsonb) TO authenticated;

REVOKE ALL ON public.nutrition_favorites, public.nutrition_saved_recipes, public.nutrition_saved_meals, public.nutrition_saved_meal_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nutrition_favorites, public.nutrition_saved_recipes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nutrition_saved_meals, public.nutrition_saved_meal_items TO authenticated;
COMMENT ON FUNCTION public.soulfuel_saved_meal_replace(uuid,text,jsonb) IS 'Atomic, bounded member-owned meal-template replacement; owner derived from auth.uid().';




-- Source v2-member-management/supabase/migrations/20261114220000_unified_membership_schema.sql
-- REVIEW ARTIFACT ONLY — do not run until owner approves Development application.
-- Never run against Production.
-- Contains no provider IDs, credentials, real price objects, or member data.


create table public.membership_plan_catalog (
  plan_key text primary key check (plan_key in ('soulanova_monthly', 'soulanova_annual')),
  entitlement_key text not null check (entitlement_key = 'soulanova_all_access'),
  interval_unit text not null check (interval_unit in ('month', 'year')),
  interval_count smallint not null default 1 check (interval_count = 1),
  reference_amount_minor integer not null check (reference_amount_minor > 0),
  reference_currency text not null default 'USD' check (reference_currency = 'USD'),
  lifecycle_state text not null default 'proposed' check (lifecycle_state in ('proposed', 'sandbox', 'active', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (plan_key = 'soulanova_monthly' and interval_unit = 'month' and reference_amount_minor = 999)
    or (plan_key = 'soulanova_annual' and interval_unit = 'year' and reference_amount_minor = 9900)
  )
);
insert into public.membership_plan_catalog
  (plan_key, entitlement_key, interval_unit, interval_count, reference_amount_minor, reference_currency, lifecycle_state)
values
  ('soulanova_monthly', 'soulanova_all_access', 'month', 1, 999, 'USD', 'proposed'),
  ('soulanova_annual', 'soulanova_all_access', 'year', 1, 9900, 'USD', 'proposed');

create table public.membership_provider_customers (
  -- RevenueCat App User ID is the Auth UUID itself; do not duplicate it here.
  -- Store only the Stripe customer mapping needed for web billing/portal flows.
  provider text not null check (provider = 'stripe'),
  provider_customer_id text not null check (length(provider_customer_id) between 1 and 255),
  member_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider, provider_customer_id)
);
create unique index membership_provider_customer_one_identity
  on public.membership_provider_customers(provider, member_id) where member_id is not null;

create table public.membership_product_map (
  provider text not null check (provider in ('stripe', 'app_store', 'play_store')),
  provider_product_id text not null check (length(provider_product_id) between 1 and 255),
  plan_key text not null references public.membership_plan_catalog(plan_key),
  entitlement_key text not null check (entitlement_key = 'soulanova_all_access'),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider, provider_product_id)
);

-- One row per provider subscription/entitlement projection. Keep history when a
-- subscription expires; never let a client create or update these records.
create table public.membership_entitlements (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references auth.users(id) on delete set null,
  entitlement_key text not null check (entitlement_key = 'soulanova_all_access'),
  plan_key text not null references public.membership_plan_catalog(plan_key),
  -- Only the RevenueCat normalized feed updates the entitlement projection.
  provider text not null check (provider = 'revenuecat'),
  provider_subscription_id text not null check (length(provider_subscription_id) between 1 and 255),
  provider_product_id text not null check (length(provider_product_id) between 1 and 255),
  underlying_store text check (underlying_store in ('stripe', 'app_store', 'play_store')),
  status text not null check (status in ('active', 'billing_issue', 'grace', 'canceled', 'expired', 'refunded', 'revoked')),
  period_started_at timestamptz,
  access_until timestamptz not null,
  cancel_at_period_end boolean not null default false,
  provider_event_created_at timestamptz,
  verified_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_subscription_id, entitlement_key)
);
create index membership_entitlements_member_access
  on public.membership_entitlements(member_id, entitlement_key, status, access_until);

-- Release mapping is configuration, not payment state. Only add released
-- program keys from the reviewed catalog; keep removed programs absent.
create table public.membership_program_entitlement_map (
  program_key text primary key check (length(program_key) between 1 and 80),
  entitlement_key text not null check (entitlement_key = 'soulanova_all_access'),
  enforcement_state text not null default 'legacy' check (enforcement_state in ('legacy', 'sandbox', 'enabled')),
  configured_at timestamptz not null default now()
);

-- Durable idempotency ledger. Store only a hash of the request body, never the
-- raw provider payload (which can contain customer or transaction information).
create table public.membership_webhook_events (
  -- Do not double-project Stripe and RevenueCat events for the same purchase.
  provider text not null check (provider = 'revenuecat'),
  provider_event_id text not null check (length(provider_event_id) between 1 and 255),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  provider_event_created_at timestamptz,
  received_at timestamptz not null default now(),
  status text not null check (status in ('processing', 'processed', 'retryable', 'rejected')),
  attempt_count integer not null default 1 check (attempt_count > 0),
  lease_until timestamptz,
  processed_at timestamptz,
  last_error_code text check (last_error_code is null or length(last_error_code) <= 80),
  primary key (provider, provider_event_id),
  check ((status = 'processed') = (processed_at is not null))
);

-- Atomic replay claim. Call ONLY after provider signature/token validation and
-- payload schema validation. Same ID with a different hash is never re-claimed.
create or replace function public.claim_membership_webhook_event(
  p_provider text,
  p_provider_event_id text,
  p_payload_sha256 text,
  p_lease_seconds integer default 120
) returns boolean
language sql
security invoker
set search_path = pg_catalog
as $$
  with claimed as (
    insert into public.membership_webhook_events as current_event (
      provider, provider_event_id, payload_sha256, status, attempt_count, lease_until
    ) values (
      p_provider, p_provider_event_id, p_payload_sha256, 'processing', 1,
      now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds, 120), 600)))
    )
    on conflict (provider, provider_event_id) do update set
      status = 'processing',
      attempt_count = current_event.attempt_count + 1,
      lease_until = now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds, 120), 600))),
      last_error_code = null
    where current_event.payload_sha256 = excluded.payload_sha256
      and current_event.processed_at is null
      and (
        current_event.status = 'retryable'
        or (current_event.status = 'processing' and current_event.lease_until < now())
      )
    returning 1
  )
  select exists(select 1 from claimed);
$$;

comment on table public.membership_plan_catalog is 'soulanova-membership-schema-v1';
comment on table public.membership_provider_customers is 'soulanova-membership-schema-v1';
comment on table public.membership_product_map is 'soulanova-membership-schema-v1';
comment on table public.membership_entitlements is 'soulanova-membership-schema-v1';
comment on table public.membership_program_entitlement_map is 'soulanova-membership-schema-v1';
comment on table public.membership_webhook_events is 'soulanova-membership-schema-v1';
comment on function public.claim_membership_webhook_event(text, text, text, integer) is 'soulanova-membership-schema-v1';

alter table public.membership_plan_catalog enable row level security;
alter table public.membership_plan_catalog force row level security;
alter table public.membership_provider_customers enable row level security;
alter table public.membership_provider_customers force row level security;
alter table public.membership_product_map enable row level security;
alter table public.membership_product_map force row level security;
alter table public.membership_entitlements enable row level security;
alter table public.membership_entitlements force row level security;
alter table public.membership_program_entitlement_map enable row level security;
alter table public.membership_program_entitlement_map force row level security;
alter table public.membership_webhook_events enable row level security;
alter table public.membership_webhook_events force row level security;

revoke all on public.membership_plan_catalog from public, anon, authenticated;
revoke all on public.membership_provider_customers from public, anon, authenticated;
revoke all on public.membership_product_map from public, anon, authenticated;
revoke all on public.membership_entitlements from public, anon, authenticated;
revoke all on public.membership_program_entitlement_map from public, anon, authenticated;
revoke all on public.membership_webhook_events from public, anon, authenticated;
grant select, insert, update, delete on public.membership_plan_catalog to service_role;
grant select, insert, update, delete on public.membership_provider_customers to service_role;
grant select, insert, update, delete on public.membership_product_map to service_role;
grant select, insert, update, delete on public.membership_entitlements to service_role;
grant select, insert, update, delete on public.membership_program_entitlement_map to service_role;
grant select, insert, update, delete on public.membership_webhook_events to service_role;

revoke all on function public.claim_membership_webhook_event(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_membership_webhook_event(text, text, text, integer) to service_role;




-- Source v2-member-management/supabase/migrations/20261114220100_membership_checkout_lifecycle_extension.sql
-- REVIEW ARTIFACT ONLY. Requires 001_unified_membership_schema.sql first.
-- Do not execute without a separately approved Development migration.
-- This additive extension supplies columns and atomic server-side claims used
-- by the sandbox checkout adapter. It contains no provider IDs or credentials.


alter table public.membership_entitlements
  add column if not exists paid_through_until timestamptz,
  add column if not exists grace_period_started_at timestamptz,
  add column if not exists provider_confirmed_grace boolean not null default false;

create table public.membership_checkout_claims (
  member_id uuid not null references auth.users(id) on delete cascade,
  request_key_sha256 text not null check (request_key_sha256 ~ '^[0-9a-f]{64}$'),
  plan_key text not null references public.membership_plan_catalog(plan_key),
  state text not null check (state in ('creating', 'open', 'complete', 'failed')),
  stripe_checkout_session_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  lease_until timestamptz,
  primary key (member_id, request_key_sha256),
  check ((state = 'creating') = (lease_until is not null))
);
create unique index membership_checkout_one_open_per_member
  on public.membership_checkout_claims(member_id) where state in ('creating', 'open');

create table public.membership_stripe_webhook_events (
  provider_event_id text primary key check (length(provider_event_id) between 1 and 255),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz not null default now(),
  status text not null check (status in ('processing', 'processed', 'retryable', 'rejected')),
  attempt_count integer not null default 1 check (attempt_count > 0),
  lease_until timestamptz,
  processed_at timestamptz,
  last_error_code text check (last_error_code is null or length(last_error_code) <= 80),
  check ((status = 'processed') = (processed_at is not null))
);

create or replace function public.claim_membership_checkout(
  p_member_id uuid, p_request_key_sha256 text, p_plan_key text, p_lease_seconds integer default 120
) returns text language plpgsql security invoker set search_path = pg_catalog as $$
declare current_claim public.membership_checkout_claims%rowtype;
begin
  if p_member_id is null or p_request_key_sha256 !~ '^[0-9a-f]{64}$'
    or p_plan_key not in ('soulanova_monthly', 'soulanova_annual') then return 'invalid'; end if;
  select * into current_claim from public.membership_checkout_claims
    where member_id = p_member_id and request_key_sha256 = p_request_key_sha256 for update;
  if found then
    if current_claim.state = 'open' and current_claim.expires_at > now() then return 'open'; end if;
    if current_claim.state = 'complete' then return 'complete'; end if;
    if current_claim.state = 'creating' and current_claim.lease_until > now() then return 'busy'; end if;
    update public.membership_checkout_claims set plan_key = p_plan_key, state = 'creating',
      stripe_checkout_session_id = null, expires_at = now() + interval '30 minutes',
      lease_until = now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds,120),600))),
      updated_at = now()
      where member_id = p_member_id and request_key_sha256 = p_request_key_sha256;
    return 'claimed';
  end if;
  update public.membership_checkout_claims set state='failed', lease_until=null, updated_at=now()
    where member_id=p_member_id and state in ('creating','open')
      and (expires_at <= now() or (state='creating' and lease_until <= now()));
  if exists (select 1 from public.membership_checkout_claims where member_id = p_member_id
      and state in ('creating', 'open') and (state = 'open' and expires_at > now()
        or state = 'creating' and lease_until > now())) then return 'open'; end if;
  insert into public.membership_checkout_claims(member_id, request_key_sha256, plan_key, state, expires_at, lease_until)
    values (p_member_id, p_request_key_sha256, p_plan_key, 'creating', now() + interval '30 minutes',
      now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds,120),600))));
  return 'claimed';
exception when unique_violation then return 'open';
end; $$;

create or replace function public.claim_membership_stripe_webhook_event(
  p_event_id text, p_payload_sha256 text, p_lease_seconds integer default 120
) returns boolean language sql security invoker set search_path = pg_catalog as $$
  with claimed as (
    insert into public.membership_stripe_webhook_events as existing (
      provider_event_id, payload_sha256, status, lease_until
    ) values (p_event_id, p_payload_sha256, 'processing',
      now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds,120),600))))
    on conflict (provider_event_id) do update set status='processing',
      attempt_count=existing.attempt_count+1, lease_until=now()+make_interval(secs => greatest(30,least(coalesce(p_lease_seconds,120),600))),
      last_error_code=null
    where existing.payload_sha256=excluded.payload_sha256 and existing.processed_at is null
      and (existing.status='retryable' or (existing.status='processing' and existing.lease_until < now()))
    returning 1
  ) select exists(select 1 from claimed);
$$;

create or replace function public.apply_membership_entitlement_if_newer(
  p_member_id uuid, p_plan_key text, p_provider_subscription_id text, p_provider_product_id text,
  p_underlying_store text, p_status text, p_period_started_at timestamptz, p_access_until timestamptz,
  p_paid_through_until timestamptz, p_grace_period_started_at timestamptz,
  p_provider_confirmed_grace boolean, p_cancel_at_period_end boolean,
  p_provider_event_created_at timestamptz, p_provider_event_id text, p_verified_at timestamptz
) returns boolean language plpgsql security invoker set search_path = pg_catalog as $$
declare applied integer;
begin
  if p_member_id is null or p_plan_key not in ('soulanova_monthly','soulanova_annual')
    or p_provider_subscription_id is null or p_provider_product_id is null
    or p_underlying_store not in ('stripe','app_store','play_store')
    or p_status not in ('active','billing_issue','grace','canceled','expired','refunded','revoked')
    or p_access_until is null or p_verified_at is null or p_provider_event_id is null then return false; end if;
  if p_status = 'grace' and (p_provider_confirmed_grace is not true or p_paid_through_until is null
    or p_grace_period_started_at is null or p_access_until > p_paid_through_until + interval '72 hours') then return false; end if;
  insert into public.membership_entitlements(
    member_id, entitlement_key, plan_key, provider, provider_subscription_id, provider_product_id,
    underlying_store, status, period_started_at, access_until, paid_through_until,
    grace_period_started_at, provider_confirmed_grace, cancel_at_period_end,
    provider_event_created_at, verified_at
  ) values (
    p_member_id,'soulanova_all_access',p_plan_key,'revenuecat',p_provider_subscription_id,p_provider_product_id,
    p_underlying_store,p_status,p_period_started_at,p_access_until,p_paid_through_until,
    p_grace_period_started_at,coalesce(p_provider_confirmed_grace,false),coalesce(p_cancel_at_period_end,false),
    p_provider_event_created_at,p_verified_at
  ) on conflict (provider,provider_subscription_id,entitlement_key) do update set
    plan_key=excluded.plan_key, provider_product_id=excluded.provider_product_id,
    underlying_store=excluded.underlying_store, status=excluded.status,
    period_started_at=excluded.period_started_at, access_until=excluded.access_until,
    paid_through_until=excluded.paid_through_until, grace_period_started_at=excluded.grace_period_started_at,
    provider_confirmed_grace=excluded.provider_confirmed_grace,
    cancel_at_period_end=excluded.cancel_at_period_end,
    provider_event_created_at=excluded.provider_event_created_at, verified_at=excluded.verified_at,
    member_id=excluded.member_id, updated_at=now()
  where public.membership_entitlements.member_id=excluded.member_id
    and (public.membership_entitlements.provider_event_created_at is null
      or excluded.provider_event_created_at > public.membership_entitlements.provider_event_created_at);
  get diagnostics applied = row_count;
  return applied = 1;
end; $$;

alter table public.membership_checkout_claims enable row level security;
alter table public.membership_checkout_claims force row level security;
alter table public.membership_stripe_webhook_events enable row level security;
alter table public.membership_stripe_webhook_events force row level security;
revoke all on public.membership_checkout_claims from public, anon, authenticated;
revoke all on public.membership_stripe_webhook_events from public, anon, authenticated;
grant select, insert, update, delete on public.membership_checkout_claims to service_role;
grant select, insert, update, delete on public.membership_stripe_webhook_events to service_role;
revoke all on function public.claim_membership_checkout(uuid,text,text,integer) from public, anon, authenticated;
revoke all on function public.claim_membership_stripe_webhook_event(text,text,integer) from public, anon, authenticated;
revoke all on function public.apply_membership_entitlement_if_newer(uuid,text,text,text,text,text,timestamptz,timestamptz,timestamptz,timestamptz,boolean,boolean,timestamptz,text,timestamptz) from public, anon, authenticated;
grant execute on function public.claim_membership_checkout(uuid,text,text,integer) to service_role;
grant execute on function public.claim_membership_stripe_webhook_event(text,text,integer) to service_role;
grant execute on function public.apply_membership_entitlement_if_newer(uuid,text,text,text,text,text,timestamptz,timestamptz,timestamptz,timestamptz,boolean,boolean,timestamptz,text,timestamptz) to service_role;
comment on table public.membership_checkout_claims is 'soulanova-membership-schema-v2';
comment on table public.membership_stripe_webhook_events is 'soulanova-membership-schema-v2';




-- Source v2-member-management/supabase/review/20261120_soulgolf_provider_authorization.sql
-- REVIEW ONLY. Development project rhkaerduobytsmezllpe. Do not apply without owner approval.
-- Stores management status and audit metadata only; never STRACKA course payloads or geometry.


create table public.membership_admin_roles (
  member_id uuid not null references auth.users(id) on delete cascade,
  role_key text not null check (role_key = 'platform_admin'),
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  note text,
  primary key (member_id, role_key),
  check ((revoked_at is null) = (revoked_by is null))
);
alter table public.membership_admin_roles enable row level security;
alter table public.membership_admin_roles force row level security;
revoke all on public.membership_admin_roles from public, anon, authenticated;
grant select, insert, update on public.membership_admin_roles to service_role;

create table public.soulgolf_provider_subscription_status (
  provider_key text primary key check (provider_key = 'stracka_golf_intelligence'),
  status text not null check (status in ('unknown', 'active', 'suspended', 'cancelled')),
  revision bigint not null check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  evidence_ref text not null check (length(btrim(evidence_ref)) between 1 and 160)
  -- Deliberately has no subscription/provider status expiry column.
);
alter table public.soulgolf_provider_subscription_status enable row level security;
alter table public.soulgolf_provider_subscription_status force row level security;
revoke all on public.soulgolf_provider_subscription_status from public, anon, authenticated;
grant select on public.soulgolf_provider_subscription_status to service_role;

create table public.soulgolf_provider_status_audit (
  id bigint generated always as identity primary key,
  provider_key text not null check (provider_key = 'stracka_golf_intelligence'),
  revision bigint not null check (revision >= 1),
  previous_status text not null check (previous_status in ('unknown', 'active', 'suspended', 'cancelled')),
  new_status text not null check (new_status in ('unknown', 'active', 'suspended', 'cancelled')),
  actor uuid not null references auth.users(id),
  changed_at timestamptz not null default now(),
  evidence_ref text not null check (length(btrim(evidence_ref)) between 1 and 160),
  unique (provider_key, revision)
);
alter table public.soulgolf_provider_status_audit enable row level security;
alter table public.soulgolf_provider_status_audit force row level security;
revoke all on public.soulgolf_provider_status_audit from public, anon, authenticated;
grant select on public.soulgolf_provider_status_audit to service_role;

create or replace function public.set_soulgolf_provider_subscription_status(
  p_actor uuid, p_status text, p_evidence_ref text
) returns public.soulgolf_provider_subscription_status
language plpgsql security definer set search_path = public, pg_temp as $$
declare old_status text; next_revision bigint; result_row public.soulgolf_provider_subscription_status;
begin
  if p_status is null or p_status not in ('active', 'suspended', 'cancelled') or length(btrim(coalesce(p_evidence_ref,''))) not between 1 and 160 then
    raise exception 'PROVIDER_STATUS_INPUT_INVALID';
  end if;
  if not exists (select 1 from public.membership_admin_roles r where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null) then
    raise exception 'PLATFORM_ADMIN_REQUIRED';
  end if;
  select s.status, s.revision into old_status, next_revision
    from public.soulgolf_provider_subscription_status s where s.provider_key='stracka_golf_intelligence' for update;
  if not found then
    old_status := 'unknown'; next_revision := 1;
    insert into public.soulgolf_provider_subscription_status(provider_key,status,revision,updated_by,evidence_ref)
      values ('stracka_golf_intelligence',p_status,next_revision,p_actor,btrim(p_evidence_ref)) returning * into result_row;
  else
    next_revision := next_revision + 1;
    update public.soulgolf_provider_subscription_status set status=p_status,revision=next_revision,updated_at=now(),updated_by=p_actor,evidence_ref=btrim(p_evidence_ref)
      where provider_key='stracka_golf_intelligence' returning * into result_row;
  end if;
  insert into public.soulgolf_provider_status_audit(provider_key,revision,previous_status,new_status,actor,evidence_ref)
    values ('stracka_golf_intelligence',next_revision,old_status,p_status,p_actor,btrim(p_evidence_ref));
  return result_row;
end;
$$;
revoke all on function public.set_soulgolf_provider_subscription_status(uuid,text,text) from public, anon, authenticated;
grant execute on function public.set_soulgolf_provider_subscription_status(uuid,text,text) to service_role;

insert into public.soulgolf_provider_subscription_status(provider_key,status,revision,updated_by,evidence_ref)
values ('stracka_golf_intelligence','unknown',0,null,'awaiting-owner-console-verification')
on conflict (provider_key) do nothing;

-- Separate owner bootstrap, ONLY after the read-only identity verifier establishes the exact UUID:
-- insert into public.membership_admin_roles(member_id,role_key,granted_by,note)
-- values ('<VERIFIED_OWNER_AUTH_UUID>'::uuid,'platform_admin','<VERIFIED_OWNER_AUTH_UUID>'::uuid,'Owner bootstrap; Development only');




-- Source v2-member-management/supabase/review/20261120_soulgolf_cloud_device_cache_access.sql
-- REVIEW ONLY — Development project rhkaerduobytsmezllpe.
-- Requires separate owner approval. No device enrollment or course binding is inserted.
-- Stores public authorization metadata, revision counters and one-time challenge hashes only.
-- Never stores STRACKA payloads, geometry, scorecards, imagery, or device private keys.


create table public.soulgolf_device_cache_enrollments (
  member_id uuid not null references auth.users(id) on delete cascade,
  installation_scope text not null check (installation_scope ~ '^[-A-Za-z0-9_]{1,150}$'),
  -- Apple's existing Secure Enclave P-256 public key representation, ANSI X9.63 uncompressed point (65 bytes).
  public_key_x963_base64 text not null check (length(public_key_x963_base64) = 88),
  public_key_x963_sha256 text not null check (public_key_x963_sha256 ~ '^[a-f0-9]{64}$'),
  client_certificate_sha256 text not null check (client_certificate_sha256 ~ '^[a-f0-9]{64}$'),
  enrollment_expires_at timestamptz not null,
  certificate_expires_at timestamptz not null,
  evidence_ref text not null check (length(btrim(evidence_ref)) between 1 and 160),
  enrolled_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  primary key (member_id, installation_scope),
  unique (public_key_x963_sha256),
  check ((revoked_at is null) = (revoked_by is null))
);

create table public.soulgolf_device_course_cache_bindings (
  member_id uuid not null,
  installation_scope text not null,
  public_id text not null check (public_id = '2XS4FGGP'),
  course_fetched_at timestamptz not null,
  course_expires_at timestamptz not null,
  source_permission_sha256 text not null check (source_permission_sha256 ~ '^[a-f0-9]{64}$'),
  normalized_sha256 text not null check (normalized_sha256 ~ '^[a-f0-9]{64}$'),
  provider_update_sequence bigint not null check (provider_update_sequence >= 0),
  evidence_ref text not null check (length(btrim(evidence_ref)) between 1 and 160),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (member_id, installation_scope, public_id),
  foreign key (member_id, installation_scope)
    references public.soulgolf_device_cache_enrollments(member_id, installation_scope) on delete cascade,
  check (course_expires_at = course_fetched_at + interval '365 days')
);

create table public.soulgolf_device_cache_challenges (
  nonce_sha256 text primary key check (nonce_sha256 ~ '^[a-f0-9]{64}$'),
  member_id uuid not null,
  installation_scope text not null,
  public_id text not null check (public_id = '2XS4FGGP'),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  foreign key (member_id, installation_scope, public_id)
    references public.soulgolf_device_course_cache_bindings(member_id, installation_scope, public_id) on delete cascade,
  check (expires_at > issued_at and expires_at <= issued_at + interval '2 minutes'),
  check (consumed_at is null or consumed_at >= issued_at)
);
create index soulgolf_device_cache_challenge_expiry on public.soulgolf_device_cache_challenges(expires_at);

-- Strictly monotonic member-access revision; timestamps are not used as versions.
create table public.soulgolf_member_entitlement_revisions (
  member_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision >= 1),
  updated_at timestamptz not null default now()
);
insert into public.soulgolf_member_entitlement_revisions(member_id, revision)
select distinct member_id, 1 from public.membership_entitlements where member_id is not null
on conflict (member_id) do nothing;

create or replace function public.bump_soulgolf_member_entitlement_revision(p_member_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_member_id is null then return; end if;
  insert into public.soulgolf_member_entitlement_revisions(member_id, revision, updated_at)
  values (p_member_id, 1, pg_catalog.clock_timestamp())
  on conflict (member_id) do update
    set revision = public.soulgolf_member_entitlement_revisions.revision + 1,
        updated_at = pg_catalog.clock_timestamp();
end;
$$;

create or replace function public.track_soulgolf_member_entitlement_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.bump_soulgolf_member_entitlement_revision(new.member_id);
    return new;
  elsif tg_op = 'DELETE' then
    perform public.bump_soulgolf_member_entitlement_revision(old.member_id);
    return old;
  else
    if old.member_id is distinct from new.member_id then
      perform public.bump_soulgolf_member_entitlement_revision(old.member_id);
    end if;
    perform public.bump_soulgolf_member_entitlement_revision(new.member_id);
    return new;
  end if;
end;
$$;
create trigger soulgolf_member_entitlement_revision
after insert or update or delete on public.membership_entitlements
for each row execute function public.track_soulgolf_member_entitlement_revision();

-- Anti-rollback sequence for signed V2 decisions, including signed purge decisions.
create sequence public.soulgolf_cache_access_proof_sequence as bigint minvalue 1 start 1 no cycle;
create or replace function public.next_soulgolf_cache_access_proof_sequence()
returns bigint language sql volatile security definer set search_path = '' as $$
  select pg_catalog.nextval('public.soulgolf_cache_access_proof_sequence'::regclass);
$$;

do $$ declare t text; begin
  foreach t in array array[
    'soulgolf_device_cache_enrollments',
    'soulgolf_device_course_cache_bindings',
    'soulgolf_device_cache_challenges',
    'soulgolf_member_entitlement_revisions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

revoke all on function public.bump_soulgolf_member_entitlement_revision(uuid) from public, anon, authenticated;
revoke all on function public.track_soulgolf_member_entitlement_revision() from public, anon, authenticated;
revoke all on function public.next_soulgolf_cache_access_proof_sequence() from public, anon, authenticated;
grant execute on function public.bump_soulgolf_member_entitlement_revision(uuid) to service_role;
grant execute on function public.track_soulgolf_member_entitlement_revision() to service_role;
grant execute on function public.next_soulgolf_cache_access_proof_sequence() to service_role;

comment on table public.soulgolf_device_cache_enrollments is 'Development-only public X9.63 device key and enrollment metadata; no private keys.';
comment on table public.soulgolf_device_course_cache_bindings is 'Development-only member/device/course hashes and original retention dates; no licensed payload.';
comment on table public.soulgolf_device_cache_challenges is 'Development-only one-use hashed device challenges.';
comment on table public.soulgolf_member_entitlement_revisions is 'Monotonic account access revision; incremented by entitlement row changes.';
comment on sequence public.soulgolf_cache_access_proof_sequence is 'Monotonic sequence for signed cloud access decisions and anti-rollback.';




-- Source v2-member-management/supabase/review/20261122_soulgolf_watch_pairing.sql
-- REVIEW ONLY — Soulanove Development rhkaerduobytsmezllpe.
-- Do not apply without separate owner approval. No licensed course facts or proof bytes are persisted.


create table public.soulgolf_watch_pair_challenges (
  challenge_id text primary key check (challenge_id ~ '^[A-Za-z0-9_-]{16,120}$'),
  nonce_sha256 text not null unique check (nonce_sha256 ~ '^[a-f0-9]{64}$'),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  member_id uuid not null references auth.users(id) on delete cascade,
  phone_installation_scope text not null check (phone_installation_scope ~ '^[-A-Za-z0-9_]{1,150}$'),
  phone_certificate_sha256 text not null check (phone_certificate_sha256 ~ '^[a-f0-9]{64}$'),
  watch_installation_scope text not null check (watch_installation_scope ~ '^watch-[a-f0-9-]{36}$'),
  watch_public_key_x963_sha256 text not null check (watch_public_key_x963_sha256 ~ '^[a-f0-9]{64}$'),
  pairing_binding_sha256 text not null check (pairing_binding_sha256 ~ '^[a-f0-9]{64}$'),
  watch_proof_sha256 text not null check (watch_proof_sha256 ~ '^[a-f0-9]{64}$'),
  receiver_native_integration_commit text not null check (receiver_native_integration_commit ~ '^[a-f0-9]{40}$'),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (expires_at > issued_at and expires_at <= issued_at + interval '60 seconds'),
  check (consumed_at is null or consumed_at >= issued_at)
);
create index soulgolf_watch_pair_challenge_expiry on public.soulgolf_watch_pair_challenges(expires_at);

create table public.soulgolf_watch_pairings (
  member_id uuid not null references auth.users(id) on delete cascade,
  phone_installation_scope text not null check (phone_installation_scope ~ '^[-A-Za-z0-9_]{1,150}$'),
  generation integer not null check (generation > 0),
  watch_installation_scope text not null check (watch_installation_scope ~ '^watch-[a-f0-9-]{36}$'),
  phone_certificate_sha256 text not null check (phone_certificate_sha256 ~ '^[a-f0-9]{64}$'),
  watch_public_key_x963_base64 text not null check (length(watch_public_key_x963_base64) = 88),
  watch_public_key_x963_sha256 text not null check (watch_public_key_x963_sha256 ~ '^[a-f0-9]{64}$'),
  pairing_binding_sha256 text not null check (pairing_binding_sha256 ~ '^[a-f0-9]{64}$'),
  receiver_native_integration_commit text not null check (receiver_native_integration_commit ~ '^[a-f0-9]{40}$'),
  paired_at timestamptz not null,
  expires_at timestamptz not null,
  revision bigint not null default 1 check (revision > 0),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  revocation_reason text check (revocation_reason is null or revocation_reason in ('member_revoked','expired_replaced')),
  primary key (member_id, phone_installation_scope, generation),
  check ((revoked_at is null) = (revoked_by is null)),
  check ((revoked_at is null) = (revocation_reason is null)),
  check (expires_at > paired_at)
);
create unique index soulgolf_watch_pair_one_unrevoked_per_phone
  on public.soulgolf_watch_pairings(member_id, phone_installation_scope) where revoked_at is null;
create unique index soulgolf_watch_pair_one_unrevoked_per_watch
  on public.soulgolf_watch_pairings(member_id, watch_installation_scope) where revoked_at is null;
create index soulgolf_watch_pair_member_active
  on public.soulgolf_watch_pairings(member_id, expires_at desc) where revoked_at is null;

alter table public.soulgolf_watch_pair_challenges enable row level security;
alter table public.soulgolf_watch_pair_challenges force row level security;
alter table public.soulgolf_watch_pairings enable row level security;
alter table public.soulgolf_watch_pairings force row level security;
revoke all on public.soulgolf_watch_pair_challenges, public.soulgolf_watch_pairings from public, anon, authenticated;
grant select, insert, update, delete on public.soulgolf_watch_pair_challenges, public.soulgolf_watch_pairings to service_role;

create or replace function public.soulgolf_watch_member_has_access(p_member_id uuid, p_now timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membership_entitlements e
    where e.member_id = p_member_id and e.entitlement_key = 'soulanova_all_access'
      and e.provider = 'revenuecat' and e.plan_key in ('soulanova_monthly','soulanova_annual')
      and e.access_until > p_now
      and (
        e.status in ('active','canceled')
        or (e.status = 'billing_issue' and e.paid_through_until > p_now and e.access_until <= e.paid_through_until)
        or (e.status = 'grace' and e.provider_confirmed_grace and e.paid_through_until is not null
          and e.access_until <= e.paid_through_until + interval '72 hours')
      )
  );
$$;

create or replace function public.soulgolf_store_watch_pair_challenge(
  p_member_id uuid, p_phone_installation_scope text, p_phone_certificate_sha256 text,
  p_watch_installation_scope text, p_watch_public_key_x963_sha256 text,
  p_pairing_binding_sha256 text, p_watch_proof_sha256 text,
  p_receiver_native_integration_commit text, p_challenge_id text,
  p_nonce_sha256 text, p_payload_sha256 text, p_signature_sha256 text,
  p_issued_at timestamptz, p_expires_at timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp(); v_device public.soulgolf_device_cache_enrollments%rowtype;
begin
  if p_member_id is null or p_phone_installation_scope is null or p_phone_installation_scope !~ '^[-A-Za-z0-9_]{1,150}$'
    or p_phone_certificate_sha256 is null or p_phone_certificate_sha256 !~ '^[a-f0-9]{64}$'
    or p_watch_installation_scope is null or p_watch_installation_scope !~ '^watch-[a-f0-9-]{36}$'
    or p_watch_public_key_x963_sha256 is null or p_watch_public_key_x963_sha256 !~ '^[a-f0-9]{64}$'
    or p_pairing_binding_sha256 is null or p_pairing_binding_sha256 !~ '^[a-f0-9]{64}$'
    or p_watch_proof_sha256 is null or p_watch_proof_sha256 !~ '^[a-f0-9]{64}$'
    or p_receiver_native_integration_commit is null or p_receiver_native_integration_commit !~ '^[a-f0-9]{40}$'
    or p_challenge_id is null or p_challenge_id !~ '^[A-Za-z0-9_-]{16,120}$'
    or p_nonce_sha256 is null or p_nonce_sha256 !~ '^[a-f0-9]{64}$'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[a-f0-9]{64}$'
    or p_signature_sha256 is null or p_signature_sha256 !~ '^[a-f0-9]{64}$'
    or p_issued_at is null or p_expires_at is null or p_issued_at > v_now or p_expires_at <= v_now
    or p_expires_at > p_issued_at + interval '60 seconds' then raise exception 'WATCH_PAIR_CHALLENGE_INVALID'; end if;
  if not public.soulgolf_watch_member_has_access(p_member_id, v_now) then raise exception 'WATCH_PAIR_ENTITLEMENT_REQUIRED'; end if;
  select * into v_device from public.soulgolf_device_cache_enrollments d
    where d.member_id=p_member_id and d.installation_scope=p_phone_installation_scope for share;
  if not found or v_device.revoked_at is not null or v_device.enrollment_expires_at <= v_now
    or v_device.certificate_expires_at <= v_now or v_device.client_certificate_sha256 <> p_phone_certificate_sha256 then
    raise exception 'WATCH_PAIR_PHONE_NOT_ENROLLED'; end if;
  if exists(select 1 from public.soulgolf_watch_pairings p where p.member_id=p_member_id
      and (p.phone_installation_scope=p_phone_installation_scope or p.watch_installation_scope=p_watch_installation_scope)
      and p.revoked_at is null and p.expires_at>v_now) then
    raise exception 'WATCH_PAIR_ALREADY_ACTIVE'; end if;
  delete from public.soulgolf_watch_pair_challenges where expires_at < v_now - interval '1 day';
  insert into public.soulgolf_watch_pair_challenges(challenge_id,nonce_sha256,payload_sha256,signature_sha256,member_id,
    phone_installation_scope,phone_certificate_sha256,watch_installation_scope,watch_public_key_x963_sha256,
    pairing_binding_sha256,watch_proof_sha256,receiver_native_integration_commit,issued_at,expires_at)
  values(p_challenge_id,p_nonce_sha256,p_payload_sha256,p_signature_sha256,p_member_id,p_phone_installation_scope,p_phone_certificate_sha256,
    p_watch_installation_scope,p_watch_public_key_x963_sha256,p_pairing_binding_sha256,p_watch_proof_sha256,
    p_receiver_native_integration_commit,p_issued_at,p_expires_at);
  return true;
end;
$$;

create or replace function public.soulgolf_enroll_watch_pair(
  p_actor uuid, p_challenge_id text, p_nonce_sha256 text, p_payload_sha256 text,
  p_watch_public_key_x963_base64 text, p_signature_sha256 text, p_pair_ttl_seconds integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.soulgolf_watch_pair_challenges%rowtype; d public.soulgolf_device_cache_enrollments%rowtype;
  v_now timestamptz := clock_timestamp(); v_access_until timestamptz; v_generation integer; v_expiry timestamptz;
  v_lock_a bigint; v_lock_b bigint; p public.soulgolf_watch_pairings%rowtype;
begin
  if p_actor is null or p_challenge_id is null or p_challenge_id !~ '^[A-Za-z0-9_-]{16,120}$'
    or p_nonce_sha256 is null or p_nonce_sha256 !~ '^[a-f0-9]{64}$'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[a-f0-9]{64}$'
    or p_signature_sha256 is null or p_signature_sha256 !~ '^[a-f0-9]{64}$'
    or p_watch_public_key_x963_base64 is null or length(p_watch_public_key_x963_base64) <> 88
    or p_watch_public_key_x963_base64 !~ '^[A-Za-z0-9+/]{87}=$'
    or p_pair_ttl_seconds is null or p_pair_ttl_seconds not between 60 and 2592000 then raise exception 'WATCH_PAIR_ENROLLMENT_INVALID'; end if;
  select * into c from public.soulgolf_watch_pair_challenges where challenge_id=p_challenge_id for update;
  if not found or c.consumed_at is not null or c.expires_at <= v_now or c.member_id <> p_actor
    or c.nonce_sha256 <> p_nonce_sha256 or c.payload_sha256 <> p_payload_sha256
    or c.signature_sha256 <> p_signature_sha256 then raise exception 'WATCH_PAIR_CHALLENGE_REPLAY_OR_MISMATCH'; end if;
  v_lock_a := pg_catalog.hashtextextended(p_actor::text || ':phone:' || c.phone_installation_scope, 0);
  v_lock_b := pg_catalog.hashtextextended(p_actor::text || ':watch:' || c.watch_installation_scope, 0);
  if v_lock_a < v_lock_b then
    perform pg_catalog.pg_advisory_xact_lock(v_lock_a); perform pg_catalog.pg_advisory_xact_lock(v_lock_b);
  else
    perform pg_catalog.pg_advisory_xact_lock(v_lock_b); perform pg_catalog.pg_advisory_xact_lock(v_lock_a);
  end if;
  select * into d from public.soulgolf_device_cache_enrollments where member_id=p_actor and installation_scope=c.phone_installation_scope for share;
  if not found or d.revoked_at is not null or d.enrollment_expires_at <= v_now or d.certificate_expires_at <= v_now
    or d.client_certificate_sha256 <> c.phone_certificate_sha256 then raise exception 'WATCH_PAIR_PHONE_NOT_ENROLLED'; end if;
  select max(e.access_until) into v_access_until from public.membership_entitlements e
    where e.member_id=p_actor and e.entitlement_key='soulanova_all_access' and e.provider='revenuecat'
      and e.plan_key in ('soulanova_monthly','soulanova_annual') and e.access_until>v_now
      and (e.status in ('active','canceled')
        or (e.status='billing_issue' and e.paid_through_until>v_now and e.access_until<=e.paid_through_until)
        or (e.status='grace' and e.provider_confirmed_grace and e.paid_through_until is not null
          and e.access_until<=e.paid_through_until+interval '72 hours'));
  if v_access_until is null then raise exception 'WATCH_PAIR_ENTITLEMENT_REQUIRED'; end if;
  if exists(select 1 from public.soulgolf_watch_pairings where member_id=p_actor
      and (phone_installation_scope=c.phone_installation_scope or watch_installation_scope=c.watch_installation_scope)
      and revoked_at is null and expires_at>v_now) then
    raise exception 'WATCH_PAIR_ALREADY_ACTIVE'; end if;
  update public.soulgolf_watch_pairings set revoked_at=v_now,revoked_by=p_actor,
    revocation_reason='expired_replaced',revision=revision+1
    where member_id=p_actor and (phone_installation_scope=c.phone_installation_scope or watch_installation_scope=c.watch_installation_scope)
      and revoked_at is null and expires_at<=v_now;
  update public.soulgolf_watch_pair_challenges set consumed_at=v_now
    where challenge_id=p_challenge_id and nonce_sha256=p_nonce_sha256 and payload_sha256=p_payload_sha256
      and member_id=p_actor and consumed_at is null and expires_at>v_now;
  if not found then raise exception 'WATCH_PAIR_CHALLENGE_REPLAY_OR_MISMATCH'; end if;
  select coalesce(max(generation),0)+1 into v_generation from public.soulgolf_watch_pairings
    where member_id=p_actor and phone_installation_scope=c.phone_installation_scope;
  v_expiry := least(v_now+make_interval(secs=>p_pair_ttl_seconds),d.enrollment_expires_at,d.certificate_expires_at,v_access_until);
  if v_expiry<=v_now then raise exception 'WATCH_PAIR_NO_VALID_LEASE'; end if;
  insert into public.soulgolf_watch_pairings(member_id,phone_installation_scope,generation,watch_installation_scope,
    phone_certificate_sha256,watch_public_key_x963_base64,watch_public_key_x963_sha256,pairing_binding_sha256,
    receiver_native_integration_commit,paired_at,expires_at,revision)
  values(p_actor,c.phone_installation_scope,v_generation,c.watch_installation_scope,c.phone_certificate_sha256,
    p_watch_public_key_x963_base64,c.watch_public_key_x963_sha256,c.pairing_binding_sha256,
    c.receiver_native_integration_commit,v_now,v_expiry,1) returning * into p;
  return jsonb_build_object('memberId',p.member_id,'phoneInstallationScope',p.phone_installation_scope,
    'generation',p.generation,'watchInstallationScope',p.watch_installation_scope,
    'phoneCertificateSHA256',p.phone_certificate_sha256,'watchPublicKeyX963SHA256',p.watch_public_key_x963_sha256,
    'pairingBindingSHA256',p.pairing_binding_sha256,'receiverNativeIntegrationCommit',p.receiver_native_integration_commit,
    'pairedAt',p.paired_at,'expiresAt',p.expires_at,'revision',p.revision,'revokedAt',p.revoked_at);
end;
$$;

create or replace function public.soulgolf_revoke_watch_pair(
  p_actor uuid, p_phone_installation_scope text, p_generation integer, p_expected_revision bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.soulgolf_watch_pairings%rowtype; v_now timestamptz := clock_timestamp();
begin
  if p_actor is null or p_phone_installation_scope is null or p_phone_installation_scope !~ '^[-A-Za-z0-9_]{1,150}$'
    or p_generation is null or p_generation < 1 or p_expected_revision is null or p_expected_revision < 1 then
    raise exception 'WATCH_PAIR_REVOCATION_INVALID'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text || ':phone:' || p_phone_installation_scope, 0));
  update public.soulgolf_watch_pairings set revoked_at=v_now,revoked_by=p_actor,
    revocation_reason='member_revoked',revision=revision+1
    where member_id=p_actor and phone_installation_scope=p_phone_installation_scope
      and generation=p_generation and revision=p_expected_revision and revoked_at is null
    returning * into p;
  if not found then raise exception 'WATCH_PAIR_REVISION_OR_OWNERSHIP_MISMATCH'; end if;
  return jsonb_build_object('memberId',p.member_id,'phoneInstallationScope',p.phone_installation_scope,
    'generation',p.generation,'watchInstallationScope',p.watch_installation_scope,
    'pairingBindingSHA256',p.pairing_binding_sha256,'revision',p.revision,'revokedAt',p.revoked_at,
    'revocationReason',p.revocation_reason);
end;
$$;

revoke all on function public.soulgolf_watch_member_has_access(uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.soulgolf_store_watch_pair_challenge(uuid,text,text,text,text,text,text,text,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated;
revoke all on function public.soulgolf_enroll_watch_pair(uuid,text,text,text,text,text,integer) from public,anon,authenticated;
revoke all on function public.soulgolf_revoke_watch_pair(uuid,text,integer,bigint) from public,anon,authenticated;
grant execute on function public.soulgolf_watch_member_has_access(uuid,timestamptz) to service_role;
grant execute on function public.soulgolf_store_watch_pair_challenge(uuid,text,text,text,text,text,text,text,text,text,text,text,timestamptz,timestamptz) to service_role;
grant execute on function public.soulgolf_enroll_watch_pair(uuid,text,text,text,text,text,integer) to service_role;
grant execute on function public.soulgolf_revoke_watch_pair(uuid,text,integer,bigint) to service_role;

comment on table public.soulgolf_watch_pair_challenges is 'One-use pairing metadata digests only; no nonce, signature, proof or licensed content bytes.';
comment on table public.soulgolf_watch_pairings is 'Member/phone/Watch key fingerprints, generation, revision and expiry only; no licensed course data.';




-- Source v2-member-management/supabase/review/20261129_soulgolf_device_cache_binding_cas.sql
-- REVIEW ONLY — Development project rhkaerduobytsmezllpe.
-- Never execute without separate owner approval and the attached rollback plan.
-- Stores only authorization metadata/digests. No licensed course payload/rows.


alter table public.soulgolf_device_cache_enrollments
  add column source_ca_certificate_der_base64 text,
  add column source_ca_certificate_sha256 text,
  add column source_ca_profile_payload_base64 text,
  add column source_ca_profile_signature_base64 text,
  add column source_ca_profile_sha256 text,
  add column source_ca_evidence_ref text,
  add column source_ca_approved_at timestamptz,
  add column source_ca_approved_by uuid references auth.users(id);

alter table public.soulgolf_device_cache_enrollments
  add constraint soulgolf_device_source_ca_pin_complete check (
    (source_ca_certificate_der_base64 is null and source_ca_certificate_sha256 is null
      and source_ca_profile_payload_base64 is null and source_ca_profile_signature_base64 is null
      and source_ca_profile_sha256 is null and source_ca_evidence_ref is null
      and source_ca_approved_at is null and source_ca_approved_by is null)
    or
    (source_ca_certificate_der_base64 is not null and length(source_ca_certificate_der_base64) between 1 and 16384
      and source_ca_certificate_sha256 ~ '^[a-f0-9]{64}$'
      and source_ca_profile_payload_base64 is not null and length(source_ca_profile_payload_base64) between 1 and 32768
      and source_ca_profile_signature_base64 is not null and length(source_ca_profile_signature_base64) between 1 and 1024
      and source_ca_profile_sha256 ~ '^[a-f0-9]{64}$'
      and source_ca_evidence_ref is not null and length(btrim(source_ca_evidence_ref)) between 1 and 160
      and source_ca_approved_at is not null
      and source_ca_approved_by = '71b11ff0-98a1-4150-8635-af480f17a307'::uuid)
  );

alter table public.soulgolf_device_course_cache_bindings
  add column source_acquisition_sha256 text,
  add column binding_revision bigint not null default 1 check (binding_revision >= 1),
  add constraint soulgolf_device_cache_acquisition_sha_valid check (
    source_acquisition_sha256 is null or source_acquisition_sha256 ~ '^[a-f0-9]{64}$'
  );

create table public.soulgolf_device_cache_binding_update_challenges (
  challenge_id text primary key check (challenge_id ~ '^[A-Za-z0-9_-]{24,120}$'),
  schema_version text not null check (schema_version = 'soulgolf.device-course-cache-binding-update-challenge.v1'),
  nonce_sha256 text not null unique check (nonce_sha256 ~ '^[a-f0-9]{64}$'),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  member_id uuid not null references auth.users(id) on delete cascade,
  installation_scope text not null,
  public_id text not null check (public_id = '2XS4FGGP'),
  client_certificate_sha256 text not null check (client_certificate_sha256 ~ '^[a-f0-9]{64}$'),
  expected_binding_revision bigint not null check (expected_binding_revision >= 1),
  entitlement_revision bigint not null check (entitlement_revision >= 1),
  provider_revision bigint not null check (provider_revision >= 1),
  idempotency_key_sha256 text not null check (idempotency_key_sha256 ~ '^[a-f0-9]{64}$'),
  source_permission_sha256 text not null check (source_permission_sha256 ~ '^[a-f0-9]{64}$'),
  source_acquisition_sha256 text not null check (source_acquisition_sha256 ~ '^[a-f0-9]{64}$'),
  source_access_sha256 text not null check (source_access_sha256 ~ '^[a-f0-9]{64}$'),
  normalized_sha256 text not null check (normalized_sha256 ~ '^[a-f0-9]{64}$'),
  course_fetched_at timestamptz not null,
  course_expires_at timestamptz not null,
  provider_update_sequence bigint not null check (provider_update_sequence >= 0),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  device_proof_sha256 text check (device_proof_sha256 is null or device_proof_sha256 ~ '^[a-f0-9]{64}$'),
  committed_binding_revision bigint,
  signed_challenge_payload_base64 text not null check (length(signed_challenge_payload_base64) between 1 and 16384),
  signed_challenge_signature_base64 text not null check (length(signed_challenge_signature_base64) between 1 and 256),
  foreign key (member_id, installation_scope, public_id)
    references public.soulgolf_device_course_cache_bindings(member_id, installation_scope, public_id) on delete cascade,
  unique (member_id, installation_scope, public_id, idempotency_key_sha256),
  check (installation_scope ~ '^[-A-Za-z0-9_]{1,150}$'),
  check (course_expires_at = course_fetched_at + interval '365 days'),
  check (expires_at > issued_at and expires_at <= issued_at + interval '120 seconds'),
  check ((consumed_at is null) = (device_proof_sha256 is null)),
  check ((consumed_at is null) = (committed_binding_revision is null))
);

alter table public.soulgolf_device_cache_binding_update_challenges enable row level security;
alter table public.soulgolf_device_cache_binding_update_challenges force row level security;
revoke all on public.soulgolf_device_cache_binding_update_challenges from public, anon, authenticated, service_role;
grant select, insert, update on public.soulgolf_device_cache_binding_update_challenges to service_role;

create or replace function public.consume_soulgolf_device_cache_binding_update(
  p_challenge_id text,
  p_member_id uuid,
  p_installation_scope text,
  p_public_id text,
  p_nonce_sha256 text,
  p_device_proof_sha256 text,
  p_source_permission_sha256 text,
  p_source_acquisition_sha256 text,
  p_source_access_sha256 text,
  p_normalized_sha256 text,
  p_course_fetched_at timestamptz,
  p_course_expires_at timestamptz,
  p_provider_update_sequence bigint,
  p_entitlement_revision bigint,
  p_provider_revision bigint
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_ch public.soulgolf_device_cache_binding_update_challenges%rowtype;
  v_device public.soulgolf_device_cache_enrollments%rowtype;
  v_binding public.soulgolf_device_course_cache_bindings%rowtype;
  v_access_until timestamptz;
  v_revision bigint;
  v_current_entitlement_revision bigint;
  v_current_provider_revision bigint;
  v_current_provider_status text;
begin
  if p_challenge_id is null or p_member_id is null or p_public_id is distinct from '2XS4FGGP'
     or p_installation_scope is null or p_installation_scope !~ '^[-A-Za-z0-9_]{1,150}$'
     or p_nonce_sha256 is null or p_nonce_sha256 !~ '^[a-f0-9]{64}$'
     or p_device_proof_sha256 is null or p_device_proof_sha256 !~ '^[a-f0-9]{64}$'
     or p_source_permission_sha256 is null or p_source_permission_sha256 !~ '^[a-f0-9]{64}$'
     or p_source_acquisition_sha256 is null or p_source_acquisition_sha256 !~ '^[a-f0-9]{64}$'
     or p_source_access_sha256 is null or p_source_access_sha256 !~ '^[a-f0-9]{64}$'
     or p_normalized_sha256 is null or p_normalized_sha256 !~ '^[a-f0-9]{64}$'
     or p_course_fetched_at is null or p_course_expires_at is distinct from p_course_fetched_at + interval '365 days'
     or p_course_fetched_at > v_now or p_course_expires_at <= v_now or p_provider_update_sequence is null or p_provider_update_sequence < 0
     or p_entitlement_revision is null or p_entitlement_revision < 1 or p_provider_revision is null or p_provider_revision < 1 then
    return jsonb_build_object('result','invalid_candidate');
  end if;

  select * into v_ch from public.soulgolf_device_cache_binding_update_challenges
    where challenge_id=p_challenge_id for update;
  if not found or v_ch.member_id<>p_member_id or v_ch.installation_scope<>p_installation_scope or v_ch.public_id<>p_public_id
     or v_ch.nonce_sha256<>p_nonce_sha256 or v_ch.source_permission_sha256<>p_source_permission_sha256
     or v_ch.source_acquisition_sha256<>p_source_acquisition_sha256 or v_ch.source_access_sha256<>p_source_access_sha256
     or v_ch.normalized_sha256<>p_normalized_sha256 or v_ch.course_fetched_at<>p_course_fetched_at
     or v_ch.course_expires_at<>p_course_expires_at or v_ch.provider_update_sequence<>p_provider_update_sequence
     or v_ch.entitlement_revision<>p_entitlement_revision or v_ch.provider_revision<>p_provider_revision then
    return jsonb_build_object('result','invalid_candidate');
  end if;

  -- A retry after a lost HTTP response returns the same committed metadata;
  -- a different proof cannot reuse the consumed challenge.
  if v_ch.consumed_at is not null then
    if v_ch.device_proof_sha256<>p_device_proof_sha256 then
      return jsonb_build_object('result','replay');
    end if;
    return jsonb_build_object('result','committed','bindingRevision',v_ch.committed_binding_revision,
      'sourcePermissionSHA256',v_ch.source_permission_sha256,'sourceAcquisitionSHA256',v_ch.source_acquisition_sha256,
      'normalizedSHA256',v_ch.normalized_sha256,'fetchedAt',v_ch.course_fetched_at,'expiresAt',v_ch.course_expires_at,
      'providerUpdateSequence',v_ch.provider_update_sequence);
  end if;
  if v_ch.expires_at<=v_now or v_ch.issued_at>v_now then return jsonb_build_object('result','challenge_expired'); end if;

  select * into v_binding from public.soulgolf_device_course_cache_bindings
    where member_id=p_member_id and installation_scope=p_installation_scope and public_id=p_public_id for update;
  if not found or v_binding.revoked_at is not null or v_binding.binding_revision<>v_ch.expected_binding_revision
     or p_provider_update_sequence<=v_binding.provider_update_sequence then
    return jsonb_build_object('result','stale');
  end if;
  select * into v_device from public.soulgolf_device_cache_enrollments
    where member_id=p_member_id and installation_scope=p_installation_scope for share;
  if not found or v_device.revoked_at is not null or v_device.enrollment_expires_at<=v_now
     or v_device.certificate_expires_at<=v_now or v_device.source_ca_approved_at is null
     or v_device.source_ca_certificate_sha256 !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('result','denied');
  end if;
  if not public.soulgolf_watch_member_has_access(p_member_id,v_now) then
    return jsonb_build_object('result','denied');
  end if;
  select max(e.access_until) into v_access_until from public.membership_entitlements e
    where e.member_id=p_member_id and e.entitlement_key='soulanova_all_access' and e.provider='revenuecat'
      and e.plan_key in ('soulanova_monthly','soulanova_annual') and e.access_until>v_now
      and (e.status in ('active','canceled')
        or (e.status='billing_issue' and e.paid_through_until>v_now and e.access_until<=e.paid_through_until)
        or (e.status='grace' and e.provider_confirmed_grace and e.paid_through_until is not null
          and e.access_until<=e.paid_through_until+interval '72 hours'));
  if v_access_until is null then return jsonb_build_object('result','denied'); end if;
  select revision into v_current_entitlement_revision from public.soulgolf_member_entitlement_revisions
    where member_id=p_member_id for share;
  select revision,status into v_current_provider_revision,v_current_provider_status
    from public.soulgolf_provider_subscription_status where provider_key='stracka_golf_intelligence' for share;
  if v_current_entitlement_revision is distinct from p_entitlement_revision
     or v_current_provider_revision is distinct from p_provider_revision
     or v_current_provider_status is distinct from 'active' then
    return jsonb_build_object('result','stale');
  end if;

  update public.soulgolf_device_course_cache_bindings set
    source_permission_sha256=p_source_permission_sha256,
    source_acquisition_sha256=p_source_acquisition_sha256,
    normalized_sha256=p_normalized_sha256,
    course_fetched_at=p_course_fetched_at,
    course_expires_at=p_course_expires_at,
    provider_update_sequence=p_provider_update_sequence,
    evidence_ref='cache-update:' || p_source_permission_sha256,
    binding_revision=binding_revision+1
    where member_id=p_member_id and installation_scope=p_installation_scope and public_id=p_public_id
      and binding_revision=v_ch.expected_binding_revision returning binding_revision into v_revision;
  if not found then return jsonb_build_object('result','stale'); end if;
  update public.soulgolf_device_cache_binding_update_challenges set consumed_at=v_now,
    device_proof_sha256=p_device_proof_sha256,committed_binding_revision=v_revision
    where challenge_id=p_challenge_id and consumed_at is null;
  -- This should be impossible while the challenge row is locked above. Raise
  -- rather than return so PostgreSQL rolls the binding update back atomically.
  if not found then raise exception 'CACHE_BINDING_UPDATE_REPLAY' using errcode='P0001'; end if;
  return jsonb_build_object('result','committed','bindingRevision',v_revision,
    'sourcePermissionSHA256',p_source_permission_sha256,'sourceAcquisitionSHA256',p_source_acquisition_sha256,
    'normalizedSHA256',p_normalized_sha256,'fetchedAt',p_course_fetched_at,'expiresAt',p_course_expires_at,
    'providerUpdateSequence',p_provider_update_sequence);
end;
$$;

revoke all on function public.consume_soulgolf_device_cache_binding_update(text,uuid,text,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint) from public, anon, authenticated;
grant execute on function public.consume_soulgolf_device_cache_binding_update(text,uuid,text,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint) to service_role;

comment on column public.soulgolf_device_cache_enrollments.source_ca_certificate_der_base64 is 'Public Development source-CA DER, populated only by separately owner-approved server enrollment; never accepted from a request.';
comment on column public.soulgolf_device_course_cache_bindings.binding_revision is 'Monotonic CAS revision for server-authoritative active local-cache metadata.';
comment on table public.soulgolf_device_cache_binding_update_challenges is 'One-use metadata-only staged cache replacement; old active binding remains authoritative until atomic signed-device-proof consume.';




-- Source v2-member-management/supabase/review/20261130_soulgolf_device_cache_binding_registration.sql
-- REVIEW ONLY — Development project rhkaerduobytsmezllpe.
-- Requires the reviewed 20261129 cache-binding CAS schema already applied.
-- Do not execute without separate owner authorization.


create table public.soulgolf_device_course_cache_registration_challenges (
  challenge_id text primary key check (challenge_id ~ '^[A-Za-z0-9_-]{24,120}$'),
  schema_version text not null check (schema_version = 'soulgolf.device-course-cache-binding-register-challenge.v1'),
  nonce_sha256 text not null unique check (nonce_sha256 ~ '^[a-f0-9]{64}$'),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  member_id uuid not null references auth.users(id) on delete cascade,
  installation_scope text not null,
  public_id text not null check (public_id = '2XS4FGGP'),
  client_certificate_sha256 text not null check (client_certificate_sha256 ~ '^[a-f0-9]{64}$'),
  expected_binding_revision smallint not null check (expected_binding_revision = 0),
  idempotency_key_sha256 text not null check (idempotency_key_sha256 ~ '^[a-f0-9]{64}$'),
  entitlement_revision bigint not null check (entitlement_revision >= 1),
  provider_revision bigint not null check (provider_revision >= 1),
  source_permission_sha256 text not null check (source_permission_sha256 ~ '^[a-f0-9]{64}$'),
  source_acquisition_sha256 text not null check (source_acquisition_sha256 ~ '^[a-f0-9]{64}$'),
  normalized_sha256 text not null check (normalized_sha256 ~ '^[a-f0-9]{64}$'),
  course_fetched_at timestamptz not null,
  course_expires_at timestamptz not null,
  provider_update_sequence bigint not null check (provider_update_sequence >= 0),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  device_proof_sha256 text check (device_proof_sha256 is null or device_proof_sha256 ~ '^[a-f0-9]{64}$'),
  committed_binding_revision bigint,
  signed_challenge_payload_base64 text not null check (length(signed_challenge_payload_base64) between 1 and 16384),
  signed_challenge_signature_base64 text not null check (length(signed_challenge_signature_base64) between 1 and 256),
  foreign key (member_id, installation_scope) references public.soulgolf_device_cache_enrollments(member_id, installation_scope) on delete cascade,
  unique (member_id, installation_scope, public_id, idempotency_key_sha256),
  check (installation_scope ~ '^[-A-Za-z0-9_]{1,150}$'),
  check (course_expires_at = course_fetched_at + interval '365 days'),
  check (expires_at > issued_at and expires_at <= issued_at + interval '120 seconds'),
  check ((consumed_at is null) = (device_proof_sha256 is null)),
  check ((consumed_at is null) = (committed_binding_revision is null)),
  check (committed_binding_revision is null or committed_binding_revision = 1)
);

alter table public.soulgolf_device_course_cache_registration_challenges enable row level security;
alter table public.soulgolf_device_course_cache_registration_challenges force row level security;
revoke all on public.soulgolf_device_course_cache_registration_challenges from public, anon, authenticated, service_role;
grant select, insert, update on public.soulgolf_device_course_cache_registration_challenges to service_role;

create or replace function public.register_soulgolf_device_course_cache_binding(
  p_challenge_id text, p_member_id uuid, p_installation_scope text, p_public_id text,
  p_nonce_sha256 text, p_device_proof_sha256 text, p_source_permission_sha256 text,
  p_source_acquisition_sha256 text, p_normalized_sha256 text, p_course_fetched_at timestamptz,
  p_course_expires_at timestamptz, p_provider_update_sequence bigint,
  p_entitlement_revision bigint, p_provider_revision bigint
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_ch public.soulgolf_device_course_cache_registration_challenges%rowtype;
  v_device public.soulgolf_device_cache_enrollments%rowtype;
  v_revision bigint;
  v_access_until timestamptz;
  v_entitlement_revision bigint;
  v_provider_revision bigint;
  v_provider_status text;
begin
  if p_challenge_id is null or p_member_id is null or p_public_id is distinct from '2XS4FGGP'
     or p_installation_scope is null or p_installation_scope !~ '^[-A-Za-z0-9_]{1,150}$'
     or p_nonce_sha256 is null or p_nonce_sha256 !~ '^[a-f0-9]{64}$'
     or p_device_proof_sha256 is null or p_device_proof_sha256 !~ '^[a-f0-9]{64}$'
     or p_source_permission_sha256 is null or p_source_permission_sha256 !~ '^[a-f0-9]{64}$'
     or p_source_acquisition_sha256 is null or p_source_acquisition_sha256 !~ '^[a-f0-9]{64}$'
     or p_normalized_sha256 is null or p_normalized_sha256 !~ '^[a-f0-9]{64}$'
     or p_course_fetched_at is null or p_course_fetched_at > v_now
     or p_course_expires_at is distinct from p_course_fetched_at + interval '365 days'
     or p_course_expires_at <= v_now or p_provider_update_sequence is null or p_provider_update_sequence < 0
     or p_entitlement_revision is null or p_entitlement_revision < 1
     or p_provider_revision is null or p_provider_revision < 1 then
    return jsonb_build_object('result','invalid_candidate');
  end if;

  select * into v_ch from public.soulgolf_device_course_cache_registration_challenges
    where challenge_id=p_challenge_id for update;
  if not found or v_ch.member_id<>p_member_id or v_ch.installation_scope<>p_installation_scope
     or v_ch.public_id<>p_public_id or v_ch.expected_binding_revision<>0 or v_ch.nonce_sha256<>p_nonce_sha256
     or v_ch.source_permission_sha256<>p_source_permission_sha256
     or v_ch.source_acquisition_sha256<>p_source_acquisition_sha256 or v_ch.normalized_sha256<>p_normalized_sha256
     or v_ch.course_fetched_at<>p_course_fetched_at or v_ch.course_expires_at<>p_course_expires_at
     or v_ch.provider_update_sequence<>p_provider_update_sequence
     or v_ch.entitlement_revision<>p_entitlement_revision or v_ch.provider_revision<>p_provider_revision then
    return jsonb_build_object('result','invalid_candidate');
  end if;

  if v_ch.consumed_at is not null then
    if v_ch.device_proof_sha256<>p_device_proof_sha256 then return jsonb_build_object('result','replay'); end if;
    select binding_revision into v_revision from public.soulgolf_device_course_cache_bindings
      where member_id=p_member_id and installation_scope=p_installation_scope and public_id=p_public_id
        and revoked_at is null and binding_revision=1 and source_permission_sha256=p_source_permission_sha256
        and source_acquisition_sha256=p_source_acquisition_sha256 and normalized_sha256=p_normalized_sha256
        and provider_update_sequence=p_provider_update_sequence and course_fetched_at=p_course_fetched_at
        and course_expires_at=p_course_expires_at;
    if v_revision is distinct from 1 then return jsonb_build_object('result','conflict'); end if;
    return jsonb_build_object('result','registered','bindingRevision',1,
      'sourcePermissionSHA256',v_ch.source_permission_sha256,'sourceAcquisitionSHA256',v_ch.source_acquisition_sha256,
      'normalizedSHA256',v_ch.normalized_sha256,'fetchedAt',(extract(epoch from v_ch.course_fetched_at)*1000)::bigint,
      'expiresAt',(extract(epoch from v_ch.course_expires_at)*1000)::bigint,'providerUpdateSequence',v_ch.provider_update_sequence);
  end if;
  if v_ch.expires_at<=v_now or v_ch.issued_at>v_now then return jsonb_build_object('result','challenge_expired'); end if;

  select * into v_device from public.soulgolf_device_cache_enrollments
    where member_id=p_member_id and installation_scope=p_installation_scope for share;
  if not found or v_device.revoked_at is not null or v_device.enrollment_expires_at<=v_now
     or v_device.certificate_expires_at<=v_now or v_device.source_ca_approved_at is null
     or v_device.source_ca_certificate_sha256 !~ '^[a-f0-9]{64}$' then return jsonb_build_object('result','denied'); end if;
  if not public.soulgolf_watch_member_has_access(p_member_id,v_now) then return jsonb_build_object('result','denied'); end if;
  select max(e.access_until) into v_access_until from public.membership_entitlements e
    where e.member_id=p_member_id and e.entitlement_key='soulanova_all_access' and e.provider='revenuecat'
      and e.plan_key in ('soulanova_monthly','soulanova_annual') and e.access_until>v_now
      and (e.status in ('active','canceled')
        or (e.status='billing_issue' and e.paid_through_until>v_now and e.access_until<=e.paid_through_until)
        or (e.status='grace' and e.provider_confirmed_grace and e.paid_through_until is not null
          and e.access_until<=e.paid_through_until+interval '72 hours'));
  if v_access_until is null then return jsonb_build_object('result','denied'); end if;
  select revision into v_entitlement_revision from public.soulgolf_member_entitlement_revisions where member_id=p_member_id for share;
  select revision,status into v_provider_revision,v_provider_status from public.soulgolf_provider_subscription_status
    where provider_key='stracka_golf_intelligence' for share;
  if v_entitlement_revision is distinct from p_entitlement_revision or v_provider_revision is distinct from p_provider_revision
     or v_provider_status is distinct from 'active' then return jsonb_build_object('result','stale'); end if;

  -- Create-only: an existing active, expired, or revoked row is never updated or revived.
  insert into public.soulgolf_device_course_cache_bindings(
    member_id,installation_scope,public_id,source_permission_sha256,source_acquisition_sha256,normalized_sha256,
    course_fetched_at,course_expires_at,provider_update_sequence,evidence_ref,binding_revision,revoked_at
  ) values(
    p_member_id,p_installation_scope,p_public_id,p_source_permission_sha256,p_source_acquisition_sha256,p_normalized_sha256,
    p_course_fetched_at,p_course_expires_at,p_provider_update_sequence,'cache-register:'||p_source_permission_sha256,1,null
  ) on conflict (member_id,installation_scope,public_id) do nothing returning binding_revision into v_revision;
  if not found then return jsonb_build_object('result','conflict'); end if;

  update public.soulgolf_device_course_cache_registration_challenges set consumed_at=v_now,
    device_proof_sha256=p_device_proof_sha256,committed_binding_revision=1 where challenge_id=p_challenge_id and consumed_at is null;
  if not found then raise exception 'CACHE_BINDING_REGISTER_REPLAY' using errcode='P0001'; end if;
  return jsonb_build_object('result','registered','bindingRevision',1,
    'sourcePermissionSHA256',p_source_permission_sha256,'sourceAcquisitionSHA256',p_source_acquisition_sha256,
    'normalizedSHA256',p_normalized_sha256,'fetchedAt',(extract(epoch from p_course_fetched_at)*1000)::bigint,
    'expiresAt',(extract(epoch from p_course_expires_at)*1000)::bigint,'providerUpdateSequence',p_provider_update_sequence);
end;
$$;

revoke all on function public.register_soulgolf_device_course_cache_binding(text,uuid,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint) from public,anon,authenticated;
grant execute on function public.register_soulgolf_device_course_cache_binding(text,uuid,text,text,text,text,text,text,text,timestamptz,timestamptz,bigint,bigint,bigint) to service_role;

comment on table public.soulgolf_device_course_cache_registration_challenges is 'One-use create-only Stony Ford cache metadata registration; no course rows or facts; a binding row is inserted only when absent.';




-- Source v2-member-management/supabase/review/20261202120000_membership_friends_vip_shared_entitlements.sql
-- Development review package. Do not apply to Production.
-- Adds server-only Friends eligibility, one-time VIP acceptance and a
-- first-class VIP row in the shared membership_entitlements projection.


create table if not exists public.membership_friends_eligibility (
  member_id uuid primary key references auth.users(id) on delete cascade,
  approved_by uuid not null references auth.users(id),
  approved_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  note text,
  check ((revoked_at is null) = (revoked_by is null))
);

create table if not exists public.membership_vip_invitations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by uuid not null references auth.users(id),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  check ((accepted_at is null) = (expires_at is null)),
  check (expires_at is null or expires_at <= accepted_at + interval '6 months'),
  check ((revoked_at is null) = (revoked_by is null))
);

create table if not exists public.membership_admin_audit (
  id bigint generated always as identity primary key,
  actor uuid not null references auth.users(id),
  subject uuid not null references auth.users(id),
  action text not null check (action in ('friends_approve','friends_revoke','vip_invite','vip_accept','vip_revoke')),
  created_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb check (octet_length(details::text) <= 2048)
);

alter table public.membership_plan_catalog drop constraint if exists membership_plan_catalog_plan_key_check;
alter table public.membership_plan_catalog add constraint membership_plan_catalog_plan_key_check
  check (plan_key in ('soulanova_monthly','soulanova_annual','soulanova_vip'));
alter table public.membership_plan_catalog drop constraint if exists membership_plan_catalog_reference_amount_minor_check;
alter table public.membership_plan_catalog add constraint membership_plan_catalog_reference_amount_minor_check
  check (reference_amount_minor >= 0);
alter table public.membership_plan_catalog drop constraint if exists membership_plan_catalog_check;
alter table public.membership_plan_catalog add constraint membership_plan_catalog_check check (
  (plan_key = 'soulanova_monthly' and interval_unit = 'month' and reference_amount_minor = 999)
  or (plan_key = 'soulanova_annual' and interval_unit = 'year' and reference_amount_minor = 9900)
  or (plan_key = 'soulanova_vip' and interval_unit = 'month' and reference_amount_minor = 0)
);
insert into public.membership_plan_catalog
  (plan_key, entitlement_key, interval_unit, interval_count, reference_amount_minor, reference_currency, lifecycle_state)
values ('soulanova_vip','soulanova_all_access','month',1,0,'USD','sandbox')
on conflict (plan_key) do nothing;

alter table public.membership_entitlements drop constraint if exists membership_entitlements_provider_check;
alter table public.membership_entitlements add constraint membership_entitlements_provider_check
  check (provider in ('revenuecat','soulanova_vip'));

create index if not exists membership_vip_active
  on public.membership_vip_invitations(member_id, expires_at)
  where accepted_at is not null and revoked_at is null;

-- Upgrade installed SoulGolf SECURITY DEFINER entitlement checks in place.
-- Preserve each function body and ACL/security settings. Recognize direct
-- RevenueCat predicates independent of whitespace/line wrapping, or accept a
-- non-helper routine that delegates access exclusively to the patched helper.
-- Unknown entitlement reads stop the transaction instead of guessing.
do $$
declare
  v_name text;
  v_def text;
  v_before text;
  v_has_vip_guard boolean;
  v_required text[] := array[
    'soulgolf_watch_member_has_access',
    'soulgolf_enroll_watch_pair',
    'consume_soulgolf_device_cache_binding_update',
    'register_soulgolf_device_course_cache_binding'
  ];
  v_candidate_names text[] := array[
    'soulgolf_watch_member_has_access', 'soulgolf_enroll_watch_pair',
    'soulgolf_watch_round18_sequence_reserve', 'soulgolf_watch_direct_v3_sequence_reserve',
    'soulgolf_watch_direct_v3_sequence_consume', 'consume_soulgolf_device_cache_binding_update',
    'register_soulgolf_device_course_cache_binding'
  ];
  v_seen text[] := array[]::text[];
begin
  for v_name, v_def in
    select p.proname, pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname = any(v_candidate_names)
     order by p.proname, p.oid
  loop
    v_before := v_def;
    v_has_vip_guard := v_before ~* 'provider[[:space:]]*=[[:space:]]*''soulanova_vip'''
      and v_before ~* 'plan_key[[:space:]]*=[[:space:]]*''soulanova_vip'''
      and v_before ~* 'provider_product_id[[:space:]]*=[[:space:]]*''vip_six_months'''
      and v_before ~* 'underlying_store[[:space:]]+is[[:space:]]+null'
      and v_before ~* 'status[[:space:]]*=[[:space:]]*''active''';
    if not v_has_vip_guard then
    v_def := regexp_replace(v_def,
      $predicate$([[:alpha:]_][[:alnum:]_]*)\.provider[[:space:]]*=[[:space:]]*'revenuecat'[[:space:]]+and[[:space:]]*\1\.plan_key[[:space:]]+in[[:space:]]*\([[:space:]]*'soulanova_monthly'[[:space:]]*,[[:space:]]*'soulanova_annual'[[:space:]]*\)$predicate$,
      $expanded$((\1.provider = 'revenuecat' and \1.plan_key in ('soulanova_monthly','soulanova_annual')) or
        (\1.provider = 'soulanova_vip' and \1.plan_key = 'soulanova_vip' and \1.provider_product_id = 'vip_six_months'
          and \1.underlying_store is null and \1.status = 'active'))$expanded$,
      'gi');
    end if;
    if v_def <> v_before then
      execute v_def;
    elsif v_has_vip_guard then
      null; -- idempotent when the exact VIP guard is already present
    elsif v_name <> 'soulgolf_watch_member_has_access'
       and v_def ~* 'soulgolf_watch_member_has_access[[:space:]]*\('
       and v_def !~* 'membership_entitlements' then
      null; -- access is delegated to the separately patched authoritative helper
    else
      raise exception 'membership_entitlement_source_unrecognized:%', v_name;
    end if;
    v_seen := array_append(v_seen, v_name);
  end loop;
  foreach v_name in array v_required loop
    if not (v_name = any(v_seen)) then
      raise exception 'required_soulgolf_entitlement_routine_missing:%', v_name;
    end if;
  end loop;
end;
$$;

alter table public.membership_friends_eligibility enable row level security;
alter table public.membership_friends_eligibility force row level security;
alter table public.membership_vip_invitations enable row level security;
alter table public.membership_vip_invitations force row level security;
alter table public.membership_admin_audit enable row level security;
alter table public.membership_admin_audit force row level security;
revoke all on public.membership_friends_eligibility, public.membership_vip_invitations, public.membership_admin_audit from public, anon, authenticated;
grant select, insert, update, delete on public.membership_friends_eligibility, public.membership_vip_invitations, public.membership_admin_audit to service_role;
grant usage, select on sequence public.membership_admin_audit_id_seq to service_role;

create or replace function public.accept_membership_vip_invitation(p_member_id uuid, p_token_sha256 text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_invitation public.membership_vip_invitations%rowtype; v_now timestamptz := now(); v_expiry timestamptz;
begin
  if p_member_id is null or p_token_sha256 is null or p_token_sha256 !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  select * into v_invitation from public.membership_vip_invitations
    where token_hash = p_token_sha256 for update;
  if not found then return 'invalid'; end if;
  if v_invitation.member_id <> p_member_id then return 'member_mismatch'; end if;
  if v_invitation.revoked_at is not null then return 'revoked'; end if;
  if v_invitation.accepted_at is not null then
    if v_invitation.expires_at > v_now then return 'already_active'; end if;
    return 'expired';
  end if;
  v_expiry := v_now + interval '6 months';
  update public.membership_vip_invitations set accepted_at = v_now, expires_at = v_expiry
    where id = v_invitation.id and accepted_at is null and revoked_at is null;
  insert into public.membership_entitlements (
    member_id, entitlement_key, plan_key, provider, provider_subscription_id, provider_product_id,
    underlying_store, status, period_started_at, access_until, cancel_at_period_end,
    provider_event_created_at, verified_at
  ) values (
    p_member_id, 'soulanova_all_access', 'soulanova_vip', 'soulanova_vip', 'vip:' || v_invitation.id::text,
    'vip_six_months', null, 'active', v_now, v_expiry, false, v_now, v_now
  ) on conflict (provider, provider_subscription_id, entitlement_key) do update set
    status = 'active', access_until = excluded.access_until, period_started_at = excluded.period_started_at,
    provider_event_created_at = excluded.provider_event_created_at, verified_at = excluded.verified_at,
    updated_at = v_now
  where public.membership_entitlements.member_id = p_member_id;
  if not exists (select 1 from public.membership_entitlements e where e.provider = 'soulanova_vip'
    and e.provider_subscription_id = 'vip:' || v_invitation.id::text and e.member_id = p_member_id
    and e.access_until = v_expiry and e.status = 'active') then
    raise exception 'vip_entitlement_projection_failed';
  end if;
  insert into public.membership_admin_audit(actor, subject, action, details)
    values (p_member_id, p_member_id, 'vip_accept', jsonb_build_object('invitation_id', v_invitation.id));
  return 'accepted';
end;
$$;

create or replace function public.manage_membership_promotion(
  p_action text, p_actor uuid, p_member_id uuid default null,
  p_invitation_id uuid default null, p_token_sha256 text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_invitation public.membership_vip_invitations%rowtype; v_id uuid; v_count integer;
begin
  if p_actor is null or not exists (select 1 from public.membership_admin_roles r
    where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null) then
    return jsonb_build_object('result','unauthorized');
  end if;
  if p_action in ('friends_approve','friends_revoke') then
    if p_member_id is null then return jsonb_build_object('result','invalid'); end if;
    if p_action='friends_approve' then
      insert into public.membership_friends_eligibility(member_id,approved_by,approved_at,revoked_at,revoked_by)
      values(p_member_id,p_actor,now(),null,null)
      on conflict(member_id) do update set approved_by=excluded.approved_by,approved_at=excluded.approved_at,revoked_at=null,revoked_by=null;
    else
      update public.membership_friends_eligibility set revoked_at=now(),revoked_by=p_actor
        where member_id=p_member_id and revoked_at is null;
      get diagnostics v_count=row_count;
      if v_count=0 then return jsonb_build_object('result','not_found'); end if;
    end if;
    insert into public.membership_admin_audit(actor,subject,action,details)
      values(p_actor,p_member_id,case when p_action='friends_approve' then 'friends_approve' else 'friends_revoke' end,'{}'::jsonb);
    return jsonb_build_object('result','ok');
  elsif p_action='vip_invite' then
    if p_member_id is null or p_token_sha256 is null or p_token_sha256 !~ '^[0-9a-f]{64}$' then return jsonb_build_object('result','invalid'); end if;
    if exists(select 1 from public.membership_vip_invitations i where i.member_id=p_member_id and i.revoked_at is null
      and (i.accepted_at is null or i.expires_at>now())) then return jsonb_build_object('result','conflict'); end if;
    if exists(select 1 from public.membership_entitlements e where e.member_id=p_member_id and e.entitlement_key='soulanova_all_access'
      and e.provider='soulanova_vip' and e.status='active' and e.access_until>now()) then return jsonb_build_object('result','conflict'); end if;
    insert into public.membership_vip_invitations(member_id,token_hash,invited_by)
      values(p_member_id,p_token_sha256,p_actor) returning id into v_id;
    insert into public.membership_admin_audit(actor,subject,action,details)
      values(p_actor,p_member_id,'vip_invite',jsonb_build_object('invitation_id',v_id));
    return jsonb_build_object('result','ok','invitation_id',v_id);
  elsif p_action='vip_revoke' then
    if p_invitation_id is null then return jsonb_build_object('result','invalid'); end if;
    select * into v_invitation from public.membership_vip_invitations where id=p_invitation_id for update;
    if not found then return jsonb_build_object('result','not_found'); end if;
    update public.membership_vip_invitations set revoked_at=coalesce(revoked_at,now()),revoked_by=coalesce(revoked_by,p_actor)
      where id=p_invitation_id;
    update public.membership_entitlements set status='revoked',access_until=least(access_until,now()),verified_at=now(),updated_at=now()
      where provider='soulanova_vip' and provider_subscription_id='vip:'||p_invitation_id::text and member_id=v_invitation.member_id;
    insert into public.membership_admin_audit(actor,subject,action,details)
      values(p_actor,v_invitation.member_id,'vip_revoke',jsonb_build_object('invitation_id',p_invitation_id));
    return jsonb_build_object('result','ok');
  end if;
  return jsonb_build_object('result','invalid');
end;
$$;

revoke all on function public.accept_membership_vip_invitation(uuid,text) from public, anon, authenticated;
grant execute on function public.accept_membership_vip_invitation(uuid,text) to service_role;
comment on function public.accept_membership_vip_invitation(uuid,text) is 'Atomic one-time member-bound invitation redemption; creates the shared VIP entitlement row with a six-calendar-month expiry.';
revoke all on function public.manage_membership_promotion(text,uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.manage_membership_promotion(text,uuid,uuid,uuid,text) to service_role;




-- Source v2-member-management/supabase/review/20261202_membership_email_invitations.sql
-- Additive Development membership invitation workflow.
-- Existing Friends/VIP records and the shared entitlement policies are preserved.


create table if not exists public.membership_access_invitations (
  invitation_id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  invited_by uuid not null references auth.users(id),
  first_name text check (first_name is null or length(btrim(first_name)) between 1 and 80),
  last_name text check (last_name is null or length(btrim(last_name)) between 1 and 80),
  invitee_email text not null check (invitee_email = lower(btrim(invitee_email)) and length(invitee_email) between 3 and 254),
  benefit_key text not null check (benefit_key in ('vip_six_months','friends_30')),
  delivery_state text not null default 'sending' check (delivery_state in ('sending','sent','failed','accepted','revoked')),
  invited_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  delivery_started_at timestamptz,
  sent_at timestamptz,
  accepted_member_id uuid references auth.users(id),
  accepted_at timestamptz,
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  unique (invited_by, request_id),
  check ((delivery_state = 'accepted') = (accepted_at is not null)),
  check ((accepted_at is null) = (accepted_member_id is null)),
  check ((revoked_at is null) = (revoked_by is null)),
  check (delivery_state <> 'sent' or sent_at is not null)
);

create index if not exists membership_access_invitations_pending_email
  on public.membership_access_invitations (invitee_email, expires_at)
  where delivery_state in ('sending','sent','failed');

alter table public.membership_access_invitations enable row level security;
alter table public.membership_access_invitations force row level security;
revoke all on public.membership_access_invitations from public, anon, authenticated, service_role;

create or replace function public.create_membership_access_invitation(
  p_actor uuid, p_request_id uuid, p_first_name text, p_last_name text,
  p_email text, p_benefit_key text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_inv public.membership_access_invitations%rowtype;
  v_email text := lower(btrim(coalesce(p_email,'')));
begin
  if p_actor is null or p_request_id is null
    or not exists (select 1 from public.membership_admin_roles r
      where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null) then
    return jsonb_build_object('delivery_action','unauthorized');
  end if;
  if p_first_name is null or length(btrim(p_first_name)) not between 1 and 80
    or p_last_name is null or length(btrim(p_last_name)) not between 1 and 80
    or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
    or length(v_email)>254 or p_benefit_key is null or p_benefit_key not in ('vip_six_months','friends_30') then
    return jsonb_build_object('delivery_action','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
  select * into v_inv from public.membership_access_invitations
    where invited_by=p_actor and request_id=p_request_id for update;
  if found then
    if v_inv.delivery_state='accepted' then
      return jsonb_build_object('delivery_action','sent','invitation_id',v_inv.invitation_id,'benefit_key',v_inv.benefit_key);
    elsif v_inv.delivery_state='sent' and v_inv.expires_at>now() then
      return jsonb_build_object('delivery_action','sent','invitation_id',v_inv.invitation_id,'benefit_key',v_inv.benefit_key);
    elsif v_inv.delivery_state='sending' and v_inv.delivery_started_at>now()-interval '5 minutes' then
      return jsonb_build_object('delivery_action','in_progress','invitation_id',v_inv.invitation_id,'benefit_key',v_inv.benefit_key);
    end if;
    if v_inv.invitee_email<>v_email or v_inv.benefit_key<>p_benefit_key
      or v_inv.first_name<>btrim(p_first_name) or v_inv.last_name<>btrim(p_last_name) then
      return jsonb_build_object('delivery_action','request_conflict');
    end if;
    update public.membership_access_invitations set delivery_state='sending', delivery_started_at=now(),
      expires_at=now()+interval '30 days', sent_at=null
      where invitation_id=v_inv.invitation_id returning * into v_inv;
    return jsonb_build_object('delivery_action','send','invitation_id',v_inv.invitation_id,'benefit_key',v_inv.benefit_key);
  end if;
  if exists (select 1 from public.membership_access_invitations i
    where i.invitee_email=v_email and i.delivery_state in ('sending','sent')
      and i.expires_at>now() and i.revoked_at is null) then
    return jsonb_build_object('delivery_action','conflict');
  end if;
  insert into public.membership_access_invitations(
    request_id,invited_by,first_name,last_name,invitee_email,benefit_key,delivery_state,delivery_started_at
  ) values (
    p_request_id,p_actor,btrim(p_first_name),btrim(p_last_name),v_email,p_benefit_key,'sending',now()
  ) returning * into v_inv;
  return jsonb_build_object('delivery_action','send','invitation_id',v_inv.invitation_id,'benefit_key',v_inv.benefit_key);
end;
$$;

create or replace function public.finish_membership_access_invitation_delivery(
  p_actor uuid, p_invitation_id uuid, p_succeeded boolean
) returns text
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_rows integer;
begin
  if p_actor is null or not exists (select 1 from public.membership_admin_roles r
    where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null) then return 'unauthorized'; end if;
  update public.membership_access_invitations set
    delivery_state=case when p_succeeded then 'sent' else 'failed' end,
    sent_at=case when p_succeeded then now() else null end,
    delivery_started_at=null,
    first_name=case when p_succeeded then null else first_name end,
    last_name=case when p_succeeded then null else last_name end
  where invitation_id=p_invitation_id and invited_by=p_actor and delivery_state='sending';
  get diagnostics v_rows=row_count;
  return case when v_rows=1 then 'updated' else 'not_found' end;
end;
$$;

create or replace function public.accept_membership_access_invitation(
  p_member_id uuid, p_verified_email text, p_invitation_id uuid
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_inv public.membership_access_invitations%rowtype;
  v_now timestamptz := now();
  v_expiry timestamptz;
  v_email text := lower(btrim(coalesce(p_verified_email,'')));
  v_auth_email text;
  v_auth_confirmed_at timestamptz;
begin
  if p_member_id is null or p_invitation_id is null or v_email=''
    or not exists (select 1 from auth.users u where u.id=p_member_id) then
    return jsonb_build_object('result','invalid');
  end if;
  select lower(u.email),u.email_confirmed_at into v_auth_email,v_auth_confirmed_at
    from auth.users u where u.id=p_member_id;
  if v_auth_email is null or v_auth_confirmed_at is null then return jsonb_build_object('result','invalid'); end if;
  select * into v_inv from public.membership_access_invitations where invitation_id=p_invitation_id for update;
  if not found then return jsonb_build_object('result','invalid'); end if;
  if v_auth_email<>v_email or v_inv.invitee_email<>v_email then return jsonb_build_object('result','email_mismatch'); end if;
  if v_inv.revoked_at is not null or v_inv.delivery_state='revoked' then return jsonb_build_object('result','revoked'); end if;
  if v_inv.expires_at<=v_now then return jsonb_build_object('result','expired'); end if;
  if v_inv.delivery_state='accepted' then
    if v_inv.accepted_member_id=p_member_id then
      return jsonb_build_object('result','already_accepted','benefit_key',v_inv.benefit_key);
    end if;
    return jsonb_build_object('result','invalid');
  end if;
  if v_inv.delivery_state<>'sent' then return jsonb_build_object('result','invalid'); end if;
  if v_inv.benefit_key='vip_six_months' then
    v_expiry := v_now + interval '6 months';
    update public.membership_access_invitations set delivery_state='accepted',accepted_member_id=p_member_id,accepted_at=v_now
      where invitation_id=p_invitation_id and delivery_state='sent';
    insert into public.membership_entitlements (
      member_id,entitlement_key,plan_key,provider,provider_subscription_id,provider_product_id,
      underlying_store,status,period_started_at,access_until,cancel_at_period_end,
      provider_event_created_at,verified_at
    ) values (
      p_member_id,'soulanova_all_access','soulanova_vip','soulanova_vip','vip:'||p_invitation_id::text,
      'vip_six_months',null,'active',v_now,v_expiry,false,v_now,v_now
    ) on conflict (provider,provider_subscription_id,entitlement_key) do update set
      status='active',access_until=excluded.access_until,period_started_at=excluded.period_started_at,
      provider_event_created_at=excluded.provider_event_created_at,verified_at=excluded.verified_at,updated_at=v_now
    where public.membership_entitlements.member_id=p_member_id;
    if not exists (select 1 from public.membership_entitlements e where e.member_id=p_member_id
      and e.entitlement_key='soulanova_all_access' and e.plan_key='soulanova_vip'
      and e.provider='soulanova_vip' and e.provider_subscription_id='vip:'||p_invitation_id::text
      and e.provider_product_id='vip_six_months' and e.underlying_store is null
      and e.status='active' and e.access_until=v_expiry) then raise exception 'vip_entitlement_projection_failed'; end if;
    insert into public.membership_admin_audit(actor,subject,action,details)
      values(v_inv.invited_by,p_member_id,'vip_accept',jsonb_build_object('invitation_id',p_invitation_id));
  else
    update public.membership_access_invitations set delivery_state='accepted',accepted_member_id=p_member_id,accepted_at=v_now
      where invitation_id=p_invitation_id and delivery_state='sent';
    insert into public.membership_friends_eligibility(member_id,approved_by,approved_at,revoked_at,revoked_by,note)
      values(p_member_id,v_inv.invited_by,v_now,null,null,'email invitation '||p_invitation_id::text)
      on conflict(member_id) do update set approved_by=excluded.approved_by,approved_at=excluded.approved_at,
        revoked_at=null,revoked_by=null,note=excluded.note;
    insert into public.membership_admin_audit(actor,subject,action,details)
      values(v_inv.invited_by,p_member_id,'friends_approve',jsonb_build_object('invitation_id',p_invitation_id));
  end if;
  return jsonb_build_object('result','accepted','benefit_key',v_inv.benefit_key);
end;
$$;

revoke all on function public.create_membership_access_invitation(uuid,uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.finish_membership_access_invitation_delivery(uuid,uuid,boolean) from public, anon, authenticated;
revoke all on function public.accept_membership_access_invitation(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.create_membership_access_invitation(uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.finish_membership_access_invitation_delivery(uuid,uuid,boolean) to service_role;
grant execute on function public.accept_membership_access_invitation(uuid,text,uuid) to service_role;




-- Source v2-member-management/supabase/migrations/20261203223000_membership_twilio_invitations.sql
-- Development-only additive schema for personalized VIP/Friends email/SMS invites.
-- Do not apply to Production. SMS remains disabled until A2P campaign approval.


alter table public.membership_access_invitations
  alter column invitee_email drop not null,
  add column if not exists invitee_phone text,
  add column if not exists delivery_channel text not null default 'email',
  add column if not exists sms_consent_at timestamptz,
  add column if not exists sms_consent_actor uuid references auth.users(id),
  add column if not exists sms_consent_version text,
  add column if not exists sms_consent_source text,
  add column if not exists claim_token_sha256 text,
  add column if not exists email_delivery_state text not null default 'pending',
  add column if not exists sms_delivery_state text not null default 'not_requested',
  add column if not exists twilio_message_sid text,
  add column if not exists sms_status_updated_at timestamptz;

alter table public.membership_access_invitations
  add constraint membership_access_invitations_phone_e164
    check (invitee_phone is null or invitee_phone ~ '^\+[1-9][0-9]{7,14}$'),
  add constraint membership_access_invitations_channel_valid
    check (delivery_channel in ('email','sms','both')),
  add constraint membership_access_invitations_channel_contact_valid
    check ((delivery_channel not in ('email','both') or invitee_email is not null)
       and (delivery_channel not in ('sms','both') or invitee_phone is not null)),
  add constraint membership_access_invitations_sms_consent_valid
    check ((delivery_channel not in ('sms','both')) or
      (sms_consent_at is not null and sms_consent_version is not null and sms_consent_source is not null)),
  add constraint membership_access_invitations_claim_hash_valid
    check (claim_token_sha256 is null or claim_token_sha256 ~ '^[0-9a-f]{64}$'),
  add constraint membership_access_invitations_delivery_states_valid
    check (email_delivery_state in ('not_requested','pending','sent','failed') and
           sms_delivery_state in ('not_requested','pending','queued','sent','delivered','failed','undelivered','opted_out'));

create unique index if not exists membership_access_invitations_claim_hash_unique
  on public.membership_access_invitations(claim_token_sha256) where claim_token_sha256 is not null;
create index if not exists membership_access_invitations_phone_pending
  on public.membership_access_invitations(invitee_phone, expires_at)
  where invitee_phone is not null and delivery_state in ('sending','sent','failed');

create table if not exists public.membership_invitation_sms_optouts (
  phone_e164 text primary key check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  opted_out_at timestamptz not null default now(),
  source text not null check (source in ('twilio_stop','administrator')),
  provider_message_sid text,
  created_at timestamptz not null default now()
);
create table if not exists public.membership_invitation_sms_events (
  provider_message_sid text not null,
  provider_status text not null check (provider_status in ('accepted','queued','sending','sent','delivered','failed','undelivered','canceled')),
  invitation_id uuid references public.membership_access_invitations(invitation_id),
  error_code text check (error_code is null or error_code ~ '^[0-9]{1,8}$'),
  received_at timestamptz not null default now(),
  primary key(provider_message_sid, provider_status)
);
create table if not exists public.membership_invitation_sms_consents (
  phone_e164 text primary key check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  benefit_key text not null check (benefit_key in ('vip_six_months','friends_30')),
  consent_at timestamptz not null default now(),
  consent_source text not null check (consent_source='inbound_keyword'),
  consent_version text not null check (consent_version='sms-opt-in-page-v1'),
  consent_message_sid text not null check (consent_message_sid ~ '^SM[0-9a-fA-F]{32}$'),
  used_at timestamptz,
  invitation_id uuid references public.membership_access_invitations(invitation_id),
  opted_out_at timestamptz,
  opt_out_message_sid text check (opt_out_message_sid is null or opt_out_message_sid ~ '^SM[0-9a-fA-F]{32}$'),
  updated_at timestamptz not null default now(),
  check ((used_at is null) = (invitation_id is null))
);
create table if not exists public.membership_invitation_sms_consent_audit (
  event_id bigint generated always as identity primary key,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  event_type text not null check (event_type in ('opt_in','opt_out')),
  benefit_key text check (benefit_key is null or benefit_key in ('vip_six_months','friends_30')),
  provider_message_sid text check (provider_message_sid is null or provider_message_sid ~ '^SM[0-9a-fA-F]{32}$'),
  occurred_at timestamptz not null default now()
);
create unique index if not exists membership_invitation_sms_consent_audit_provider_event_unique
  on public.membership_invitation_sms_consent_audit(provider_message_sid,event_type) where provider_message_sid is not null;
alter table public.membership_invitation_sms_optouts enable row level security;
alter table public.membership_invitation_sms_optouts force row level security;
alter table public.membership_invitation_sms_events enable row level security;
alter table public.membership_invitation_sms_events force row level security;
alter table public.membership_invitation_sms_consents enable row level security;
alter table public.membership_invitation_sms_consents force row level security;
alter table public.membership_invitation_sms_consent_audit enable row level security;
alter table public.membership_invitation_sms_consent_audit force row level security;
revoke all on public.membership_invitation_sms_optouts, public.membership_invitation_sms_events, public.membership_invitation_sms_consents, public.membership_invitation_sms_consent_audit from public, anon, authenticated, service_role;

create or replace function public.record_membership_invitation_sms_optin(p_phone text,p_benefit_key text,p_sid text)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_audit_id bigint;
begin
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_benefit_key is null or p_benefit_key not in ('vip_six_months','friends_30') or p_sid is null or p_sid !~ '^SM[0-9a-fA-F]{32}$' then return 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sms-optin:'||p_phone,0));
  insert into public.membership_invitation_sms_consent_audit(phone_e164,event_type,benefit_key,provider_message_sid)
    values(p_phone,'opt_in',p_benefit_key,p_sid) on conflict do nothing returning event_id into v_audit_id;
  if v_audit_id is null then return 'duplicate'; end if;
  insert into public.membership_invitation_sms_consents(phone_e164,benefit_key,consent_at,consent_source,consent_version,consent_message_sid,used_at,invitation_id,opted_out_at,opt_out_message_sid,updated_at)
    values(p_phone,p_benefit_key,now(),'inbound_keyword','sms-opt-in-page-v1',p_sid,null,null,null,null,now())
    on conflict(phone_e164) do update set benefit_key=excluded.benefit_key,consent_at=excluded.consent_at,consent_source=excluded.consent_source,
      consent_version=excluded.consent_version,consent_message_sid=excluded.consent_message_sid,used_at=null,invitation_id=null,opted_out_at=null,opt_out_message_sid=null,updated_at=now();
  delete from public.membership_invitation_sms_optouts where phone_e164=p_phone;
  return 'updated';
end; $$;

create or replace function public.create_membership_access_invitation_v2(
  p_actor uuid,p_request_id uuid,p_first_name text,p_last_name text,p_email text,p_phone text,
  p_benefit_key text,p_channel text,p_sms_consent boolean,p_consent_version text,p_claim_token_sha256 text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.membership_access_invitations%rowtype; v_email text:=nullif(lower(btrim(coalesce(p_email,''))), ''); v_consent_at timestamptz; v_consent_version text;
begin
  if p_actor is null or p_request_id is null or not exists(select 1 from public.membership_admin_roles r where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null)
    then return jsonb_build_object('delivery_action','unauthorized'); end if;
  if p_first_name is null or length(btrim(p_first_name)) not between 1 and 80 or p_last_name is null or length(btrim(p_last_name)) not between 1 and 80
    or p_benefit_key is null or p_benefit_key not in ('vip_six_months','friends_30') or p_channel is null or p_channel not in ('email','sms','both')
    or (p_channel in ('email','both') and (v_email is null or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' or length(v_email)>254))
    or (p_channel in ('sms','both') and (p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_sms_consent is distinct from true or p_consent_version is distinct from 'sms-opt-in-page-v1'))
    or (p_channel not in ('sms','both') and p_phone is not null and p_phone !~ '^\+[1-9][0-9]{7,14}$')
    or p_claim_token_sha256 is null or p_claim_token_sha256 !~ '^[0-9a-f]{64}$' then return jsonb_build_object('delivery_action','invalid'); end if;
  if p_channel in ('sms','both') and exists(select 1 from public.membership_invitation_sms_optouts o where o.phone_e164=p_phone) then
    return jsonb_build_object('delivery_action','opted_out'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text||':'||p_request_id::text,0));
  select * into v from public.membership_access_invitations where invited_by=p_actor and request_id=p_request_id for update;
  if found then
    if v.claim_token_sha256=p_claim_token_sha256 and v.benefit_key=p_benefit_key and v.delivery_channel=p_channel and v.invitee_email is not distinct from v_email and v.invitee_phone is not distinct from p_phone then
      return jsonb_build_object('delivery_action',case when v.delivery_state='sent' then 'sent' else 'in_progress' end,'invitation_id',v.invitation_id,'benefit_key',v.benefit_key,'email_state',v.email_delivery_state,'sms_state',v.sms_delivery_state);
    end if;
    return jsonb_build_object('delivery_action','request_conflict');
  end if;
  if v_email is not null then perform pg_advisory_xact_lock(hashtextextended('email:'||v_email,0)); end if;
  if p_phone is not null then perform pg_advisory_xact_lock(hashtextextended('phone:'||p_phone,0)); end if;
  if (v_email is not null and exists(select 1 from public.membership_access_invitations i where i.invitee_email=v_email and i.delivery_state in ('sending','sent') and i.expires_at>now() and i.revoked_at is null))
    or (p_phone is not null and exists(select 1 from public.membership_access_invitations i where i.invitee_phone=p_phone and i.delivery_state in ('sending','sent') and i.expires_at>now() and i.revoked_at is null)) then
    return jsonb_build_object('delivery_action','conflict'); end if;
  if p_channel in ('sms','both') then
    select consent_at,consent_version into v_consent_at,v_consent_version from public.membership_invitation_sms_consents
      where phone_e164=p_phone and benefit_key=p_benefit_key and opted_out_at is null and used_at is null for update;
    if not found then return jsonb_build_object('delivery_action','no_consent'); end if;
  end if;
  insert into public.membership_access_invitations(request_id,invited_by,first_name,last_name,invitee_email,invitee_phone,benefit_key,delivery_state,delivery_started_at,
    delivery_channel,sms_consent_at,sms_consent_actor,sms_consent_version,sms_consent_source,claim_token_sha256,email_delivery_state,sms_delivery_state)
  values(p_request_id,p_actor,btrim(p_first_name),btrim(p_last_name),v_email,p_phone,p_benefit_key,'sending',now(),p_channel,
    case when p_channel in ('sms','both') then v_consent_at end,null,
    case when p_channel in ('sms','both') then v_consent_version end,case when p_channel in ('sms','both') then 'inbound_keyword' end,p_claim_token_sha256,
    case when p_channel in ('email','both') then 'pending' else 'not_requested' end,
    case when p_channel in ('sms','both') then 'pending' else 'not_requested' end)
  returning * into v;
  if p_channel in ('sms','both') then
    update public.membership_invitation_sms_consents set used_at=now(),invitation_id=v.invitation_id,updated_at=now() where phone_e164=p_phone;
  end if;
  return jsonb_build_object('delivery_action','send','invitation_id',v.invitation_id,'benefit_key',v.benefit_key,'email_state',v.email_delivery_state,'sms_state',v.sms_delivery_state);
end; $$;

create or replace function public.finish_membership_access_invitation_delivery_v2(p_actor uuid,p_invitation_id uuid,p_email_succeeded boolean,p_twilio_message_sid text)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.membership_access_invitations%rowtype;
begin
  if p_actor is null or not exists(select 1 from public.membership_admin_roles r where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null) then return 'unauthorized'; end if;
  update public.membership_access_invitations set
    email_delivery_state=case when delivery_channel in ('email','both') then case when p_email_succeeded then 'sent' else 'failed' end else 'not_requested' end,
    sms_delivery_state=case when delivery_channel in ('sms','both') then case when p_twilio_message_sid is not null then 'queued' else 'failed' end else 'not_requested' end,
    twilio_message_sid=p_twilio_message_sid,
    delivery_state=case when (delivery_channel not in ('email','both') or p_email_succeeded) and (delivery_channel not in ('sms','both') or p_twilio_message_sid is not null) then 'sent' else 'failed' end,
    sent_at=case when (delivery_channel not in ('email','both') or p_email_succeeded) and (delivery_channel not in ('sms','both') or p_twilio_message_sid is not null) then now() end,
    delivery_started_at=null,first_name=null,last_name=null
  where invitation_id=p_invitation_id and invited_by=p_actor and delivery_state='sending' returning * into v;
  if not found then return 'not_found'; end if;
  return case when v.delivery_state='sent' then 'sent' else 'partial_or_failed' end;
end; $$;

create or replace function public.record_membership_invitation_sms_status(p_sid text,p_status text,p_error_code text)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid; v_phone text;
begin
  if p_sid is null or p_sid !~ '^SM[0-9a-fA-F]{32}$' or p_status not in ('accepted','queued','sending','sent','delivered','failed','undelivered','canceled') or (p_error_code is not null and p_error_code !~ '^[0-9]{1,8}$') then return 'invalid'; end if;
  select invitation_id,invitee_phone into v_id,v_phone from public.membership_access_invitations where twilio_message_sid=p_sid for update;
  if not found then return 'not_found'; end if;
  insert into public.membership_invitation_sms_events(provider_message_sid,provider_status,invitation_id,error_code)
    values(p_sid,p_status,v_id,p_error_code) on conflict do nothing;
  update public.membership_access_invitations set sms_delivery_state=case when p_status in ('accepted','queued','sending','sent','delivered','failed','undelivered') then p_status else sms_delivery_state end,
    sms_status_updated_at=now(),delivery_state=case when p_status='delivered' and (delivery_channel='sms' or email_delivery_state='sent') then 'sent' else delivery_state end,
    sent_at=case when p_status='delivered' and (delivery_channel='sms' or email_delivery_state='sent') then coalesce(sent_at,now()) else sent_at end
  where invitation_id=v_id;
  return 'updated';
end; $$;

create or replace function public.record_membership_invitation_sms_optout(p_phone text,p_sid text)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_sid is not null and p_sid !~ '^SM[0-9a-fA-F]{32}$' then return 'invalid'; end if;
  if p_sid is not null and exists(select 1 from public.membership_invitation_sms_consent_audit where provider_message_sid=p_sid and event_type='opt_out') then return 'duplicate'; end if;
  insert into public.membership_invitation_sms_optouts(phone_e164,source,provider_message_sid) values(p_phone,'twilio_stop',p_sid)
    on conflict(phone_e164) do update set opted_out_at=now(),source='twilio_stop',provider_message_sid=excluded.provider_message_sid;
  insert into public.membership_invitation_sms_consent_audit(phone_e164,event_type,provider_message_sid) values(p_phone,'opt_out',p_sid) on conflict do nothing;
  update public.membership_invitation_sms_consents set opted_out_at=now(),opt_out_message_sid=p_sid,updated_at=now() where phone_e164=p_phone;
  update public.membership_access_invitations set sms_delivery_state='opted_out',sms_status_updated_at=now()
    where invitee_phone=p_phone and delivery_state not in ('accepted','revoked') and delivery_state<>'sent';
  return 'updated';
end; $$;

create or replace function public.accept_membership_access_invitation_v2(p_member_id uuid,p_token_sha256 text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.membership_access_invitations%rowtype; v_now timestamptz:=now(); v_expiry timestamptz; v_confirmed boolean;
begin
  if p_member_id is null or p_token_sha256 !~ '^[0-9a-f]{64}$' then return jsonb_build_object('result','invalid'); end if;
  select * into v from public.membership_access_invitations where claim_token_sha256=p_token_sha256 for update;
  if not found then return jsonb_build_object('result','invalid'); end if;
  if v.revoked_at is not null or v.delivery_state='revoked' then return jsonb_build_object('result','revoked'); end if;
  if v.expires_at<=v_now then return jsonb_build_object('result','expired'); end if;
  if v.delivery_state='accepted' then return case when v.accepted_member_id=p_member_id then jsonb_build_object('result','already_accepted','benefit_key',v.benefit_key) else jsonb_build_object('result','invalid') end; end if;
  if v.delivery_state<>'sent'
    or (v.delivery_channel in ('email','both') and v.email_delivery_state<>'sent')
    or (v.delivery_channel in ('sms','both') and v.sms_delivery_state not in ('queued','sent','delivered')) then
    return jsonb_build_object('result','invalid');
  end if;
  select (u.email_confirmed_at is not null or u.phone_confirmed_at is not null) into v_confirmed from auth.users u where u.id=p_member_id;
  if v_confirmed is distinct from true then return jsonb_build_object('result','unverified_member'); end if;
  if exists(select 1 from public.membership_entitlements e where e.member_id=p_member_id and e.entitlement_key='soulanova_all_access' and e.status='active' and e.access_until>v_now and e.plan_key='soulanova_vip' and e.provider_subscription_id='vip:'||v.invitation_id::text) then
    return jsonb_build_object('result','member_has_access'); end if;
  if v.benefit_key='vip_six_months' then
    v_expiry:=v_now+interval '6 months';
    insert into public.membership_entitlements(member_id,entitlement_key,plan_key,provider,provider_subscription_id,provider_product_id,underlying_store,status,period_started_at,access_until,cancel_at_period_end,provider_event_created_at,verified_at)
    values(p_member_id,'soulanova_all_access','soulanova_vip','soulanova_vip','vip:'||v.invitation_id::text,'vip_six_months',null,'active',v_now,v_expiry,false,v_now,v_now)
    on conflict(provider,provider_subscription_id,entitlement_key) do update set status='active',access_until=excluded.access_until,period_started_at=excluded.period_started_at,provider_event_created_at=excluded.provider_event_created_at,verified_at=excluded.verified_at,updated_at=v_now where public.membership_entitlements.member_id=p_member_id;
    if not exists(select 1 from public.membership_entitlements e where e.member_id=p_member_id and e.entitlement_key='soulanova_all_access' and e.provider='soulanova_vip' and e.provider_subscription_id='vip:'||v.invitation_id::text and e.status='active') then raise exception 'vip_entitlement_projection_failed'; end if;
  else
    insert into public.membership_friends_eligibility(member_id,approved_by,approved_at,revoked_at,revoked_by,note) values(p_member_id,v.invited_by,v_now,null,null,'invitation '||v.invitation_id::text)
    on conflict(member_id) do update set approved_by=excluded.approved_by,approved_at=excluded.approved_at,revoked_at=null,revoked_by=null,note=excluded.note;
  end if;
  update public.membership_access_invitations set delivery_state='accepted',accepted_member_id=p_member_id,accepted_at=v_now where invitation_id=v.invitation_id and delivery_state='sent';
  insert into public.membership_admin_audit(actor,subject,action,details) values(v.invited_by,p_member_id,case when v.benefit_key='vip_six_months' then 'vip_accept' else 'friends_approve' end,jsonb_build_object('invitation_id',v.invitation_id,'channel',v.delivery_channel));
  return jsonb_build_object('result','accepted','benefit_key',v.benefit_key);
end; $$;

revoke all on function public.create_membership_access_invitation_v2(uuid,uuid,text,text,text,text,text,text,boolean,text,text) from public,anon,authenticated;
revoke all on function public.finish_membership_access_invitation_delivery_v2(uuid,uuid,boolean,text) from public,anon,authenticated;
revoke all on function public.record_membership_invitation_sms_status(text,text,text) from public,anon,authenticated;
revoke all on function public.record_membership_invitation_sms_optout(text,text) from public,anon,authenticated;
revoke all on function public.record_membership_invitation_sms_optin(text,text,text) from public,anon,authenticated;
revoke all on function public.accept_membership_access_invitation_v2(uuid,text) from public,anon,authenticated;
grant execute on function public.create_membership_access_invitation_v2(uuid,uuid,text,text,text,text,text,text,boolean,text,text) to service_role;
grant execute on function public.finish_membership_access_invitation_delivery_v2(uuid,uuid,boolean,text) to service_role;
grant execute on function public.record_membership_invitation_sms_status(text,text,text) to service_role;
grant execute on function public.record_membership_invitation_sms_optout(text,text) to service_role;
grant execute on function public.record_membership_invitation_sms_optin(text,text,text) to service_role;
grant execute on function public.accept_membership_access_invitation_v2(uuid,text) to service_role;




-- Source v2-member-management/supabase/migrations/20261204211800_shared_all_access_member_data_enforcement.sql
-- Soulanova Development shared All Access policy for member data.
-- Applied only to project rhkaerduobytsmezllpe under the owner-authorized Development rollout.
-- The caller identity is always auth.uid(); no member ID is accepted from clients.


DO $$
BEGIN
  IF to_regclass('public.membership_entitlements') IS NULL
     OR to_regclass('public.soulwalk_sessions') IS NULL
     OR to_regclass('public.freestyle_sessions') IS NULL
     OR to_regclass('public.strength_workout_completions') IS NULL
     OR to_regclass('public.nutrition_entries') IS NULL
     OR to_regclass('public.nutrition_goals') IS NULL
     OR to_regclass('public.nutrition_favorites') IS NULL
     OR to_regclass('public.nutrition_saved_recipes') IS NULL
     OR to_regclass('public.nutrition_saved_meals') IS NULL
     OR to_regclass('public.nutrition_saved_meal_items') IS NULL THEN
    RAISE EXCEPTION 'SHARED_ACCESS_ENFORCEMENT_DEPENDENCY_MISSING';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN (
      'soulwalk_sessions','freestyle_sessions','strength_workout_completions',
      'nutrition_entries','nutrition_goals','nutrition_favorites','nutrition_saved_recipes',
      'nutrition_saved_meals','nutrition_saved_meal_items'
    ) AND NOT c.relrowsecurity
  ) THEN RAISE EXCEPTION 'SHARED_ACCESS_TARGET_RLS_DISABLED'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname='public' AND p.tablename IN (
      'soulwalk_sessions','freestyle_sessions','strength_workout_completions',
      'nutrition_entries','nutrition_goals','nutrition_favorites','nutrition_saved_recipes',
      'nutrition_saved_meals','nutrition_saved_meal_items'
    ) AND p.permissive='PERMISSIVE' AND p.policyname NOT IN (
      'soulwalk own select','soulwalk own insert','soulwalk own update','soulwalk own delete',
      'Members view own SoulWalk sessions','Members insert own SoulWalk sessions',
      'freestyle_select_own','freestyle_insert_own','freestyle_delete_own',
      'strength completions read own','strength completions insert own','strength completions delete own',
      'goals own select','goals own insert','goals own update','goals own delete',
      'entries own select','entries own insert','entries own update','entries own delete',
      'nutrition_favorites_owner_all','nutrition_saved_recipes_owner_all',
      'nutrition_saved_meals_owner_all','nutrition_saved_meal_items_owner_all'
    )
  ) THEN RAISE EXCEPTION 'SHARED_ACCESS_UNREVIEWED_RLS_POLICY'; END IF;
END $$;

-- This is the same normalized entitlement source used by the SoulFuel server
-- resolver: RevenueCat monthly/annual or the signed six-month VIP projection.
CREATE OR REPLACE FUNCTION public.soulanova_current_all_access_until()
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT max(e.access_until)
  FROM public.membership_entitlements AS e
  WHERE e.member_id = auth.uid()
    AND e.entitlement_key = 'soulanova_all_access'
    AND e.access_until > statement_timestamp()
    AND (
      (
        e.provider = 'revenuecat'
        AND e.plan_key IN ('soulanova_monthly', 'soulanova_annual')
        AND e.status IN ('active', 'canceled')
      )
      OR (
        e.provider = 'revenuecat'
        AND e.plan_key IN ('soulanova_monthly', 'soulanova_annual')
        AND e.status = 'billing_issue'
        AND e.paid_through_until > statement_timestamp()
        AND e.access_until <= e.paid_through_until
      )
      OR (
        e.provider = 'revenuecat'
        AND e.plan_key IN ('soulanova_monthly', 'soulanova_annual')
        AND e.status = 'grace'
        AND e.provider_confirmed_grace IS TRUE
        AND e.paid_through_until IS NOT NULL
        AND e.access_until <= e.paid_through_until + interval '72 hours'
      )
      OR (
        e.provider = 'soulanova_vip'
        AND e.plan_key = 'soulanova_vip'
        AND e.provider_product_id = 'vip_six_months'
        AND e.provider_subscription_id ~* '^vip:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        AND e.underlying_store IS NULL
        AND e.status = 'active'
      )
    )
    AND coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'true'
$$;

REVOKE ALL ON FUNCTION public.soulanova_current_all_access_until() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.soulanova_has_current_all_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL AND public.soulanova_current_all_access_until() IS NOT NULL
$$;

REVOKE ALL ON FUNCTION public.soulanova_has_current_all_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soulanova_has_current_all_access() TO authenticated;

-- Read-only client contract for App's shared gate:
-- {schemaVersion:1,memberId,entitlementKey,active,accessUntil}.
-- memberId and active are computed on the server from auth.uid() and the
-- normalized entitlement table, never from caller-supplied identity/claims.
CREATE OR REPLACE FUNCTION public.soulanova_get_my_all_access()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object(
    'schemaVersion', 1,
    'memberId', auth.uid(),
    'entitlementKey', 'soulanova_all_access',
    'active', auth.uid() IS NOT NULL AND public.soulanova_current_all_access_until() IS NOT NULL,
    'accessUntil', public.soulanova_current_all_access_until()
  )
$$;

REVOKE ALL ON FUNCTION public.soulanova_get_my_all_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soulanova_get_my_all_access() TO authenticated;

-- Existing program table policies are retained during preparation.

-- Source v2-member-management/supabase/migrations/20261207090000_membership_admin_panel_v1.sql
-- Review-only Development migration for audited V1 member administration.
-- Does not create users, invitations, or entitlements and does not alter Production.


create table if not exists public.membership_admin_member_flags (
  member_id uuid primary key references auth.users(id) on delete cascade,
  is_test_account boolean not null default false,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.membership_admin_member_flags enable row level security;
alter table public.membership_admin_member_flags force row level security;
revoke all on public.membership_admin_member_flags from public, anon, authenticated;
grant select, insert, update on public.membership_admin_member_flags to service_role;

create table if not exists public.membership_admin_panel_audit (
  id bigint generated always as identity primary key,
  actor uuid not null references auth.users(id),
  subject uuid references auth.users(id) on delete set null,
  request_id uuid not null,
  action text not null check (action in ('mark_test_account','unmark_test_account','friends_approve','friends_revoke','vip_revoke','suspend','unsuspend')),
  outcome text not null check (outcome in ('started','succeeded','rejected','failed')),
  details jsonb not null default '{}'::jsonb check (octet_length(details::text) <= 2048),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(actor, request_id),
  check ((outcome = 'started') = (completed_at is null))
);
create index if not exists membership_admin_panel_audit_subject_recent
  on public.membership_admin_panel_audit(subject, created_at desc);
create index if not exists membership_admin_panel_audit_recent
  on public.membership_admin_panel_audit(created_at desc);

create or replace function public.membership_admin_search_members(p_actor uuid, p_query text, p_limit integer default 31)
returns table(member_id uuid, email text, phone text, created_at timestamptz, last_sign_in_at timestamptz,
  email_confirmed_at timestamptz, banned_until timestamptz, user_metadata jsonb)
language sql security definer set search_path = pg_catalog, public, auth as $$
  select u.id, u.email::text, u.phone::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until, u.raw_user_meta_data
  from auth.users u
  where exists(select 1 from public.membership_admin_roles r where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null)
    and p_query is not null and length(btrim(p_query)) between 2 and 120
    and (u.id::text = btrim(p_query) or u.email ilike '%' || btrim(p_query) || '%'
      or coalesce(u.raw_user_meta_data->>'first_name','') ilike '%' || btrim(p_query) || '%'
      or coalesce(u.raw_user_meta_data->>'last_name','') ilike '%' || btrim(p_query) || '%'
      or coalesce(u.raw_user_meta_data->>'firstName','') ilike '%' || btrim(p_query) || '%'
      or coalesce(u.raw_user_meta_data->>'lastName','') ilike '%' || btrim(p_query) || '%'
      or coalesce(u.raw_user_meta_data->>'name','') ilike '%' || btrim(p_query) || '%'
      or coalesce(u.raw_user_meta_data->>'full_name','') ilike '%' || btrim(p_query) || '%'
      or coalesce(u.phone,'') ilike '%' || btrim(p_query) || '%')
  order by u.created_at desc limit greatest(1, least(coalesce(p_limit,31),51));
$$;

create or replace function public.membership_admin_member_count(p_actor uuid)
returns bigint language sql security definer set search_path = pg_catalog, public, auth as $$
  select case when exists(select 1 from public.membership_admin_roles r where r.member_id=p_actor and r.role_key='platform_admin' and r.revoked_at is null)
    then (select count(*) from auth.users) else 0 end;
$$;
revoke all on function public.membership_admin_search_members(uuid,text,integer) from public, anon, authenticated;
revoke all on function public.membership_admin_member_count(uuid) from public, anon, authenticated;
grant execute on function public.membership_admin_search_members(uuid,text,integer) to service_role;
grant execute on function public.membership_admin_member_count(uuid) to service_role;
alter table public.membership_admin_panel_audit enable row level security;
alter table public.membership_admin_panel_audit force row level security;
revoke all on public.membership_admin_panel_audit from public, anon, authenticated;
grant select, insert, update on public.membership_admin_panel_audit to service_role;
revoke all on sequence public.membership_admin_panel_audit_id_seq from public, anon, authenticated;
grant usage, select on sequence public.membership_admin_panel_audit_id_seq to service_role;

comment on table public.membership_admin_member_flags is 'Server-only administrative test-account label; does not create or alter Auth identities.';
comment on table public.membership_admin_panel_audit is 'Server-only audit for member administration; details exclude credentials and invitation contact data.';




-- Source v2-member-management/supabase/migrations/20261207165000_membership_admin_invitation_read_rpc.sql
-- Narrow, admin-authorized read path for V1 invitation views.
-- The invitation table remains inaccessible to every API role; no records are changed.


create or replace function public.membership_admin_invitation_data(
  p_actor uuid,
  p_member_id uuid default null,
  p_limit integer default 200
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
set row_security = off
as $function$
declare
  result jsonb;
  bounded_limit integer;
begin
  if p_actor is null or not exists (
    select 1 from public.membership_admin_roles r
    where r.member_id = p_actor and r.role_key = 'platform_admin' and r.revoked_at is null
  ) then
    raise exception 'administrator required' using errcode = '42501';
  end if;

  bounded_limit := greatest(0, least(coalesce(p_limit, 200), case when p_member_id is null then 200 else 25 end));

  select jsonb_build_object(
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'invitation_id', i.invitation_id,
        'invitee_email', i.invitee_email,
        'invitee_phone', i.invitee_phone,
        'benefit_key', i.benefit_key,
        'delivery_channel', i.delivery_channel,
        'delivery_state', i.delivery_state,
        'email_delivery_state', i.email_delivery_state,
        'sms_delivery_state', i.sms_delivery_state,
        'invited_at', i.invited_at,
        'sent_at', i.sent_at,
        'accepted_at', i.accepted_at,
        'expires_at', i.expires_at
      ) order by i.invited_at desc)
      from (
        select invitation_id, invitee_email, invitee_phone, benefit_key, delivery_channel,
          delivery_state, email_delivery_state, sms_delivery_state, invited_at, sent_at,
          accepted_at, expires_at
        from public.membership_access_invitations
        where p_member_id is null or accepted_member_id = p_member_id
        order by invited_at desc
        limit bounded_limit
      ) i
    ), '[]'::jsonb),
    'totalCount', (select count(*) from public.membership_access_invitations),
    'pendingCount', (select count(*) from public.membership_access_invitations
      where delivery_state = 'sent' and expires_at > now())
  ) into result;

  return result;
end;
$function$;

revoke all on function public.membership_admin_invitation_data(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.membership_admin_invitation_data(uuid, uuid, integer) to service_role;




-- Source v2-member-management/supabase/migrations/20261207190000_membership_admin_test_account_business_metrics.sql
-- Exclude explicitly flagged development/test identities from business counts.
-- Admin member and invitation lists remain inclusive for operational visibility.


create or replace function public.membership_admin_member_count(p_actor uuid)
returns bigint
language sql
security definer
set search_path = pg_catalog, public, auth
set row_security = off
as $function$
  select case when exists (
    select 1 from public.membership_admin_roles r
    where r.member_id = p_actor and r.role_key = 'platform_admin' and r.revoked_at is null
  ) then (
    select count(*) from auth.users u
    where not exists (
      select 1 from public.membership_admin_member_flags f
      where f.member_id = u.id and f.is_test_account is true
    )
  ) else 0 end;
$function$;

create or replace function public.membership_admin_invitation_data(
  p_actor uuid,
  p_member_id uuid default null,
  p_limit integer default 200
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
set row_security = off
as $function$
declare
  result jsonb;
  bounded_limit integer;
begin
  if p_actor is null or not exists (
    select 1 from public.membership_admin_roles r
    where r.member_id = p_actor and r.role_key = 'platform_admin' and r.revoked_at is null
  ) then
    raise exception 'administrator required' using errcode = '42501';
  end if;

  bounded_limit := greatest(0, least(coalesce(p_limit, 200), case when p_member_id is null then 200 else 25 end));

  select jsonb_build_object(
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'invitation_id', i.invitation_id,
        'invitee_email', i.invitee_email,
        'invitee_phone', i.invitee_phone,
        'benefit_key', i.benefit_key,
        'delivery_channel', i.delivery_channel,
        'delivery_state', i.delivery_state,
        'email_delivery_state', i.email_delivery_state,
        'sms_delivery_state', i.sms_delivery_state,
        'invited_at', i.invited_at,
        'sent_at', i.sent_at,
        'accepted_at', i.accepted_at,
        'expires_at', i.expires_at
      ) order by i.invited_at desc)
      from (
        select invitation_id, invitee_email, invitee_phone, benefit_key, delivery_channel,
          delivery_state, email_delivery_state, sms_delivery_state, invited_at, sent_at,
          accepted_at, expires_at
        from public.membership_access_invitations
        where p_member_id is null or accepted_member_id = p_member_id
        order by invited_at desc
        limit bounded_limit
      ) i
    ), '[]'::jsonb),
    'totalCount', (select count(*) from public.membership_access_invitations i
      where not exists (
        select 1 from public.membership_admin_member_flags f
        left join auth.users u on u.id = f.member_id
        where f.is_test_account is true and (
          i.accepted_member_id = f.member_id or
          (u.email is not null and lower(u.email) = lower(i.invitee_email))
        )
      )),
    'pendingCount', (select count(*) from public.membership_access_invitations i
      where i.delivery_state = 'sent' and i.expires_at > now()
      and not exists (
        select 1 from public.membership_admin_member_flags f
        left join auth.users u on u.id = f.member_id
        where f.is_test_account is true and (
          i.accepted_member_id = f.member_id or
          (u.email is not null and lower(u.email) = lower(i.invitee_email))
        )
      ))
  ) into result;

  return result;
end;
$function$;

revoke all on function public.membership_admin_member_count(uuid) from public, anon, authenticated;
grant execute on function public.membership_admin_member_count(uuid) to service_role;
revoke all on function public.membership_admin_invitation_data(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.membership_admin_invitation_data(uuid, uuid, integer) to service_role;




-- Source v2-member-management/supabase/migrations/20261211163000_membership_admin_requests_and_paid_members.sql
-- Development-only member administration read models. Existing keyword consent is the inbox source.


create or replace function public.membership_admin_sms_requests(p_actor uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public
as $$
  with authorized as (
    select 1 from public.membership_admin_roles
    where member_id = p_actor and role_key = 'platform_admin' and revoked_at is null
  ), requests as (
    select c.phone_e164 as phone, c.benefit_key as benefit, c.consent_at as requested_at,
      case
        when c.opted_out_at is not null then 'opted_out'
        when i.email_delivery_state = 'sent' or i.sms_delivery_state in ('queued', 'sent', 'delivered') then 'invitation_sent'
        when i.delivery_state = 'sending' then 'sending'
        when i.invitation_id is not null then 'review_delivery'
        else 'pending'
      end as status
    from authorized
    cross join public.membership_invitation_sms_consents c
    left join lateral (
      select i.invitation_id, i.delivery_state, i.email_delivery_state, i.sms_delivery_state
      from public.membership_access_invitations i
      where i.invitation_id = c.invitation_id or
        (i.invitee_phone = c.phone_e164 and i.benefit_key = c.benefit_key and i.invited_at >= c.consent_at)
      order by i.invited_at desc, i.invitation_id desc
      limit 1
    ) i on true
  )
  select jsonb_build_object(
    'pendingCount', (select count(*) from requests where status = 'pending'),
    'requests', coalesce((select jsonb_agg(to_jsonb(r) order by r.requested_at desc, r.phone)
      from (select * from requests order by (status = 'pending') desc, requested_at desc, phone limit 100) r), '[]'::jsonb)
  );
$$;

create or replace function public.membership_admin_paid_members(p_actor uuid, p_plan text, p_offset integer)
returns table(member_id uuid, email text, phone text, first_name text, last_name text, full_name text,
  plan_key text, status text, underlying_store text, access_until timestamptz)
language sql stable security definer set search_path = pg_catalog, public, auth
as $$
  with latest as (
    select distinct on (e.member_id, e.plan_key)
      e.member_id, e.plan_key, e.status, e.underlying_store, e.access_until, e.updated_at
    from public.membership_entitlements e
    where e.provider = 'revenuecat' and e.entitlement_key = 'soulanova_all_access'
      and e.member_id is not null and e.plan_key in ('soulanova_monthly', 'soulanova_annual')
      and (p_plan is null or e.plan_key = p_plan)
      and exists (select 1 from public.membership_admin_roles
        where member_id = p_actor and role_key = 'platform_admin' and revoked_at is null)
      and not exists (select 1 from public.membership_admin_member_flags f
        where f.member_id = e.member_id and f.is_test_account)
    order by e.member_id, e.plan_key,
      (e.access_until > now() and e.status in ('active', 'grace', 'billing_issue', 'canceled')) desc,
      e.updated_at desc, e.id
  )
  select l.member_id, u.email::text, u.phone::text,
    coalesce(nullif(u.raw_user_meta_data->>'first_name', ''), u.raw_user_meta_data->>'firstName'),
    coalesce(nullif(u.raw_user_meta_data->>'last_name', ''), u.raw_user_meta_data->>'lastName'),
    coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), u.raw_user_meta_data->>'name'),
    l.plan_key, l.status, l.underlying_store, l.access_until
  from latest l
  join auth.users u on u.id = l.member_id
  order by l.updated_at desc, l.member_id, l.plan_key
  limit 26 offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.membership_admin_sms_requests(uuid) from public, anon, authenticated;
grant execute on function public.membership_admin_sms_requests(uuid) to service_role;
revoke all on function public.membership_admin_paid_members(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.membership_admin_paid_members(uuid,text,integer) to service_role;




-- Source v2-member-management/supabase/migrations/20261212170000_membership_admin_directory.sql


create table public.membership_app_builds (
  member_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios','android')),
  app_version text not null check (app_version ~ '^[0-9]+([.][0-9]+){0,3}$' and length(app_version) <= 24),
  build_number text not null check (build_number ~ '^[0-9]+([.][0-9]+){0,3}$' and length(build_number) <= 24),
  last_seen_at timestamptz not null default now(),
  primary key (member_id, platform)
);
alter table public.membership_app_builds enable row level security;
revoke all on public.membership_app_builds from public, anon, authenticated;

create function public.membership_report_app_build(p_platform text, p_app_version text, p_build_number text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from auth.users where id = auth.uid() and not is_anonymous and deleted_at is null
  ) then
    raise exception 'Member sign-in required' using errcode = '42501';
  end if;
  insert into public.membership_app_builds as b (member_id, platform, app_version, build_number)
  values (auth.uid(), p_platform, p_app_version, p_build_number)
  on conflict (member_id, platform) do update set app_version = excluded.app_version,
    build_number = excluded.build_number, last_seen_at = now();
end;
$$;

create function public.membership_admin_directory(p_actor uuid, p_query text, p_enrollment text, p_offset integer)
returns table (member_id uuid, name text, email text, phone text, enrollments text[],
  access_until timestamptz, builds jsonb, is_test_account boolean)
language sql stable security definer set search_path = '' as $$
  with members as (
    select u.id, u.email::text, coalesce(u.phone::text, nullif(u.raw_user_meta_data->>'phone','')) as phone,
      coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''),
        nullif(concat_ws(' ', coalesce(u.raw_user_meta_data->>'first_name', u.raw_user_meta_data->>'firstName'),
                                coalesce(u.raw_user_meta_data->>'last_name', u.raw_user_meta_data->>'lastName')), '')) as name,
      u.created_at
    from auth.users u
    where not u.is_anonymous and u.deleted_at is null
      and exists (select 1 from public.membership_admin_roles where member_id=p_actor
        and role_key='platform_admin' and revoked_at is null)
  ), filtered as (
    select m.*, array_remove(array[
      case when exists (select 1 from public.membership_friends_eligibility f where f.member_id=m.id and f.revoked_at is null) then 'friends' end,
      case when 'soulanova_vip'=any(e.plans) then 'vip' end,
      case when 'soulanova_monthly'=any(e.plans) then 'monthly' end,
      case when 'soulanova_annual'=any(e.plans) then 'annual' end
    ],null) as enrollments, e.access_until
    from members m
    cross join lateral (
      select array_agg(x.plan_key) as plans, max(x.access_until) as access_until
      from public.membership_entitlements x
      where x.member_id=m.id and x.entitlement_key='soulanova_all_access'
        and x.status in ('active','grace','billing_issue','canceled') and x.access_until > now()
        and ((x.provider='revenuecat' and x.plan_key in ('soulanova_monthly','soulanova_annual'))
          or (x.provider='soulanova_vip' and x.plan_key='soulanova_vip'))
    ) e
    where coalesce(p_query,'')='' or strpos(lower(concat_ws(' ', m.name,m.email,m.phone,m.id)),lower(p_query))>0
  )
  select m.id,m.name,m.email,m.phone,m.enrollments,m.access_until,
    coalesce((select jsonb_agg(jsonb_build_object('platform',b.platform,'version',b.app_version,
      'build',b.build_number,'seenAt',b.last_seen_at) order by b.platform)
      from public.membership_app_builds b where b.member_id=m.id),'[]'::jsonb),
    coalesce((select f.is_test_account from public.membership_admin_member_flags f where f.member_id=m.id),false)
  from filtered m
  where p_enrollment is null or p_enrollment=any(m.enrollments)
    or (p_enrollment='none' and cardinality(m.enrollments)=0)
  order by m.created_at desc,m.id
  limit 26 offset greatest(coalesce(p_offset,0),0);
$$;

alter table public.membership_admin_panel_audit drop constraint membership_admin_panel_audit_action_check;
alter table public.membership_admin_panel_audit add constraint membership_admin_panel_audit_action_check
  check (action in ('mark_test_account','unmark_test_account','friends_approve','friends_revoke','vip_revoke','suspend','unsuspend','vip_extend','delete_member'));

-- Keep initial invitations at six months while allowing audited extensions.
alter table public.membership_vip_invitations
  add column admin_extended_until timestamptz;
alter table public.membership_vip_invitations drop constraint membership_vip_invitations_check1;
alter table public.membership_vip_invitations add constraint membership_vip_expiry_limit
  check (expires_at is null or expires_at <= greatest(accepted_at + interval '6 months',admin_extended_until));

create function public.membership_admin_extend_vip(p_actor uuid, p_member uuid, p_invitation uuid, p_request uuid, p_days integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  invitation public.membership_vip_invitations%rowtype;
  deadline timestamptz;
  prior public.membership_admin_panel_audit%rowtype;
begin
  if p_days is null or p_days not between 1 and 365 or not exists (
    select 1 from public.membership_admin_roles where member_id=p_actor and role_key='platform_admin' and revoked_at is null
  ) then return 'rejected'; end if;
  select * into invitation from public.membership_vip_invitations
    where id=p_invitation and member_id=p_member and revoked_at is null and accepted_at is not null for update;
  if not found then return 'not_found'; end if;
  deadline := greatest(invitation.expires_at,now()) + make_interval(days=>p_days);
  insert into public.membership_admin_panel_audit(actor,subject,request_id,action,outcome,details,completed_at)
    values(p_actor,p_member,p_request,'vip_extend','succeeded',
      jsonb_build_object('days',p_days,'invitationId',p_invitation,'accessUntil',deadline),now())
    on conflict (actor,request_id) do nothing;
  if not found then
    select * into prior from public.membership_admin_panel_audit where actor=p_actor and request_id=p_request;
    if prior.subject=p_member and prior.action='vip_extend' and prior.outcome='succeeded'
      and prior.details->>'invitationId'=p_invitation::text and prior.details->>'days'=p_days::text then return 'ok'; end if;
    return 'rejected';
  end if;
  update public.membership_entitlements set access_until=deadline,status='active',updated_at=now()
    where member_id=p_member and provider='soulanova_vip' and provider_subscription_id='vip:'||p_invitation::text
      and status in ('active','expired');
  if not found then raise exception 'VIP entitlement unavailable'; end if;
  update public.membership_vip_invitations set expires_at=deadline,admin_extended_until=deadline where id=p_invitation;
  return 'ok';
end;
$$;

revoke all on function public.membership_report_app_build(text,text,text) from public, anon, authenticated;
grant execute on function public.membership_report_app_build(text,text,text) to authenticated;
revoke all on function public.membership_admin_directory(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.membership_admin_directory(uuid,text,text,integer) to service_role;
revoke all on function public.membership_admin_extend_vip(uuid,uuid,uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.membership_admin_extend_vip(uuid,uuid,uuid,uuid,integer) to service_role;



-- Source 20261215175000_soulgolf_manual_rounds.sql


create table public.soulgolf_manual_rounds (
  member_id uuid not null references auth.users(id) on delete cascade,
  round_id text not null check (round_id ~ '^phone:[0-9]{10,}:[a-z0-9]{1,12}$'),
  modified_at_ms bigint not null check (modified_at_ms > 0),
  deleted boolean not null,
  scorecard jsonb not null check (
    jsonb_typeof(scorecard) = 'object' and octet_length(scorecard::text) <= 16384
    and coalesce(jsonb_typeof(scorecard->'scores') = 'array', false)
    and jsonb_array_length(scorecard->'scores') <= 18
  ),
  primary key (member_id, round_id)
);

alter table public.soulgolf_manual_rounds enable row level security;
revoke all on table public.soulgolf_manual_rounds from public, anon, authenticated;
grant select on table public.soulgolf_manual_rounds to authenticated;
create policy "Members read their manual rounds"
  on public.soulgolf_manual_rounds for select to authenticated
  using (member_id = (select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true));

create function public.soulgolf_save_manual_round(
  p_round_id text, p_modified_at_ms bigint, p_deleted boolean, p_scorecard jsonb
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  member uuid := auth.uid();
begin
  if member is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'A signed-in member is required' using errcode = '42501';
  end if;

  if p_modified_at_ms > (extract(epoch from clock_timestamp()) * 1000)::bigint + 300000 then
    raise exception 'The scorecard update time is in the future' using errcode = '22023';
  end if;

  insert into public.soulgolf_manual_rounds as stored (member_id, round_id, modified_at_ms, deleted, scorecard)
    values (member, p_round_id, p_modified_at_ms, p_deleted, p_scorecard)
  on conflict (member_id, round_id) do update
    set modified_at_ms = excluded.modified_at_ms, deleted = excluded.deleted, scorecard = excluded.scorecard
    where not stored.deleted and (
      excluded.modified_at_ms > stored.modified_at_ms
      or (excluded.modified_at_ms = stored.modified_at_ms and excluded.deleted)
    );

  return exists (
    select 1 from public.soulgolf_manual_rounds as saved
    where saved.member_id = member and saved.round_id = p_round_id
      and saved.modified_at_ms = p_modified_at_ms and saved.deleted = p_deleted
      and saved.scorecard = p_scorecard
  );
end;
$$;

revoke all on function public.soulgolf_save_manual_round(text, bigint, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.soulgolf_save_manual_round(text, bigint, boolean, jsonb) to authenticated;


do $$
begin
  if not has_function_privilege('authenticated', 'public.soulanova_get_my_all_access()', 'execute')
     or has_function_privilege('anon', 'public.soulanova_get_my_all_access()', 'execute')
     or has_table_privilege('authenticated', 'public.membership_entitlements', 'insert')
     or has_table_privilege('authenticated', 'public.membership_entitlements', 'update')
     or not has_function_privilege('authenticated', 'public.soulgolf_save_manual_round(text,bigint,boolean,jsonb)', 'execute')
     or has_function_privilege('anon', 'public.soulgolf_save_manual_round(text,bigint,boolean,jsonb)', 'execute') then
    raise exception 'Unexpected membership or score permission.';
  end if;
end
$$;
commit;
