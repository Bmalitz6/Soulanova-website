-- SoulStrength cross-device completion history.
-- Review and apply to DEVELOPMENT first, then production only after separate approval.
-- This file intentionally contains no service-role grants and is not executed by the app.

create table if not exists public.strength_workout_completions (
  completion_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_id text not null check (workout_id ~ '^(beginner|intermediate|advanced)-[a-z0-9-]+$'),
  workout_title text not null check (length(workout_title) between 1 and 160),
  difficulty text not null check (difficulty in ('Beginner', 'Intermediate', 'Advanced')),
  duration_minutes integer not null check (duration_minutes between 1 and 300),
  completed_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists strength_workout_completions_member_date_idx
  on public.strength_workout_completions (user_id, completed_at desc);

alter table public.strength_workout_completions enable row level security;

revoke all on table public.strength_workout_completions from public, anon, authenticated;
grant select, insert, delete on table public.strength_workout_completions to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'strength_workout_completions'
      and policyname = 'strength completions read own'
  ) then
    create policy "strength completions read own"
      on public.strength_workout_completions for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'strength_workout_completions'
      and policyname = 'strength completions insert own'
  ) then
    create policy "strength completions insert own"
      on public.strength_workout_completions for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'strength_workout_completions'
      and policyname = 'strength completions delete own'
  ) then
    create policy "strength completions delete own"
      on public.strength_workout_completions for delete to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end
$$;

notify pgrst, 'reload schema';
