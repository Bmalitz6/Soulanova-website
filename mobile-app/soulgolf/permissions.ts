import type { createGolfAuthBoundary } from './integration';
export type GolfPermission = { status: 'granted' | 'denied' | 'undetermined'; canAskAgain: boolean };
export type GolfPermissionState = 'not-requested' | 'requesting' | 'granted' | 'denied' | 'settings-required' | 'unavailable';
export function createGolfPermissionAdapter(options: {
  auth: ReturnType<typeof createGolfAuthBoundary>;
  api: { current(): Promise<GolfPermission>; request(): Promise<GolfPermission> };
}) {
  let state: GolfPermissionState = 'not-requested', revision = 0, disposed = false;
  let pending: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();
  function update(next: GolfPermissionState) { if (next !== state) { state = next; for (const listener of listeners) listener(); } }
  const unsubscribe = options.auth.onInvalidate(() => { revision++; update('not-requested'); });
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    request() {
      if (disposed || !options.auth.isCurrent()) return Promise.resolve(false);
      if (pending) return pending;
      const request = revision;
      const current = () => !disposed && request === revision && options.auth.isCurrent();
      pending = (async () => {
        try {
          await options.auth.verify();
          if (!current()) return false;
          update('requesting');
          let permission = await options.api.current();
          if (!current()) return false;
          if (permission.status !== 'granted' && permission.canAskAgain) permission = await options.api.request();
          if (!current()) return false;
          await options.auth.verify();
          if (!current()) return false;
          update(permission.status === 'granted' ? 'granted' : permission.canAskAgain ? 'denied' : 'settings-required');
          return permission.status === 'granted';
        } catch { if (current()) update('unavailable'); return false; }
        finally { pending = null; }
      })();
      return pending;
    },
    dispose() { if (disposed) return; disposed = true; revision++; unsubscribe(); update('not-requested'); listeners.clear(); },
  };
}
