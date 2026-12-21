-- Apple purchases use the same confirmed Auth account and subscription catalog
-- as the website. The signed billing webhook remains the entitlement writer.
alter table public.membership_checkout_claims
  add column if not exists checkout_source text not null default 'stripe'
  check (checkout_source in ('stripe', 'app_store'));

-- App Review and TestFlight purchases use Apple's sandbox, even with the
-- distribution binary. Only explicitly enrolled, time-limited test accounts
-- may project those receipts on the production member backend.
create table if not exists public.membership_apple_review_accounts (
  member_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '30 days')
);
alter table public.membership_apple_review_accounts enable row level security;
alter table public.membership_apple_review_accounts force row level security;
revoke all on public.membership_apple_review_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.membership_apple_review_accounts to service_role;

create or replace function public.soulanova_bound_apple_review_access()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare review_expires timestamptz;
begin
  if new.underlying_store = 'app_store' and new.provider_subscription_id like 'apple-sandbox:%' then
    select a.expires_at into review_expires from public.membership_apple_review_accounts a
      where a.member_id = new.member_id for share;
    if review_expires is null or review_expires <= now() then
      new.status := 'revoked';
      new.access_until := least(new.access_until, now());
    else
      new.access_until := least(new.access_until, review_expires);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.soulanova_bound_apple_review_access() from public, anon, authenticated;
drop trigger if exists soulanova_bound_apple_review_access on public.membership_entitlements;
create trigger soulanova_bound_apple_review_access before insert or update on public.membership_entitlements
  for each row execute function public.soulanova_bound_apple_review_access();

-- Revoke the sandbox projection if a test account is removed or its window
-- shortened. Real Apple and Stripe entitlements are unaffected.
create or replace function public.soulanova_expire_apple_review_access()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    update public.membership_entitlements set status = 'revoked', access_until = least(access_until, now()), updated_at = now()
      where member_id = old.member_id and underlying_store = 'app_store' and provider_subscription_id like 'apple-sandbox:%';
    return old;
  end if;
  update public.membership_entitlements set access_until = least(access_until, new.expires_at), updated_at = now()
    where member_id = old.member_id and underlying_store = 'app_store' and provider_subscription_id like 'apple-sandbox:%';
  return new;
end;
$$;
revoke all on function public.soulanova_expire_apple_review_access() from public, anon, authenticated;
drop trigger if exists soulanova_expire_apple_review_access on public.membership_apple_review_accounts;
create trigger soulanova_expire_apple_review_access after update of expires_at or delete on public.membership_apple_review_accounts
  for each row execute function public.soulanova_expire_apple_review_access();

create or replace function public.soulanova_get_my_apple_checkout()
returns jsonb
language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
declare
  member uuid := auth.uid();
  active boolean;
  products jsonb;
  open_source text;
  friends boolean;
begin
  if member is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true'
    or not exists (select 1 from auth.users u where u.id = member and u.email_confirmed_at is not null) then
    raise exception 'AUTH_REQUIRED';
  end if;

  active := public.soulanova_has_current_all_access();
  select coalesce(jsonb_agg(jsonb_build_object('planKey', m.plan_key, 'productId', m.provider_product_id)
    order by m.plan_key), '[]'::jsonb)
    into products
    from public.membership_product_map m
    where m.provider = 'app_store' and m.enabled and m.entitlement_key = 'soulanova_all_access'
      and (m.plan_key, m.provider_product_id) in (
        ('soulanova_monthly', 'com.soulanova.wellness.allaccess.monthly'),
        ('soulanova_annual', 'com.soulanova.wellness.allaccess.annual')
      );
  select c.checkout_source into open_source
    from public.membership_checkout_claims c
    where c.member_id = member and (
      (c.expires_at > statement_timestamp() and (c.state = 'open' or (c.state = 'creating' and c.lease_until > statement_timestamp())))
      or (not active and c.checkout_source = 'stripe' and c.state = 'complete'
          and c.expires_at + interval '24 hours' > statement_timestamp())
    ) order by case when c.state = 'complete' then 1 else 0 end, c.updated_at desc limit 1;
  friends := exists (select 1 from public.membership_friends_eligibility f
    where f.member_id = member and f.revoked_at is null);

  return jsonb_build_object('schemaVersion', 1, 'memberId', member, 'active', active,
    'friendsEligible', friends, 'openCheckout', open_source, 'products', products);
end;
$$;

create or replace function public.soulanova_claim_apple_checkout(p_product_id text, p_attempt_id uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  member uuid := auth.uid();
  account_state jsonb;
  plan text;
  attempt_hash text;
begin
  if member is null or p_attempt_id is null then raise exception 'AUTH_REQUIRED'; end if;
  account_state := public.soulanova_get_my_apple_checkout();
  if (account_state->>'active')::boolean then return 'active'; end if;
  select p->>'planKey' into plan from jsonb_array_elements(account_state->'products') p
    where p->>'productId' = p_product_id;
  if plan is null or jsonb_array_length(account_state->'products') <> 2 then return 'unavailable'; end if;
  if account_state->>'openCheckout' is not null then return 'busy'; end if;

  attempt_hash := encode(sha256(convert_to('app_store:' || member::text || ':' || p_attempt_id::text, 'UTF8')), 'hex');
  -- The existing unique open-claim index arbitrates against concurrent web
  -- checkout requests, even if both clients initiate a purchase together.
  update public.membership_checkout_claims set state = 'failed', lease_until = null, updated_at = now()
    where member_id = member and state in ('creating', 'open')
      and (expires_at <= now() or (state = 'creating' and lease_until <= now()));
  if exists (select 1 from public.membership_checkout_claims where member_id = member
    and state in ('creating', 'open')) then return 'busy'; end if;
  if exists (select 1 from public.membership_checkout_claims where member_id = member
    and request_key_sha256 = attempt_hash) then return 'busy'; end if;

  insert into public.membership_checkout_claims(member_id, request_key_sha256, plan_key,
    state, expires_at, checkout_source)
  values (member, attempt_hash, plan, 'open', now() + interval '30 minutes', 'app_store');
  return 'claimed';
exception when unique_violation then return 'busy';
end;
$$;

create or replace function public.soulanova_finish_apple_checkout(p_attempt_id uuid, p_outcome text)
returns boolean
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  member uuid := auth.uid();
  attempt_hash text;
begin
  if member is null or p_attempt_id is null or p_outcome not in ('cancelled', 'pending')
    or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then return false; end if;
  attempt_hash := encode(sha256(convert_to('app_store:' || member::text || ':' || p_attempt_id::text, 'UTF8')), 'hex');
  update public.membership_checkout_claims
    set state = case when p_outcome = 'cancelled' then 'failed' else 'open' end,
      expires_at = case when p_outcome = 'cancelled' then now() else greatest(expires_at, now() + interval '24 hours') end,
      updated_at = now()
    where member_id = member and request_key_sha256 = attempt_hash and checkout_source = 'app_store'
      and state = 'open';
  return found;
end;
$$;

revoke all on function public.soulanova_get_my_apple_checkout() from public, anon;
revoke all on function public.soulanova_claim_apple_checkout(text, uuid) from public, anon;
revoke all on function public.soulanova_finish_apple_checkout(uuid, text) from public, anon;
grant execute on function public.soulanova_get_my_apple_checkout() to authenticated;
grant execute on function public.soulanova_claim_apple_checkout(text, uuid) to authenticated;
grant execute on function public.soulanova_finish_apple_checkout(uuid, text) to authenticated;
