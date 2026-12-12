export interface AppleActivitySummary {
  date: string;
  activeEnergyBurned?: number;
  appleExerciseTime?: number;
  appleStandHours?: number;
  activeEnergyBurnedGoal?: number;
  appleExerciseTimeGoal?: number;
  appleStandHoursGoal?: number;
}

export interface SavedWorkoutSession {
  id: string;
  workout_name?: string | null;
  category?: string | null;
  duration_minutes?: number | null;
  completed_at?: string | null;
  user_id?: string | null;
}

export interface StrengthWorkoutCompletion {
  completion_id: string;
  user_id: string;
  workout_id?: string | null;
  workout_title?: string | null;
  difficulty?: string | null;
  duration_minutes?: number | null;
  completed_at?: string | null;
}

/** Returns true only for PostgREST/Postgres errors meaning workout_sessions is absent. */
export function isMissingWorkoutSessionsTable(error: {code?: string; message?: string} | null | undefined): boolean {
  if (!error) return false;
  const message = String(error.message ?? '').toLowerCase();
  return error.code === '42P01'
    || (error.code === 'PGRST205' && message.includes('workout_sessions'));
}

/**
 * Combines the existing session log with separately stored SoulStrength
 * completions. This is a read-model only: it never writes or duplicates rows.
 * Both inputs are filtered to the authenticated member as defense in depth.
 */
export function combineMemberWorkoutHistory(
  sessions: readonly SavedWorkoutSession[],
  strengthCompletions: readonly StrengthWorkoutCompletion[],
  memberId: string,
): SavedWorkoutSession[] {
  if (!memberId) return [];
  const combined: SavedWorkoutSession[] = [];
  const seen = new Set<string>();
  for (const session of sessions) {
    if (!session.id || session.user_id !== memberId) continue;
    const key = `session:${session.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(session);
  }
  for (const completion of strengthCompletions) {
    if (!completion.completion_id || completion.user_id !== memberId) continue;
    const key = `strength:${completion.completion_id}`;
    if (seen.has(key)) continue;
    // A historical Strength row may exist in the generic table. Collapse only
    // a high-confidence match (same member, title, duration, and near-identical
    // completion timestamp); unrelated sessions remain distinct.
    const normalized = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const completedAt = Date.parse(completion.completed_at ?? '');
    const alreadyInSessionLog = combined.some(session => {
      const sessionAt = Date.parse(session.completed_at ?? '');
      return normalized(session.category).includes('strength')
        && normalized(session.workout_name) === normalized(completion.workout_title)
        && session.duration_minutes === completion.duration_minutes
        && Number.isFinite(completedAt) && Number.isFinite(sessionAt)
        && Math.abs(completedAt - sessionAt) <= 60_000;
    });
    if (alreadyInSessionLog) continue;
    seen.add(key);
    combined.push({
      id: key,
      workout_name: completion.workout_title ?? null,
      category: 'Strength',
      duration_minutes: completion.duration_minutes ?? null,
      completed_at: completion.completed_at ?? null,
      user_id: completion.user_id,
    });
  }
  return combined.sort((left, right) => (right.completed_at ?? '').localeCompare(left.completed_at ?? ''));
}

export interface ActivityDay {
  dateKey: string;
  exerciseMinutes: number | null;
}

export interface ActivityTrend {
  source: 'apple-health' | 'soulanova-workouts' | 'unavailable';
  days: ActivityDay[];
}

export interface ActivitySnapshot {
  source: 'apple-health' | 'soulanova-workouts' | 'unavailable';
  activeCalories: number | null;
  exerciseMinutes: number | null;
  standHours: number | null;
}

export function activityDateKey(value: Date | string): string | null {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function nonnegativeMetric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function sumLoggedWorkoutMinutes(
  sessions: readonly SavedWorkoutSession[],
  dayKey: string,
): number {
  const seen = new Set<string>();
  return sessions.reduce((total, session) => {
    if (!session.id || seen.has(session.id)) return total;
    seen.add(session.id);
    if (String(session.category ?? '').toLowerCase().includes('meditat')) return total;
    if (activityDateKey(session.completed_at ?? '') !== dayKey) return total;
    const minutes = nonnegativeMetric(session.duration_minutes);
    return total + (minutes ?? 0);
  }, 0);
}

export function buildActivitySnapshot(
  todayKey: string,
  todaySummary: AppleActivitySummary | null,
  sessions: readonly SavedWorkoutSession[],
  workoutsLoaded: boolean,
): ActivitySnapshot {
  if (todaySummary && activityDateKey(todaySummary.date) === todayKey) {
    return {
      source: 'apple-health',
      activeCalories: nonnegativeMetric(todaySummary.activeEnergyBurned),
      exerciseMinutes: nonnegativeMetric(todaySummary.appleExerciseTime),
      standHours: nonnegativeMetric(todaySummary.appleStandHours),
    };
  }
  if (workoutsLoaded) {
    return {
      source: 'soulanova-workouts',
      activeCalories: null,
      exerciseMinutes: sumLoggedWorkoutMinutes(sessions, todayKey),
      standHours: null,
    };
  }
  return {
    source: 'unavailable',
    activeCalories: null,
    exerciseMinutes: null,
    standHours: null,
  };
}

export function buildSevenDayTrend(
  today: Date,
  summaries: readonly AppleActivitySummary[],
  sessions: readonly SavedWorkoutSession[],
  workoutsLoaded: boolean,
): ActivityTrend {
  const midnight = new Date(today);
  midnight.setHours(0, 0, 0, 0);
  midnight.setDate(midnight.getDate() - 6);
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(midnight);
    date.setDate(midnight.getDate() + index);
    return activityDateKey(date) as string;
  });

  if (summaries.length > 0) {
    const byDate = new Map(summaries.map(item => [activityDateKey(item.date), item]));
    return {
      source: 'apple-health',
      days: dates.map(dateKey => ({
        dateKey,
        exerciseMinutes: nonnegativeMetric(byDate.get(dateKey)?.appleExerciseTime),
      })),
    };
  }

  if (workoutsLoaded) {
    return {
      source: 'soulanova-workouts',
      days: dates.map(dateKey => ({
        dateKey,
        exerciseMinutes: sumLoggedWorkoutMinutes(sessions, dateKey),
      })),
    };
  }

  return { source: 'unavailable', days: dates.map(dateKey => ({ dateKey, exerciseMinutes: null })) };
}

export function safeGoal(value: unknown, min: number, max: number): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

export interface SavedDashboardWalk {
  id: string;
  user_id?: string | null;
  created_at: string;
  duration_minutes?: number | null;
  steps?: number | null;
  distance_miles?: number | null;
}

export interface SavedFreestyleActivity {
  id: string;
  user_id: string;
  activity_type?: string | null;
  duration_seconds?: number | null;
  created_at: string;
  steps?: number | null;
  distance_miles?: number | null;
}

/** Map existing authenticated Freestyle rows to the SoulWalk progress read model. */
export function combineMemberSoulWalkHistory(
  guidedWalks: readonly SavedDashboardWalk[],
  freestyleActivities: readonly SavedFreestyleActivity[],
  memberId: string,
): SavedDashboardWalk[] {
  if (!memberId) return [];
  const guided = guidedWalks.filter(walk => Boolean(walk.id) && walk.user_id === memberId && Boolean(walk.created_at));
  const freestyle = freestyleActivities.flatMap(activity => {
    if (!activity.id || activity.user_id !== memberId || !activity.created_at) return [];
    const seconds = nonnegativeMetric(activity.duration_seconds);
    return [{
      id: activity.id,
      created_at: activity.created_at,
      duration_minutes: seconds === null ? null : seconds / 60,
      steps: activity.steps ?? null,
      distance_miles: activity.distance_miles ?? null,
    }];
  });
  const unique = new Map<string, SavedDashboardWalk>();
  for (const walk of [...guided, ...freestyle]) if (!unique.has(walk.id)) unique.set(walk.id, walk);
  return [...unique.values()]
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0))
    .slice(0, 100);
}

export function countProgramsWithActivity(
  programs: readonly string[],
  sessions: readonly SavedWorkoutSession[],
  walks: readonly SavedDashboardWalk[],
): number {
  const uniqueWalks = new Map(walks.filter(walk => Boolean(walk.id)).map(walk => [walk.id, walk]));
  return programs.filter(program => program === 'SoulWalk'
    ? uniqueWalks.size > 0
    : programProgress(sessions, program === 'SoulStrength' ? 'Strength' : program).count > 0).length;
}

export function programProgressSummary(
  workoutState: 'loading' | 'ready' | 'error' | 'signed-out',
  walkState: 'loading' | 'ready' | 'error' | 'signed-out',
  recordedProgramCount: number,
): string {
  if (workoutState === 'signed-out' || walkState === 'signed-out') return 'Sign in to view saved progress';
  if (workoutState === 'loading' || walkState === 'loading') return 'Loading saved progress…';
  if (workoutState === 'error' || walkState === 'error') return 'Saved progress unavailable';
  return `${recordedProgramCount} ${recordedProgramCount === 1 ? 'program' : 'programs'} with recorded activity`;
}

/** Steps already show the effective activity-ring goal, so avoid a second goal caption. */
export function additionalMetricGoalLabel(metricId: string, goal: number | undefined, unit: string): string | null {
  if (metricId === 'steps' || typeof goal !== 'number' || !Number.isFinite(goal)) return null;
  return `Daily goal · ${goal.toLocaleString()} ${unit}`;
}

/** Session totals only: never treated as all-day HealthKit measurements. */
export function savedWalkMetrics(walks: readonly SavedDashboardWalk[], dayKey: string) {
  const seen = new Set<string>();
  const today = walks.filter(walk => {
    if (!walk.id || seen.has(walk.id)) return false;
    seen.add(walk.id);
    return activityDateKey(walk.created_at) === dayKey;
  });
  const total = (field: 'steps' | 'distance_miles') => {
    const values = today.map(walk => nonnegativeMetric(walk[field])).filter(value => value !== null);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  return {steps: total('steps'), distance: total('distance_miles')};
}

export function programProgress(sessions: readonly SavedWorkoutSession[], category: string) {
  const normalized = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '').replace(/^soul/, '');
  const seen = new Set<string>();
  const matching = sessions.filter(session => {
    if (!session.id || seen.has(session.id)) return false;
    seen.add(session.id);
    return normalized(session.category ?? '') === normalized(category)
      && activityDateKey(session.completed_at ?? '') !== null;
  });
  const minutes = matching.map(session => nonnegativeMetric(session.duration_minutes)).filter(value => value !== null);
  return {count: matching.length, minutes: minutes.length ? minutes.reduce((sum, value) => sum + value, 0) : null};
}
