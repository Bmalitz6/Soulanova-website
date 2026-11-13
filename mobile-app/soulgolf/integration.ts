import type { VerifiedGolfMember } from './memberStorage';
export const SOULGOLF_CACHE_HANDOFF_COMMIT = '4c7f6ead5f232f240d7bae4777ca3dd8ad78a85c';
export const SOULGOLF_SOURCE_COMMIT = 'bcb9af4f84120fac373d22f87cf17fcbd0660ee6';
export const SOULGOLF_BETA_POLICY = Object.freeze({ privateOnly: true, maxUIResultAgeMs: 600_000, serverCourseCache: false, deviceRetentionApproved: false, licensedDeviceCache: false, paidDownloads: false, maps: false });
export function createGolfAuthBoundary(auth: { getUser(): Promise<{ data: { user: VerifiedGolfMember | null }; error?: unknown }> }, memberId: string, isCurrent: () => boolean) {
  let invalid = false;
  const listeners = new Set<() => void>();
  function invalidate() { if (invalid) return; invalid = true; for (const listener of listeners) listener(); listeners.clear(); }
  async function verify() {
    if (invalid || !isCurrent()) { invalidate(); throw Error('Member changed. Reopen SoulGolf.'); }
    let result: Awaited<ReturnType<typeof auth.getUser>>;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try { result = await Promise.race([auth.getUser(), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(Error('Verification timed out.')), 12000); })]); } catch { invalidate(); throw Error('Member verification unavailable.'); } finally { clearTimeout(timeout); }
    const member = result.data?.user;
    if (invalid || !isCurrent() || result.error || !member || member.is_anonymous || member.id !== memberId) { invalidate(); throw Error('Existing member verification required.'); }
    return member;
  }
  return { verify, isCurrent: () => !invalid && isCurrent(), invalidate, onInvalidate(listener: () => void) { if (invalid) listener(); else listeners.add(listener); return () => { listeners.delete(listener); }; }, authChanged(member: VerifiedGolfMember | null) { if (!member || member.is_anonymous || member.id !== memberId) invalidate(); } };
}
export interface GolfSearch { keywords: string; countryCode?: string; regionCode?: string }
export function createGolfDiscoveryAdapter<Row>(options: {
  auth: ReturnType<typeof createGolfAuthBoundary>;
  privateBetaEnabled: () => boolean;
  client: { search(query: GolfSearch): Promise<{ rows: Row[]; expiresAt: number }> };
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  let revision = 0, invalid = false;
  options.auth.onInvalidate(() => { invalid = true; revision++; });
  return {
    async search(input: GolfSearch) {
      if (invalid || !options.privateBetaEnabled()) throw Error('Private SoulGolf Beta is unavailable.');
      const request = ++revision;
      await options.auth.verify();
      if (invalid || request !== revision || !options.privateBetaEnabled()) throw Error('Request no longer current.');
      const keywords = input.keywords.trim();
      if (!keywords || keywords.length > 120) throw Error('Enter a bounded course search.');
      // Explicit allowlist: never forward member IDs, diary data or implicit GPS.
      const query: GolfSearch = { keywords };
      for (const key of ['countryCode', 'regionCode'] as const) if (input[key]) {
        if (!/^[A-Za-z0-9 -]{1,12}$/.test(input[key]!)) throw Error('Invalid course region.');
        query[key] = input[key];
      }
      const requestedAt = now();
      const response = await options.client.search(query);
      await options.auth.verify();
      if (invalid || request !== revision || !options.privateBetaEnabled()) throw Error('Request no longer current.');
      const expiresAt = Math.min(response.expiresAt, requestedAt + SOULGOLF_BETA_POLICY.maxUIResultAgeMs);
      if (!Number.isFinite(expiresAt) || now() < requestedAt || expiresAt <= now() || !Array.isArray(response.rows) || response.rows.length > 100) throw Error('Course search unavailable or expired.');
      // UI freshness only. No server/platform STRACKA cache is permitted.
      // Real device retention and licensed geometry remain disabled pending approval.
      return { rows: response.rows, expiresAt };
    },
    detail() { return { status: 'unavailable' as const, reason: 'Course maps and licensed detail are not enabled for this integration.' }; },
    invalidate() { invalid = true; revision++; },
  };
}
export interface CanonicalGPS { start(): Promise<void>; stop(): void; dispose(): void }
export function createGolfGPSAdapter(options: {
  auth: ReturnType<typeof createGolfAuthBoundary>;
  controller: CanonicalGPS;
  acquire: () => (() => void) | null;
}) {
  let focused = false, foreground = false, disposed = false, desired = false, revision = 0;
  let release: (() => void) | null = null, starting: Promise<void> | null = null;
  function stop() { revision++; options.controller.stop(); release?.(); release = null; }
  const unsubscribe = options.auth.onInvalidate(() => { desired = false; stop(); });
  async function start() {
    if (!options.auth.isCurrent()) { stop(); return; }
    if (!desired || !focused || !foreground || disposed) return;
    if (starting) return starting;
    const request = revision;
    starting = (async () => {
      await options.auth.verify();
      if (request !== revision || disposed || !focused || !foreground) return;
      release ??= options.acquire();
      if (!release) throw Error('Location is in use by another activity.');
      try {
        await options.controller.start();
        if (request !== revision || disposed || !options.auth.isCurrent() || !focused || !foreground) stop();
      } catch (error) { stop(); throw error; }
    })();
    try { await starting; } finally { starting = null; }
  }
  return {
    async visibility(next: { focused: boolean; foreground: boolean }) { focused = next.focused; foreground = next.foreground; if (!focused || !foreground || !options.auth.isCurrent()) stop(); else await start(); },
    async enable() { desired = true; await start(); },
    stop() { desired = false; stop(); },
    dispose() { if (disposed) return; disposed = true; desired = false; stop(); options.controller.dispose(); unsubscribe(); },
  };
}
// The source implementation remains canonical. The host only supplies these seams.
export interface CanonicalSoulGolfExport<Renderer> {
  apiVersion: 1;
  sourceCommit: typeof SOULGOLF_SOURCE_COMMIT;
  CourseExplorer: Renderer;
  MyGolfBag: Renderer;
  createGuardedGPS: (bindings: unknown) => CanonicalGPS;
}
export function bindCanonicalSoulGolf<Renderer>(bundle: CanonicalSoulGolfExport<Renderer>) {
  if (bundle.apiVersion !== 1 || bundle.sourceCommit !== SOULGOLF_SOURCE_COMMIT || !bundle.CourseExplorer || !bundle.MyGolfBag || typeof bundle.createGuardedGPS !== 'function') throw Error('Committed canonical SoulGolf export required.');
  return Object.freeze({ ...bundle, policy: SOULGOLF_BETA_POLICY });
}

export function bindGolfSessionLifecycle(auth: ReturnType<typeof createGolfAuthBoundary>, options: { storage: { invalidate(): void }; discovery: { invalidate(): void }; gps: { dispose(): void }; resetTransient: () => void }) {
  let disposed = false;
  const unsubscribe = auth.onInvalidate(() => { options.storage.invalidate(); options.discovery.invalidate(); options.gps.dispose(); options.resetTransient(); });
  return {
    authChanged(member: VerifiedGolfMember | null) { auth.authChanged(member); },
    dispose() { if (disposed) return; disposed = true; auth.invalidate(); unsubscribe(); },
  };
}
