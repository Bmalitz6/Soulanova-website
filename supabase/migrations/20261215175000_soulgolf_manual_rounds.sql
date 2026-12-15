begin;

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

commit;
