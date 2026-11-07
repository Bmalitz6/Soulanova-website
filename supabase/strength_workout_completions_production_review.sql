-- REVIEW ONLY — DO NOT RUN until separately authorized.
-- Intended target: Production Supabase project dscbavbnlubfmfhudqwy.
-- Before execution, open the Production Supabase SQL Editor and verify this exact
-- project ref in the dashboard. PostgreSQL SQL Editor scripts do not expose a
-- reliable Supabase project-ref setting that this file can independently attest.
-- This script is additive: it creates only public.strength_workout_completions,
-- its member/date index, RLS policies, and authenticated grants. It does not
-- update/delete existing rows, alter other tables, or grant service-role access.
-- If a relation already exists, inspect its columns, constraints, grants, and
-- policies first; do not treat CREATE TABLE IF NOT EXISTS as a schema check.
-- Current read-only PostgREST inspection returned PGRST205 (not present in schema
-- cache); direct Production catalog/RLS inspection remains outstanding.

do $$
begin
  if to_regclass('public.strength_workout_completions') is not null then
    raise exception 'strength_workout_completions already exists; inspect its schema, rows, grants, and RLS before using this migration';
  end if;
end
$$;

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
