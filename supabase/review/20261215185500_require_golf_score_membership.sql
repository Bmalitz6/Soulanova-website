-- Production-only, after the membership foundation.
begin;

create or replace function public.soulgolf_save_manual_round(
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

  if not public.soulanova_has_current_all_access() then
    raise exception 'Current Soulanova membership is required to save a round' using errcode = '42501';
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

commit;
