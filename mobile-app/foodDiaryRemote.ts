import { supabase, supabaseProjectUrl } from './supabase';
import { makeRemoteDiaryPayload, normalizeRemoteDiaryEntry, type LocalDiarySyncEntry, type RemoteNutritionEntry } from './foodDiarySyncCore';

export class FoodDiarySyncError extends Error {
  constructor(readonly category: 'not_configured' | 'unauthenticated' | 'schema_unavailable' | 'network_error' | 'provider_error') {
    super(category === 'not_configured' ? 'Account diary sync is not configured.'
      : category === 'unauthenticated' ? 'Your account session changed. Sign in again to sync your diary.'
      : category === 'schema_unavailable' ? 'Your meal is saved on this device and will sync when account services are available.'
      : category === 'network_error' ? 'Account diary sync is waiting for a connection. Your local entries were preserved.'
      : 'Account diary sync could not complete. Your local entries were preserved.');
    this.name = 'FoodDiarySyncError';
  }
}

async function assertMemberSession(expectedMemberId: string) {
  // The signed Development candidate uses the same Release-mode code path as
  // the customer app. Keep this project boundary until the Production diary
  // RPCs are separately verified; do not use __DEV__ as a runtime switch.
  if (supabaseProjectUrl !== 'https://rhkaerduobytsmezllpe.supabase.co') throw new FoodDiarySyncError('schema_unavailable');
  if (!supabase) throw new FoodDiarySyncError('not_configured');
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous || data.user.id !== expectedMemberId) throw new FoodDiarySyncError('unauthenticated');
}

function classifyDbError(error: { code?: string; message?: string }): never {
  if (error.code === 'PGRST202' || error.code === 'PGRST204' || /could not find the function|does not exist/i.test(error.message || '')) throw new FoodDiarySyncError('schema_unavailable');
  if (error.code === '42501' || error.code === '28000') throw new FoodDiarySyncError('unauthenticated');
  if (/fetch|network|timeout/i.test(error.message || '')) throw new FoodDiarySyncError('network_error');
  throw new FoodDiarySyncError('provider_error');
}

export async function fetchMemberDiaryDay(memberId: string, day: string): Promise<LocalDiarySyncEntry[]> {
  await assertMemberSession(memberId);
  const { data, error } = await supabase!.rpc('soulfuel_diary_list', { p_day: day });
  if (error) classifyDbError(error);
  if (!Array.isArray(data)) throw new FoodDiarySyncError('provider_error');
  return data.map((row: RemoteNutritionEntry) => normalizeRemoteDiaryEntry(row));
}

export async function saveMemberDiaryEntry(memberId: string, entry: LocalDiarySyncEntry): Promise<void> {
  await assertMemberSession(memberId);
  const { data, error } = await supabase!.rpc('soulfuel_diary_upsert', makeRemoteDiaryPayload(entry));
  if (error) classifyDbError(error);
  if (data !== entry.id) throw new FoodDiarySyncError('provider_error');
}

export async function deleteMemberDiaryEntry(memberId: string, entryId: string): Promise<void> {
  await assertMemberSession(memberId);
  const { error } = await supabase!.rpc('soulfuel_diary_delete', { p_entry_id: entryId });
  if (error) classifyDbError(error);
}
