-- SoulWalk V2. Apply after the existing movement-history tables are installed.
begin;

alter table public.freestyle_sessions
  add column if not exists environment text check (environment in ('outdoor', 'indoor')),
  add column if not exists completed_at timestamptz,
  add column if not exists workout_details jsonb check (
    jsonb_typeof(workout_details) = 'object'
    and workout_details->>'version' = '1'
    and octet_length(workout_details::text) <= 650000
  );
alter table public.freestyle_sessions drop constraint if exists freestyle_sessions_distance_source_check;
alter table public.freestyle_sessions add constraint freestyle_sessions_distance_source_check
  check (distance_source in ('gps', 'health', 'none', 'treadmill'));
create index if not exists freestyle_sessions_member_completed_idx
  on public.freestyle_sessions (user_id, (coalesce(completed_at, created_at)));

create table if not exists public.soul_activity_challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  mode text not null check (mode in ('personal', 'competition', 'team')),
  metric text not null check (metric in ('steps', 'workouts')),
  start_date date not null,
  end_date date not null check (end_date - start_date between 0 and 89),
  target integer check (target > 0),
  join_code uuid unique not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  check ((mode = 'competition' and target is null) or (mode <> 'competition' and target is not null))
);

create table if not exists public.soul_activity_challenge_members (
  challenge_id uuid not null references public.soul_activity_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  participant_id uuid unique not null default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 35),
  steps integer check (steps >= 0),
  steps_through timestamptz,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id),
  check ((steps is null) = (steps_through is null))
);
create index if not exists soul_activity_challenge_members_by_user
  on public.soul_activity_challenge_members (user_id, challenge_id);

alter table public.soul_activity_challenges enable row level security;
alter table public.soul_activity_challenge_members enable row level security;
revoke all on public.soul_activity_challenges, public.soul_activity_challenge_members from public, anon, authenticated;

create or replace function public.create_soul_activity_challenge(
  p_id uuid, p_title text, p_mode text, p_metric text, p_start date, p_end date, p_target integer, p_name text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  found_challenge public.soul_activity_challenges%rowtype;
begin
  if member_id is null then raise exception 'Sign in to create a challenge.' using errcode = '42501'; end if;
  if p_id is null or p_title is null or char_length(btrim(p_title)) not between 1 and 60
    or p_name is null or char_length(btrim(p_name)) not between 1 and 35
    or p_mode is null or p_mode not in ('personal', 'competition', 'team')
    or p_metric is null or p_metric not in ('steps', 'workouts')
    or p_start is null or p_end is null or p_end - p_start not between 0 and 89
    or (p_mode = 'competition' and p_target is not null)
    or (p_mode <> 'competition' and (p_target is null or p_target < 1)) then
    raise exception 'Check the challenge name, dates and goal.' using errcode = '22023';
  end if;
  select * into found_challenge from public.soul_activity_challenges where id = p_id;
  if not found and p_start < (now() at time zone 'UTC')::date then
    raise exception 'Choose a start date on or after today (UTC).' using errcode = '22023';
  end if;
  insert into public.soul_activity_challenges(id, owner_id, title, mode, metric, start_date, end_date, target)
    values(p_id, member_id, btrim(p_title), p_mode, p_metric, p_start, p_end, p_target)
    on conflict (id) do nothing;
  select * into found_challenge from public.soul_activity_challenges where id = p_id;
  if found_challenge.owner_id is distinct from member_id or found_challenge.title is distinct from btrim(p_title)
    or found_challenge.mode is distinct from p_mode or found_challenge.metric is distinct from p_metric
    or found_challenge.start_date is distinct from p_start or found_challenge.end_date is distinct from p_end
    or found_challenge.target is distinct from p_target then
    raise exception 'That challenge could not be created. Start a new challenge and retry.' using errcode = '22023';
  end if;
  insert into public.soul_activity_challenge_members(challenge_id, user_id, display_name)
    values(p_id, member_id, btrim(p_name)) on conflict (challenge_id, user_id) do nothing;
end;
$$;

create or replace function public.join_soul_activity_challenge(p_code uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  selected_id uuid;
begin
  if member_id is null then raise exception 'Sign in to join a challenge.' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 35 then
    raise exception 'Enter the name you want other participants to see.' using errcode = '22023';
  end if;
  select id into selected_id from public.soul_activity_challenges
    where join_code = p_code and mode <> 'personal' and end_date >= (now() at time zone 'UTC')::date;
  if not found then raise exception 'This challenge code is invalid or the challenge has ended.' using errcode = '22023'; end if;
  insert into public.soul_activity_challenge_members(challenge_id, user_id, display_name)
    values(selected_id, member_id, btrim(p_name)) on conflict (challenge_id, user_id) do nothing;
end;
$$;

create or replace function public.sync_soul_activity_challenge_steps(p_id uuid, p_steps integer, p_through timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  starts timestamptz;
  ends timestamptz;
begin
  if member_id is null then raise exception 'Sign in to sync steps.' using errcode = '42501'; end if;
  select c.start_date::timestamp at time zone 'UTC', (c.end_date + 1)::timestamp at time zone 'UTC'
    into starts, ends
    from public.soul_activity_challenges c join public.soul_activity_challenge_members m on m.challenge_id = c.id
    where c.id = p_id and m.user_id = member_id and c.metric = 'steps';
  if not found then raise exception 'This step challenge is unavailable.' using errcode = '42501'; end if;
  if p_steps is null or p_steps < 0 or p_through is null or p_through <= starts or p_through > ends
      or p_through > now() + interval '2 minutes' then
    raise exception 'Choose step data from the challenge dates.' using errcode = '22023';
  end if;
  update public.soul_activity_challenge_members set steps = p_steps, steps_through = p_through
    where challenge_id = p_id and user_id = member_id and (steps_through is null or steps_through <= p_through);
end;
$$;

-- Leaving a shared challenge also removes that participant's published totals.
create or replace function public.leave_soul_activity_challenge(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare member_id uuid := auth.uid();
begin
  if member_id is null then raise exception 'Sign in to manage your challenges.' using errcode = '42501'; end if;
  if exists (select 1 from public.soul_activity_challenges where id = p_id and owner_id = member_id) then
    delete from public.soul_activity_challenges where id = p_id and owner_id = member_id;
  else
    delete from public.soul_activity_challenge_members where challenge_id = p_id and user_id = member_id;
  end if;
end;
$$;

create or replace function public.list_soul_activity_challenges()
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select c.*, c.start_date::timestamp at time zone 'UTC' as starts,
      (c.end_date + 1)::timestamp at time zone 'UTC' as ends
    from public.soul_activity_challenges c join public.soul_activity_challenge_members m on m.challenge_id = c.id
    where m.user_id = (select auth.uid())
  ), progress as (
    select c.id, m.participant_id, m.display_name, m.user_id = (select auth.uid()) as is_you, m.steps_through,
      case when c.metric = 'steps' then m.steps else (
        select count(distinct saved.workout_id) from (
          select w.id::text as workout_id from public.workout_sessions w
            where w.user_id = m.user_id and w.completed_at >= c.starts and w.completed_at < least(c.ends, now())
          union all
          select s.completion_id::text from public.strength_workout_completions s
            where s.user_id = m.user_id and s.completed_at >= c.starts and s.completed_at < least(c.ends, now())
          union all
          -- Some installations only store the guided session ID and creation timestamp.
          select coalesce(to_jsonb(g)->>'workout_session_id', g.id::text) from public.soulwalk_sessions g
            cross join lateral (select coalesce((to_jsonb(g)->>'completed_at')::timestamptz, g.created_at) as completed_at) guided
            where g.user_id = m.user_id and guided.completed_at >= c.starts and guided.completed_at < least(c.ends, now())
          union all
          select f.id::text from public.freestyle_sessions f
            where f.user_id = m.user_id and coalesce(f.completed_at, f.created_at) >= c.starts
              and coalesce(f.completed_at, f.created_at) < least(c.ends, now())
        ) saved
      ) end as total
    from mine c join public.soul_activity_challenge_members m on m.challenge_id = c.id
  ), details as (
    select id, jsonb_agg(jsonb_build_object('id', participant_id, 'name', display_name, 'is_you', is_you,
      'total', total, 'steps_through', steps_through) order by total desc nulls last, display_name, participant_id) as participants
    from progress group by id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', c.title, 'mode', c.mode, 'metric', c.metric, 'target', c.target,
    'start_date', c.start_date, 'end_date', c.end_date, 'starts_at', c.starts, 'ends_at', c.ends,
    'owner', c.owner_id = (select auth.uid()),
    'join_code', case when c.owner_id = (select auth.uid()) and c.mode <> 'personal' and now() < c.ends then c.join_code else null end,
    'participants', d.participants
  ) order by (c.ends <= now()), c.end_date desc, c.created_at desc), '[]'::jsonb)
  from mine c join details d on d.id = c.id;
$$;

revoke all on function public.create_soul_activity_challenge(uuid,text,text,text,date,date,integer,text),
  public.join_soul_activity_challenge(uuid,text), public.sync_soul_activity_challenge_steps(uuid,integer,timestamptz),
  public.leave_soul_activity_challenge(uuid), public.list_soul_activity_challenges() from public, anon;
grant execute on function public.create_soul_activity_challenge(uuid,text,text,text,date,date,integer,text),
  public.join_soul_activity_challenge(uuid,text), public.sync_soul_activity_challenge_steps(uuid,integer,timestamptz),
  public.leave_soul_activity_challenge(uuid), public.list_soul_activity_challenges() to authenticated;

commit;
