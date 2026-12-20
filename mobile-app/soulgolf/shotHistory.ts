import { useCallback, useEffect, useState } from 'react';
import { AppState, NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { shotTrackingEnabled, type ShotLog } from './shotTracking';

type ShotBridge = {
  readGolfShotHistory(config: { memberScope: string }): Promise<ShotLog>;
  writeGolfShotHistory(config: { memberScope: string; expectedRevision: number; log: ShotLog }): Promise<ShotLog>;
  recoverGolfWatchShots(config: { memberScope: string; roundId: string; offset: number }):
    Promise<{ available: boolean; nextOffset?: number; total?: number }>;
};
const bridge = NativeModules.SoulWalkWatchConnectivityModule as ShotBridge | undefined;
export const shotHistoryAvailable = Platform.OS === 'ios' && shotTrackingEnabled() &&
  typeof bridge?.readGolfShotHistory === 'function' && typeof bridge.writeGolfShotHistory === 'function';
type ShotIdentity = { memberScope: string; isCurrent: () => boolean };

function verify(log: ShotLog, identity: ShotIdentity): ShotLog {
  if (!identity.isCurrent()) throw Error('Your account changed. Reopen SoulGolf.');
  if (log?.schemaVersion !== 1 || log.memberScope !== identity.memberScope ||
      !Number.isSafeInteger(log.revision) || log.revision < 0 ||
      !Array.isArray(log.records) || !Array.isArray(log.pending)) throw Error('Your shot history could not be verified.');
  return log;
}

export async function readShotHistory(identity: ShotIdentity): Promise<ShotLog> {
  if (!shotHistoryAvailable || !bridge) throw Error('Shot tracking is unavailable.');
  if (!identity.isCurrent()) throw Error('Your account changed. Reopen SoulGolf.');
  return verify(await bridge.readGolfShotHistory({ memberScope: identity.memberScope }), identity);
}

export async function updateShotHistory(identity: ShotIdentity, transform: (log: ShotLog) => ShotLog): Promise<ShotLog> {
  if (!bridge || !shotHistoryAvailable) throw Error('Shot tracking is unavailable.');
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readShotHistory(identity);
    const next = transform(current);
    if (next === current) return current;
    if (!identity.isCurrent()) throw Error('Your account changed. Reopen SoulGolf.');
    try {
      return verify(await bridge.writeGolfShotHistory({ memberScope: identity.memberScope,
        expectedRevision: current.revision, log: next }), identity);
    } catch (cause) {
      if ((cause as { code?: string })?.code !== 'GOLF_SHOTS_CONFLICT' || attempt === 2) throw cause;
    }
  }
  throw Error('Your shot history changed. Try again.');
}

const recovering = new Map<string, Promise<void>>();
export function recoverWatchShots(identity: ShotIdentity, roundId: string): Promise<void> {
  if (!shotHistoryAvailable || !bridge?.recoverGolfWatchShots || !/^phone:[0-9]+:[a-z0-9]+$/.test(roundId)) return Promise.resolve();
  const key = `${identity.memberScope}:${roundId}`;
  const existing = recovering.get(key);
  if (existing) return existing;
  const operation = (async () => {
    let offset = 0;
    while (offset <= 240 && identity.isCurrent() && AppState.currentState === 'active') {
      const result = await bridge.recoverGolfWatchShots({ memberScope: identity.memberScope, roundId, offset });
      if (!result.available || result.nextOffset === result.total) return;
      if (!Number.isSafeInteger(result.nextOffset) || result.nextOffset! <= offset || result.nextOffset! > 240) return;
      offset = result.nextOffset!;
    }
  })().finally(() => recovering.delete(key));
  recovering.set(key, operation);
  return operation;
}

export function useShotHistory(memberScope: string | undefined, isCurrent: () => boolean, enabled: boolean) {
  const [saved, setSaved] = useState<ShotLog | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    if (!enabled || !memberScope || !shotHistoryAvailable || !isCurrent()) return;
    try {
      const value = await readShotHistory({ memberScope, isCurrent });
      if (isCurrent()) { setSaved(current => current?.memberScope === memberScope && current.revision > value.revision ? current : value); setError(''); }
    } catch {
      if (isCurrent()) setError('Shot history is temporarily unavailable.');
    }
  }, [enabled, memberScope, isCurrent]);
  useEffect(() => {
    if (!enabled || !shotHistoryAvailable || !memberScope) return;
    const app = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const events = new NativeEventEmitter(NativeModules.SoulWalkWatchConnectivityModule);
    const listener = events.addListener('onSoulGolfShotsChanged', (event: { memberScope?: string }) => {
      if (event.memberScope === memberScope) void refresh();
    });
    // The native store is external to React; read it after this effect installs listeners.
    void Promise.resolve().then(refresh);
    return () => { app.remove(); listener.remove(); };
  }, [enabled, memberScope, refresh]);
  return { log: enabled && saved?.memberScope === memberScope && isCurrent() ? saved : null, error, refresh };
}
