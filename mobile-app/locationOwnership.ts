/** Legacy activities may coexist as before; Golf is exclusive and never pre-empts them. */
export type LocationOwner = 'guided' | 'freestyle' | 'soulsafe' | 'golf';
export function createLocationOwnership(options: { foreground(): boolean; backgroundActive(): Promise<boolean> }) {
  const leases = new Map<symbol, LocationOwner>();
  let revision = 0, clearedRevision: number | null = null;
  function take(owner: LocationOwner) {
    if (owner === 'golf' ? leases.size > 0 || !options.foreground() || clearedRevision !== revision : [...leases.values()].includes('golf')) return null;
    const token = Symbol(owner); leases.set(token, owner); revision++; clearedRevision = null;
    let released = false;
    return () => { if (!released) { released = true; leases.delete(token); revision++; clearedRevision = null; } };
  }
  return {
    acquireLegacy(owner: Exclude<LocationOwner, 'golf'>) { const release = take(owner); if (!release) throw Error('Location is in use by SoulGolf. End GPS there before starting this activity.'); return release; },
    async prepareGolf() {
      clearedRevision = null; const request = revision;
      if (!options.foreground() || leases.size) return false;
      try { const active = await options.backgroundActive(); if (active || revision !== request || leases.size || !options.foreground()) return false; clearedRevision = revision; return true; } catch { return false; }
    },
    acquireGolfForeground() { return take('golf'); },
    isForegroundActive: options.foreground,
    snapshot: () => Object.freeze({ owners: [...leases.values()], golfPrepared: clearedRevision === revision }),
  };
}

/** Read-only gate: malformed/unknown sharing state blocks Golf; no token is returned. */
export function cachedShareBlocksGolf(raw: string | null, now: number): boolean {
  if (raw === null) return false;
  if (!Number.isFinite(now)) return true;
  try { const share: unknown = JSON.parse(raw); if (!share || typeof share !== 'object') return true; const value = share as { id?: unknown; expires_at?: unknown }; if (typeof value.id !== 'string' || !value.id || typeof value.expires_at !== 'string') return true; const expiry = Date.parse(value.expires_at); return !Number.isFinite(expiry) || expiry > now; } catch { return true; }
}
