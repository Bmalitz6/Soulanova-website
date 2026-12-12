// Unmounted adapters: no client creation, provider calls or native watcher.
import { createGolfAuthBoundary } from './integration';
import type { VerifiedGolfMember } from './memberStorage';
export interface CheckpointAuthClient {
  auth: {
    getUser(): Promise<{ data: { user: VerifiedGolfMember | null }; error?: unknown }>;
    onAuthStateChange(callback: (event: string, session: { user: VerifiedGolfMember } | null) => void): { data: { subscription: { unsubscribe(): void } } };
  };
}
export function createCheckpointGolfAuth(client: CheckpointAuthClient, memberId: string, currentMemberId: () => string | null) {
  const boundary = createGolfAuthBoundary(client.auth, memberId, () => currentMemberId() === memberId);
  const listener = client.auth.onAuthStateChange((_event, session) => boundary.authChanged(session?.user ?? null));
  let disposed = false;
  return { boundary, dispose() { if (disposed) return; disposed = true; boundary.invalidate(); listener.data.subscription.unsubscribe(); } };
}
export interface HostLocationOwnership {
  // Must account for Guided/Freestyle/SoulSafe foreground AND background tasks.
  acquireGolfForeground(): (() => void) | null;
  isForegroundActive(): boolean;
}
export function createCheckpointGolfLocationLease(host: HostLocationOwnership) {
  return () => {
    if (!host.isForegroundActive()) return null;
    const release = host.acquireGolfForeground();
    if (!release) return null;
    let released = false;
    return () => { if (!released) { released = true; release(); } };
  };
}
