-- Team competitions and shared mileage goals. Apply after SoulWalk V2 activity challenges.
begin;

alter table public.soul_activity_challenges
  add column if not exists target_miles numeric(12,3),
  drop constraint if exists soul_activity_challenges_mode_check,
  drop constraint if exists soul_activity_challenges_metric_check,
  -- The original date-range check is soul_activity_challenges_check.
  drop constraint if exists soul_activity_challenges_check1,
  drop constraint if exists soul_activity_challenges_goal_check;

alter table public.soul_activity_challenges
  add constraint soul_activity_challenges_mode_check
    check (mode in ('personal', 'competition', 'team', 'team_competition')),
  add constraint soul_activity_challenges_metric_check check (metric in ('steps', 'workouts', 'miles')),
  add constraint soul_activity_challenges_goal_check check (
    (mode in ('competition', 'team_competition') and metric in ('steps', 'workouts')
      and target is null and target_miles is null)
    or (mode in ('personal', 'team') and metric in ('steps', 'workouts')
      and target is not null and target_miles is null)
    or (mode = 'team' and metric = 'miles' and target is null
      and target_miles is not null and target_miles between 0.001 and 1000000)
  );

create table if not exists public.soul_activity_challenge_teams (
  challenge_id uuid not null references public.soul_activity_challenges(id) on delete cascade,
  team_number integer not null check (team_number in (1, 2)),
  name text not null check (char_length(btrim(name)) between 1 and 35),
  join_code uuid unique not null default gen_random_uuid(),
  primary key (challenge_id, team_number)
);
alter table public.soul_activity_challenge_teams enable row level security;
revoke all on public.soul_activity_challenge_teams from public, anon, authenticated;

alter table public.soul_activity_challenge_members
  add column if not exists team_number integer,
  drop constraint if exists soul_activity_challenge_members_team_fkey;
alter table public.soul_activity_challenge_members
  add constraint soul_activity_challenge_members_team_fkey foreign key (challenge_id, team_number)
    references public.soul_activity_challenge_teams(challenge_id, team_number) on delete cascade;

create or replace function public.create_soul_activity_challenge_v2(
  p_id uuid, p_title text, p_mode text, p_metric text, p_start date, p_end date, p_target numeric,
  p_name text, p_first_team text, p_second_team text, p_owner_team integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  existing public.soul_activity_challenges%rowtype;
  competition boolean := p_mode = 'team_competition';
begin
  if member_id is null then raise exception 'Sign in to create a challenge.' using errcode = '42501'; end if;
  if p_mode is distinct from 'team_competition' and p_metric is distinct from 'miles' then
    if p_target is not null and (p_target not between 1 and 2147483647 or p_target <> trunc(p_target)) then
      raise exception 'Enter a positive whole-number goal.' using errcode = '22023';
    end if;
    perform public.create_soul_activity_challenge(p_id,p_title,p_mode,p_metric,p_start,p_end,p_target::integer,p_name);
    return;
  end if;

  if p_id is null or p_title is null or char_length(btrim(p_title)) not between 1 and 60
    or p_name is null or char_length(btrim(p_name)) not between 1 and 35
    or p_start is null or p_end is null or p_end - p_start not between 0 and 89
    or p_mode is null or p_metric is null then
    raise exception 'Check the challenge name, dates and goal.' using errcode = '22023';
  end if;
  if competition then
    if p_metric not in ('steps', 'workouts') or p_target is not null
      or p_first_team is null or char_length(btrim(p_first_team)) not between 1 and 35
      or p_second_team is null or char_length(btrim(p_second_team)) not between 1 and 35
      or lower(btrim(p_first_team)) = lower(btrim(p_second_team))
      or p_owner_team is null or p_owner_team not in (1, 2) then
      raise exception 'Enter two different team names and choose your team.' using errcode = '22023';
    end if;
  elsif p_mode <> 'team' or p_metric <> 'miles' or p_target is null
    or p_target not between 0.001 and 1000000 or p_target <> round(p_target, 3) then
    raise exception 'Enter a valid shared mileage goal.' using errcode = '22023';
  end if;

  if p_start < (now() at time zone 'UTC')::date and not exists (
    select 1 from public.soul_activity_challenges where id = p_id and owner_id = member_id
  ) then
    raise exception 'Choose a start date on or after today (UTC).' using errcode = '22023';
  end if;
  insert into public.soul_activity_challenges (id,owner_id,title,mode,metric,start_date,end_date,target_miles)
    values (p_id,member_id,btrim(p_title),p_mode,p_metric,p_start,p_end,p_target)
    on conflict (id) do nothing;
  select * into existing from public.soul_activity_challenges where id = p_id for update;
  if existing.owner_id is distinct from member_id or existing.title is distinct from btrim(p_title)
    or existing.mode is distinct from p_mode or existing.metric is distinct from p_metric
    or existing.start_date is distinct from p_start or existing.end_date is distinct from p_end
    or existing.target_miles is distinct from p_target then
    raise exception 'That challenge could not be created. Start a new challenge and retry.' using errcode = '22023';
  end if;

  if competition then
    insert into public.soul_activity_challenge_teams (challenge_id,team_number,name)
      values (p_id,1,btrim(p_first_team)), (p_id,2,btrim(p_second_team))
      on conflict (challenge_id,team_number) do nothing;
    if not exists (select 1 from public.soul_activity_challenge_teams
        where challenge_id = p_id and team_number = 1 and name = btrim(p_first_team))
      or not exists (select 1 from public.soul_activity_challenge_teams
        where challenge_id = p_id and team_number = 2 and name = btrim(p_second_team)) then
      raise exception 'Those teams could not be saved. Start a new challenge and retry.' using errcode = '22023';
    end if;
  end if;
  insert into public.soul_activity_challenge_members (challenge_id,user_id,display_name,team_number)
    values (p_id,member_id,btrim(p_name),case when competition then p_owner_team else null end)
    on conflict (challenge_id,user_id) do nothing;
  if competition and not exists (select 1 from public.soul_activity_challenge_members
    where challenge_id = p_id and user_id = member_id and team_number = p_owner_team) then
    raise exception 'You already joined the other team.' using errcode = '22023';
  end if;
end;
$$;

-- Older builds continue to join the challenge types shown in their own list.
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
    where join_code = p_code and mode in ('competition','team') and metric in ('steps','workouts')
      and end_date >= (now() at time zone 'UTC')::date;
  if not found then raise exception 'This challenge code is invalid or the challenge has ended.' using errcode = '22023'; end if;
  insert into public.soul_activity_challenge_members(challenge_id,user_id,display_name)
    values (selected_id,member_id,btrim(p_name)) on conflict (challenge_id,user_id) do nothing;
end;
$$;

create or replace function public.join_soul_activity_challenge_v2(p_code uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  selected_id uuid;
  selected_team integer;
begin
  if member_id is null then raise exception 'Sign in to join a challenge.' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 35 then
    raise exception 'Enter the name you want other participants to see.' using errcode = '22023';
  end if;
  select c.id,t.team_number into selected_id,selected_team
    from public.soul_activity_challenge_teams t join public.soul_activity_challenges c on c.id = t.challenge_id
    where t.join_code = p_code and c.mode = 'team_competition'
      and c.end_date >= (now() at time zone 'UTC')::date for key share of c,t;
  if not found then
    select id into selected_id from public.soul_activity_challenges
      where join_code = p_code and mode = 'team' and metric = 'miles'
        and end_date >= (now() at time zone 'UTC')::date for key share;
    if not found then
      perform public.join_soul_activity_challenge(p_code,p_name);
      return;
    end if;
  end if;
  insert into public.soul_activity_challenge_members(challenge_id,user_id,display_name,team_number)
    values (selected_id,member_id,btrim(p_name),selected_team) on conflict (challenge_id,user_id) do nothing;
  if selected_team is not null and not exists (select 1 from public.soul_activity_challenge_members
    where challenge_id = selected_id and user_id = member_id and team_number = selected_team) then
    raise exception 'You already joined the other team.' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.soul_activity_challenges_for_client(p_team_features boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select c.*, c.start_date::timestamp at time zone 'UTC' as starts,
      (c.end_date + 1)::timestamp at time zone 'UTC' as ends
    from public.soul_activity_challenges c join public.soul_activity_challenge_members m on m.challenge_id = c.id
    where m.user_id = (select auth.uid())
      and (p_team_features or (c.mode <> 'team_competition' and c.metric <> 'miles'))
  ), progress as (
    select c.id, m.participant_id, m.display_name, m.user_id = (select auth.uid()) as is_you,
      m.steps_through, m.team_number,
      case c.metric
        when 'steps' then m.steps
        when 'miles' then (
          select coalesce(sum(distances.miles),0) from (
            select max(saved.miles) as miles from (
              select coalesce(to_jsonb(g)->>'workout_session_id',g.id::text) as workout_id, g.distance_miles::numeric as miles
                from public.soulwalk_sessions g
                cross join lateral (select coalesce((to_jsonb(g)->>'completed_at')::timestamptz,g.created_at) as completed_at) guided
                where g.user_id = m.user_id and guided.completed_at >= c.starts and guided.completed_at < least(c.ends,now())
              union all
              select f.id::text, f.distance_miles::numeric from public.freestyle_sessions f
                where f.user_id = m.user_id and f.activity_type in ('walk','run')
                  and coalesce(f.completed_at,f.created_at) >= c.starts
                  and coalesce(f.completed_at,f.created_at) < least(c.ends,now())
            ) saved where saved.miles > 0 and saved.miles < 'Infinity'::numeric group by saved.workout_id
          ) distances
        )
        else (
          select count(distinct saved.workout_id) from (
            select w.id::text as workout_id from public.workout_sessions w
              where w.user_id = m.user_id and w.completed_at >= c.starts and w.completed_at < least(c.ends,now())
            union all
            select s.completion_id::text from public.strength_workout_completions s
              where s.user_id = m.user_id and s.completed_at >= c.starts and s.completed_at < least(c.ends,now())
            union all
            select coalesce(to_jsonb(g)->>'workout_session_id',g.id::text) from public.soulwalk_sessions g
              cross join lateral (select coalesce((to_jsonb(g)->>'completed_at')::timestamptz,g.created_at) as completed_at) guided
              where g.user_id = m.user_id and guided.completed_at >= c.starts and guided.completed_at < least(c.ends,now())
            union all
            select f.id::text from public.freestyle_sessions f
              where f.user_id = m.user_id and coalesce(f.completed_at,f.created_at) >= c.starts
                and coalesce(f.completed_at,f.created_at) < least(c.ends,now())
          ) saved
        )
      end as total
    from mine c join public.soul_activity_challenge_members m on m.challenge_id = c.id
  ), details as (
    select id, jsonb_agg(jsonb_build_object('id',participant_id,'name',display_name,'is_you',is_you,
      'total',total,'steps_through',steps_through)
      || case when team_number is null then '{}'::jsonb else jsonb_build_object('team_number',team_number) end
      order by total desc nulls last,display_name,participant_id) as participants,
      sum(total) as combined_total
    from progress group by id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'title',c.title,'mode',c.mode,'metric',c.metric,'target',coalesce(c.target_miles,c.target),
    'start_date',c.start_date,'end_date',c.end_date,'starts_at',c.starts,'ends_at',c.ends,
    'owner',c.owner_id = (select auth.uid()),
    'join_code', case when c.owner_id = (select auth.uid()) and c.mode in ('competition','team') and now() < c.ends then c.join_code else null end,
    'participants',d.participants
  ) || case when c.mode = 'team_competition' then jsonb_build_object('teams',(
    select jsonb_agg(jsonb_build_object('team_number',t.team_number,'name',t.name,
      'join_code',case when c.owner_id = (select auth.uid()) and now() < c.ends then t.join_code else null end)
      order by t.team_number)
    from public.soul_activity_challenge_teams t where t.challenge_id = c.id
  )) when c.metric = 'miles' then jsonb_build_object('team_total',d.combined_total)
    else '{}'::jsonb end order by (c.ends <= now()),c.end_date desc,c.created_at desc), '[]'::jsonb)
  from mine c join details d on d.id = c.id;
$$;

create or replace function public.list_soul_activity_challenges()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.soul_activity_challenges_for_client(false);
$$;

create or replace function public.list_soul_activity_challenges_v2()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.soul_activity_challenges_for_client(true);
$$;

revoke all on function public.soul_activity_challenges_for_client(boolean) from public,anon,authenticated;
revoke all on function public.create_soul_activity_challenge_v2(uuid,text,text,text,date,date,numeric,text,text,text,integer),
  public.join_soul_activity_challenge_v2(uuid,text), public.list_soul_activity_challenges_v2(),
  public.join_soul_activity_challenge(uuid,text), public.list_soul_activity_challenges() from public,anon;
grant execute on function public.create_soul_activity_challenge_v2(uuid,text,text,text,date,date,numeric,text,text,text,integer),
  public.join_soul_activity_challenge_v2(uuid,text), public.list_soul_activity_challenges_v2(),
  public.join_soul_activity_challenge(uuid,text), public.list_soul_activity_challenges() to authenticated;

commit;
