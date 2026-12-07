-- REVIEW ONLY — Development project rhkaerduobytsmezllpe.
-- Requires separate owner approval. No device enrollment or course binding is inserted.
-- Stores public authorization metadata, revision counters and one-time challenge hashes only.
-- Never stores STRACKA payloads, geometry, scorecards, imagery, or device private keys.
begin;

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
commit;
