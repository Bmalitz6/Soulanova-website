begin;

-- Resolve an alternate listing against the active publication only. The ZIP
-- narrows the search before the full name and locality are compared.
create index if not exists course_packs_postal_code_idx on soulgolf_v2.course_packs
  ((left(payload::jsonb->'identity'->>'postalCode', 5)));

create or replace function public.soulgolf_v2_read_course_by_identity(
  p_name text, p_city text, p_state text, p_postal_code text
) returns text language sql stable security definer set search_path=''
as $$
  select case when count(*) = 1 then min(m.payload) end
  from (
    select p.payload
    from soulgolf_v2.course_packs p
    join soulgolf_v2.catalogue c on c.singleton and p.revision=c.course_revisions->>p.course_id::text
    where left(p.payload::jsonb->'identity'->>'postalCode', 5)=p_postal_code
      and p.payload::jsonb->'identity'->>'countryCode'='US'
      and p.payload::jsonb->'identity'->>'state'=p_state
      and regexp_replace(lower(normalize(p.payload::jsonb->'identity'->>'name', NFKD)), '[^a-z0-9]', '', 'g')=p_name
      and regexp_replace(lower(normalize(p.payload::jsonb->'identity'->>'city', NFKD)), '[^a-z0-9]', '', 'g')=p_city
    limit 2
  ) m
$$;

revoke all on function public.soulgolf_v2_read_course_by_identity(text,text,text,text) from public, anon, authenticated;
grant execute on function public.soulgolf_v2_read_course_by_identity(text,text,text,text) to service_role;

commit;
