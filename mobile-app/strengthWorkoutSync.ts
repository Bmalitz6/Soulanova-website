import {
  cacheRemoteStrengthWorkoutCompletions,
  getPendingStrengthWorkoutCompletions,
  loadStrengthWorkoutHistory,
  markStrengthWorkoutEventSynced,
  mergeStrengthWorkoutHistory,
  type DetailedStrengthWorkoutHistory,
  type StrengthWorkoutCompletion,
} from './strengthWorkoutHistory.ts';

export const STRENGTH_COMPLETIONS_TABLE = 'strength_workout_completions';

export type StrengthSyncClient = {
  supabaseUrl: string;
  auth: {
    getSession: () => Promise<{
      data: { session: { user: { id: string } } | null };
      error: { message?: string } | null;
    }>;
  };
  from: (table: string) => {
    upsert: (row: StrengthWorkoutCompletion, options: { onConflict: string; ignoreDuplicates: boolean }) => Promise<{ error: { message?: string } | null }>;
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        order: (column: string, options: { ascending: boolean }) => PromiseLike<{ data: StrengthWorkoutCompletion[] | null; error: { message?: string } | null }>;
      };
    };
  };
};

export type StrengthSyncResult = 'synced' | 'pending' | 'signed-out' | 'wrong-member' | 'disabled';

function isExpectedTarget(client: StrengthSyncClient, expectedSupabaseUrl: string | null) {
  if (!expectedSupabaseUrl) return false;
  try {
    const actual = new URL(client.supabaseUrl);
    const expected = new URL(expectedSupabaseUrl);
    return actual.protocol === 'https:' && actual.origin === expected.origin;
  } catch {
    return false;
  }
}

async function getMatchingSession(client: StrengthSyncClient, userId: string) {
  try {
    const { data, error } = await client.auth.getSession();
    if (error || !data.session) return { result: 'signed-out' as const, session: null };
    if (data.session.user.id !== userId) return { result: 'wrong-member' as const, session: null };
    return { result: 'synced' as const, session: data.session };
  } catch {
    return { result: 'signed-out' as const, session: null };
  }
}

export async function syncPendingStrengthWorkoutCompletions(
  storage: Parameters<typeof loadStrengthWorkoutHistory>[0],
  userId: string,
  client: StrengthSyncClient | null,
  expectedSupabaseUrl: string | null,
): Promise<StrengthSyncResult> {
  if (!client || !isExpectedTarget(client, expectedSupabaseUrl)) return 'disabled';
  const auth = await getMatchingSession(client, userId);
  if (auth.result !== 'synced') return auth.result;
  const localHistory = await loadStrengthWorkoutHistory(storage, userId);
  const pending = getPendingStrengthWorkoutCompletions(localHistory, userId);
  for (const completion of pending) {
    try {
      const { error } = await client.from(STRENGTH_COMPLETIONS_TABLE).upsert(completion, {
        onConflict: 'completion_id',
        ignoreDuplicates: true,
      });
      if (error) return 'pending';
      await markStrengthWorkoutEventSynced(storage, userId, completion.completion_id);
    } catch {
      return 'pending';
    }
  }
  return 'synced';
}

export async function loadMemberStrengthWorkoutHistory(
  storage: Parameters<typeof loadStrengthWorkoutHistory>[0],
  userId: string,
  client: StrengthSyncClient | null,
  expectedSupabaseUrl: string | null,
): Promise<{ history: DetailedStrengthWorkoutHistory; cloudAvailable: boolean }> {
  const localHistory = await loadStrengthWorkoutHistory(storage, userId);
  if (!client || !isExpectedTarget(client, expectedSupabaseUrl)) return { history: localHistory, cloudAvailable: false };
  const auth = await getMatchingSession(client, userId);
  if (auth.result !== 'synced') return { history: localHistory, cloudAvailable: false };
  try {
    const { data, error } = await client.from(STRENGTH_COMPLETIONS_TABLE)
      .select('completion_id,user_id,workout_id,workout_title,difficulty,duration_minutes,completed_at')
      .eq('user_id', userId)
      .order('completed_at', { ascending: false });
    if (error || !data) return { history: localHistory, cloudAvailable: false };
    const merged = mergeStrengthWorkoutHistory(localHistory, data);
    try {
      await cacheRemoteStrengthWorkoutCompletions(storage, userId, data);
    } catch (cacheError) {
      console.warn('SoulStrength account history could not be cached for offline viewing.', cacheError);
    }
    return { history: merged, cloudAvailable: true };
  } catch {
    return { history: localHistory, cloudAvailable: false };
  }
}

export function makeStrengthWorkoutCompletion(input: Omit<StrengthWorkoutCompletion, 'completion_id'> & { completion_id?: string }): StrengthWorkoutCompletion {
  const completionId = input.completion_id ?? globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.random() * 16 | 0;
    return (character === 'x' ? random : (random & 3 | 8)).toString(16);
  });
  return { ...input, completion_id: completionId };
}
