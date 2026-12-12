import type { StrengthWorkoutPlan } from './strengthWorkouts';

export type StrengthWorkoutHistory = Record<string, { completedCount: number; lastCompletedAt: string }>;
export type StrengthWorkoutCompletion = {
  completion_id: string;
  user_id: string;
  workout_id: string;
  workout_title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  duration_minutes: number;
  completed_at: string;
};
export type DetailedStrengthWorkoutHistory = Record<string, {
  completedCount: number;
  lastCompletedAt: string;
  completionIds?: string[];
  pendingCompletions?: StrengthWorkoutCompletion[];
}>;
type Storage = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<void> };

export class StrengthWorkoutHistoryReadError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = 'StrengthWorkoutHistoryReadError';
  }
}

export function strengthWorkoutHistoryKey(userId: string) {
  if (!userId) throw Error('Sign in to save member workout progress.');
  return `soulanova-strength-workouts-v1:${userId}`;
}

export function normalizeStrengthWorkoutHistory(value: unknown): StrengthWorkoutHistory {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const normalized: StrengthWorkoutHistory = {};
  for (const [id, record] of Object.entries(value)) {
    if (!id || !record || typeof record !== 'object') continue;
    const candidate = record as Partial<StrengthWorkoutHistory[string]>;
    if (Number.isInteger(candidate.completedCount) && (candidate.completedCount ?? 0) > 0 && typeof candidate.lastCompletedAt === 'string') {
      normalized[id] = { completedCount: candidate.completedCount as number, lastCompletedAt: candidate.lastCompletedAt };
    }
  }
  return normalized;
}

function normalizeDetailedHistory(value: unknown): DetailedStrengthWorkoutHistory {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const normalized: DetailedStrengthWorkoutHistory = {};
  for (const [id, record] of Object.entries(value)) {
    if (!id || !record || typeof record !== 'object') continue;
    const candidate = record as Partial<DetailedStrengthWorkoutHistory[string]>;
    if (!Number.isInteger(candidate.completedCount) || (candidate.completedCount ?? 0) < 0 || typeof candidate.lastCompletedAt !== 'string') continue;
    const completionIds = Array.isArray(candidate.completionIds) ? candidate.completionIds.filter(item => typeof item === 'string') : [];
    const pendingCompletions = Array.isArray(candidate.pendingCompletions) ? candidate.pendingCompletions.filter(isStrengthWorkoutCompletion) : [];
    normalized[id] = {
      completedCount: candidate.completedCount as number,
      lastCompletedAt: candidate.lastCompletedAt,
      ...(completionIds.length ? { completionIds: [...new Set(completionIds)] } : {}),
      ...(pendingCompletions.length ? { pendingCompletions } : {}),
    };
  }
  return normalized;
}

export function isStrengthWorkoutCompletion(value: unknown): value is StrengthWorkoutCompletion {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<StrengthWorkoutCompletion>;
  return typeof candidate.completion_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate.completion_id)
    && typeof candidate.user_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate.user_id)
    && typeof candidate.workout_id === 'string' && /^(beginner|intermediate|advanced)-[a-z0-9-]+$/.test(candidate.workout_id)
    && typeof candidate.workout_title === 'string' && candidate.workout_title.length >= 1 && candidate.workout_title.length <= 160
    && ['Beginner', 'Intermediate', 'Advanced'].includes(candidate.difficulty ?? '')
    && Number.isInteger(candidate.duration_minutes) && (candidate.duration_minutes ?? 0) >= 1 && (candidate.duration_minutes ?? 0) <= 300
    && typeof candidate.completed_at === 'string' && !Number.isNaN(Date.parse(candidate.completed_at));
}

function latestTimestamp(left: string, right: string) {
  return left.localeCompare(right) >= 0 ? left : right;
}

/**
 * Combines the existing per-device aggregate with account events. Legacy local
 * counts remain intact; stable event ids prevent an event already counted on
 * this device from being counted again when it returns from the cloud.
 */
export function mergeStrengthWorkoutHistory(
  local: DetailedStrengthWorkoutHistory,
  remote: readonly StrengthWorkoutCompletion[],
): DetailedStrengthWorkoutHistory {
  const merged = normalizeDetailedHistory(local);
  for (const event of remote) {
    if (!isStrengthWorkoutCompletion(event)) continue;
    const existing = merged[event.workout_id] ?? { completedCount: 0, lastCompletedAt: '' };
    const ids = new Set(existing.completionIds ?? []);
    if (!ids.has(event.completion_id)) {
      existing.completedCount += 1;
      existing.completionIds = [...ids, event.completion_id];
    }
    existing.lastCompletedAt = latestTimestamp(existing.lastCompletedAt, event.completed_at);
    merged[event.workout_id] = existing;
  }
  return merged;
}

export async function recordStrengthWorkoutEvent(storage: Storage, userId: string, event: StrengthWorkoutCompletion) {
  if (!isStrengthWorkoutCompletion(event) || event.user_id !== userId) throw Error('A valid completion for the signed-in member is required.');
  const key = strengthWorkoutHistoryKey(userId);
  const history = normalizeDetailedHistory(await loadStrengthWorkoutHistory(storage, userId));
  const previous = history[event.workout_id] ?? { completedCount: 0, lastCompletedAt: '' };
  const ids = new Set(previous.completionIds ?? []);
  const pending = previous.pendingCompletions ?? [];
  if (ids.has(event.completion_id)) return history;
  const next: DetailedStrengthWorkoutHistory = {
    ...history,
    [event.workout_id]: {
      completedCount: previous.completedCount + 1,
      lastCompletedAt: latestTimestamp(previous.lastCompletedAt, event.completed_at),
      completionIds: [...ids, event.completion_id],
      pendingCompletions: [...pending.filter(item => item.completion_id !== event.completion_id), event],
    },
  };
  await storage.setItem(key, JSON.stringify(next));
  return next;
}

export function getPendingStrengthWorkoutCompletions(history: DetailedStrengthWorkoutHistory, userId: string) {
  return Object.values(history).flatMap(entry => entry.pendingCompletions ?? []).filter(event => event.user_id === userId);
}

export async function cacheRemoteStrengthWorkoutCompletions(storage: Storage, userId: string, completions: readonly StrengthWorkoutCompletion[]) {
  const key = strengthWorkoutHistoryKey(userId);
  const history = normalizeDetailedHistory(await loadStrengthWorkoutHistory(storage, userId));
  let changed = false;
  for (const event of completions) {
    if (!isStrengthWorkoutCompletion(event) || event.user_id !== userId) continue;
    const existing = history[event.workout_id] ?? { completedCount: 0, lastCompletedAt: '' };
    const ids = new Set(existing.completionIds ?? []);
    if (!ids.has(event.completion_id)) {
      ids.add(event.completion_id);
      existing.completedCount += 1;
      existing.completionIds = [...ids];
      changed = true;
    }
    const latest = latestTimestamp(existing.lastCompletedAt, event.completed_at);
    if (latest !== existing.lastCompletedAt) {
      existing.lastCompletedAt = latest;
      changed = true;
    }
    history[event.workout_id] = existing;
  }
  if (changed) await storage.setItem(key, JSON.stringify(history));
  return history;
}

export async function markStrengthWorkoutEventSynced(storage: Storage, userId: string, completionId: string) {
  const key = strengthWorkoutHistoryKey(userId);
  const history = normalizeDetailedHistory(await loadStrengthWorkoutHistory(storage, userId));
  let changed = false;
  for (const entry of Object.values(history)) {
    const next = (entry.pendingCompletions ?? []).filter(event => event.completion_id !== completionId);
    if (next.length !== (entry.pendingCompletions ?? []).length) {
      changed = true;
      if (next.length) entry.pendingCompletions = next;
      else delete entry.pendingCompletions;
    }
  }
  if (changed) await storage.setItem(key, JSON.stringify(history));
  return history;
}

export async function loadStrengthWorkoutHistory(storage: Storage, userId: string): Promise<DetailedStrengthWorkoutHistory> {
  const key = strengthWorkoutHistoryKey(userId);
  let raw: string | null;
  try {
    raw = await storage.getItem(key);
  } catch (cause) {
    throw new StrengthWorkoutHistoryReadError('Saved workout history could not be read from this device.', cause);
  }
  if (!raw) return {};
  try {
    return normalizeDetailedHistory(JSON.parse(raw));
  } catch (cause) {
    throw new StrengthWorkoutHistoryReadError('Saved workout history could not be decoded. It has been preserved.', cause);
  }
}

export async function recordStrengthWorkoutCompletion(storage: Storage, userId: string, workoutId: string, completedAt = new Date().toISOString()) {
  if (!workoutId) throw Error('A selected workout is required.');
  const key = strengthWorkoutHistoryKey(userId);
  const history = await loadStrengthWorkoutHistory(storage, userId);
  const previous = history[workoutId];
  const next = { ...history, [workoutId]: { completedCount: (previous?.completedCount ?? 0) + 1, lastCompletedAt: completedAt } };
  await storage.setItem(key, JSON.stringify(next));
  return next;
}

export function getRecommendedStrengthWorkout<T extends Pick<StrengthWorkoutPlan, 'id'>>(plans: readonly T[], history: StrengthWorkoutHistory): T | null {
  if (!plans.length) return null;
  return plans.find(plan => !history[plan.id]) ?? [...plans].sort((left, right) =>
    (history[left.id]?.lastCompletedAt ?? '').localeCompare(history[right.id]?.lastCompletedAt ?? ''),
  )[0];
}
