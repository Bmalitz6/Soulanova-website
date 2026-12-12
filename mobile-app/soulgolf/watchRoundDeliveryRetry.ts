/**
 * Volatile coordinator for the direct, licensed iPhone-to-Watch path.
 * It stores only round selectors and the already-signed metadata authorization
 * returned by prepare(). Licensed course rows are always reread by native code
 * for a reachable-only WatchConnectivity send.
 */
export type WatchRoundDeliveryIntent = Readonly<{
  memberId: string;
  roundId: string;
  publicId: string;
  roundRevision: number;
  courseId: string;
  teeId: string;
  backTeeId?: string;
  holeNumber: number;
}>;

export type PreparedWatchRound = Readonly<{ expiresAt: number; value: unknown }>;
type Outcome = Readonly<{ accepted: boolean; reason?: string }>;
type Options = {
  prepare: (intent: WatchRoundDeliveryIntent) => Promise<PreparedWatchRound | { accepted: false; reason?: string }>;
  deliver: (intent: WatchRoundDeliveryIntent, prepared: PreparedWatchRound) => Promise<Outcome>;
  isReachable: () => Promise<boolean>;
  onStatus: (status: string) => void;
  retryDelaysMs?: number[];
  maxDeliveryAttempts?: number;
  maxAuthorizationCycles?: number;
  now?: () => number;
  schedule?: (callback: () => void, delay: number) => unknown;
  cancel?: (handle: unknown) => void;
};

const safe = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 150 && !/[\u0000-\u001f]/.test(s);
function preparationStatus(reason?: string) {
  switch (reason) {
    case 'authenticated-session-required': case 'account-changed':
      return 'Sign in to the account that owns this round to connect your Watch.';
    case 'source-authorization-expired':
      return 'Course access has expired. Your round remains available on iPhone.';
    case 'source-evidence-invalid': case 'verified-cache-selection-unavailable': case 'native-cache-selection-or-digest-mismatch':
      return 'Course details could not be verified. Your round remains available on iPhone.';
    case 'account-round-revision-unavailable':
      return 'Sync this round to your account before connecting your Watch.';
    case 'paired-watch-changed':
      return 'Your paired Watch changed. Reconnect it to SoulGolf to protect course access.';
    case 'authorization-service-unavailable': case 'direct-cache-v3-disabled':
      return 'Watch course access is temporarily unavailable. Your round remains available on iPhone.';
    default:
      return 'Course access could not be confirmed. Your round remains available on iPhone.';
  }
}
export function isValidWatchRoundDeliveryIntent(v: unknown): v is WatchRoundDeliveryIntent {
  if (!v || typeof v !== 'object') return false;
  const x = v as Record<string, unknown>;
  return safe(x.memberId) && safe(x.roundId) && safe(x.publicId) && safe(x.courseId) && safe(x.teeId) && (x.backTeeId === undefined || safe(x.backTeeId) && x.backTeeId !== x.teeId) &&
    Number.isSafeInteger(x.holeNumber) && Number(x.holeNumber) >= 1 && Number(x.holeNumber) <= 18 &&
    Number.isSafeInteger(x.roundRevision) && Number(x.roundRevision) >= 0;
}

export function createWatchRoundDeliveryRetry(options: Options) {
  let prepareFn = options.prepare;
  let deliverFn = options.deliver;
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = options.cancel ?? (h => clearTimeout(h as ReturnType<typeof setTimeout>));
  const delays = options.retryDelaysMs ?? [2_000, 8_000];
  const maxAttempts = options.maxDeliveryAttempts ?? 3;
  const maxCycles = options.maxAuthorizationCycles ?? 2;
  let intent: WatchRoundDeliveryIntent | null = null;
  let prepared: PreparedWatchRound | null = null;
  let generation = 0;
  let attempts = 0;
  let cycles = 0;
  let busy = false;
  let activeWork = 0;
  let foregroundRetryRequested = false;
  let reachable = false;
  let usedReconnectRetry = false;
  // Do not overwrite a newer delegate callback with a status request that was
  // already in flight when reachability changed.
  let reachabilityRevision = 0;
  let timer: unknown = null;
  let expiryTimer: unknown = null;

  const stopTimers = () => {
    if (timer != null) cancel(timer);
    if (expiryTimer != null) cancel(expiryTimer);
    timer = null; expiryTimer = null;
  };
  const status = (value: string) => options.onStatus(value);
  const current = (g: number) => generation === g && intent !== null;
  const reset = () => { stopTimers(); intent = null; prepared = null; attempts = 0; cycles = 0; foregroundRetryRequested = false; usedReconnectRetry = false; };
  const finish = (mayPump: boolean) => {
    activeWork = Math.max(0, activeWork - 1);
    busy = activeWork > 0;
    if (!busy && intent) {
      const activeGeneration = generation;
      if (foregroundRetryRequested) {
        foregroundRetryRequested = false;
        if (!prepared && cycles < maxCycles) void prepare(activeGeneration);
        else if (mayPump && prepared && attempts === 0) void pump(activeGeneration);
      }
      else if (!prepared && cycles === 0) void prepare(activeGeneration);
      else if (mayPump && prepared && attempts === 0) void pump(activeGeneration);
    }
  };

  const prepare = async (g: number) => {
    if (!intent || !current(g) || busy) return;
    if (cycles >= maxCycles) { status('Course authorization could not be refreshed. Your round remains available on iPhone.'); return; }
    busy = true; activeWork += 1; cycles += 1;
    const selected = intent;
    status(cycles === 1 ? 'Securing course access for your paired Watch…' : 'Refreshing course access for your paired Watch…');
    try {
      const value = await prepareFn(selected);
      if (!current(g) || intent !== selected) return;
      if (!('value' in value) || !Number.isFinite(value.expiresAt) || value.expiresAt <= now()) {
        prepared = null;
        status(preparationStatus('reason' in value ? value.reason : undefined));
        return;
      }
      prepared = value;
      attempts = 0;
      expiryTimer = schedule(() => {
        if (!current(g) || !prepared || prepared.expiresAt > now()) return;
        if (busy) { expiryTimer = schedule(() => { expiryTimer = null; if (current(g)) { prepared = null; attempts = 0; if (cycles < maxCycles) void prepare(g); else status('Watch did not connect before course access expired. Your round remains available on iPhone.'); } }, 100); return; }
        prepared = null; attempts = 0;
        if (cycles < maxCycles) void prepare(g);
        else status('Watch did not connect before course access expired. Your round remains available on iPhone.');
      }, Math.max(1, value.expiresAt - now()));
      status(reachable ? 'Course is authorized. Connecting to your Watch…' : 'Course access is ready. Waiting for your Watch to reconnect…');
      void pump(g);
    } catch {
      if (current(g)) status('Course access is temporarily unavailable. Your round remains available on iPhone.');
    } finally { finish(true); }
  };

  const pump = async (g: number) => {
    if (!intent || !prepared || !current(g) || busy) return;
    if (prepared.expiresAt <= now()) {
      prepared = null; attempts = 0;
      if (cycles < maxCycles) void prepare(g);
      else status('Watch did not connect before course access expired. Your round remains available on iPhone.');
      return;
    }
    busy = true; activeWork += 1;
    const checkedRevision = reachabilityRevision;
    let canSend = reachable;
    if (!canSend) { try { canSend = await options.isReachable(); } catch { canSend = false; } }
    if (!current(g) || !intent || !prepared) { finish(false); return; }
    if (checkedRevision === reachabilityRevision) reachable = canSend;
    else canSend = reachable;
    if (!canSend) { status('Course access is ready. Waiting for your Watch to reconnect…'); finish(false); return; }
    if (attempts >= maxAttempts) { status('Watch could not receive the course after a few attempts. Your round remains available on iPhone.'); finish(false); return; }
    attempts += 1;
    const samePrepared = prepared;
    status('Sending course to your Watch…');
    try {
      const result = await deliverFn(intent, samePrepared);
      if (!current(g) || prepared !== samePrepared) return;
      if (result.accepted) {
        stopTimers(); prepared = null; intent = null;
        status('Course is ready on your Watch.');
        return;
      }
      if (result.reason === 'source-authorization-expired' || samePrepared.expiresAt <= now()) {
        stopTimers(); prepared = null; attempts = 0;
        if (cycles < maxCycles) { void prepare(g); return; }
        status('Watch did not connect before course access expired. Your round remains available on iPhone.');
        return;
      }
      if (['direct-v3-cache-or-identity-invalid','round-selection-mismatch','account-changed','source-evidence-invalid','paired-watch-changed','round-ended','entitlement-denied'].includes(result.reason ?? '')) {
        stopTimers(); prepared = null; intent = null;
        status(result.reason === 'paired-watch-changed'
          ? 'Your paired Watch changed. Reconnect it to SoulGolf to protect course access.'
          : result.reason === 'account-changed'
            ? 'This round belongs to another account. Sign in to the account that started it.'
            : 'Course access changed. Your round remains available on iPhone.');
        return;
      }
      if (attempts >= maxAttempts) {
        status('Watch could not receive the course after a few attempts. Your round remains available on iPhone.');
        return;
      }
      const delay = delays[Math.min(attempts - 1, delays.length - 1)] ?? 8_000;
      if (delay < samePrepared.expiresAt - now()) {
        status('Retrying the Watch connection…');
        timer = schedule(() => { timer = null; void pump(g); }, Math.max(0, delay));
      }
    } catch {
      if (current(g) && attempts < maxAttempts && samePrepared.expiresAt > now()) {
        const delay = delays[Math.min(attempts - 1, delays.length - 1)] ?? 8_000;
        if (delay < samePrepared.expiresAt - now()) timer = schedule(() => { timer = null; void pump(g); }, Math.max(0, delay));
      } else if (current(g)) status('Watch could not receive the course after a few attempts. Your round remains available on iPhone.');
    } finally { finish(false); }
  };

  return {
    setHandlers(value: Pick<Options, 'prepare' | 'deliver'>) { prepareFn = value.prepare; deliverFn = value.deliver; },
    setIntent(value: WatchRoundDeliveryIntent | null) {
      if (value && !isValidWatchRoundDeliveryIntent(value)) throw Error('Invalid Watch round delivery intent');
      const changed = JSON.stringify(value) !== JSON.stringify(intent);
      if (!changed) return false;
      generation += 1; reset(); intent = value;
      if (!value) return true;
      void prepare(generation);
      return true;
    },
    /** Explicit member Resume is distinct from publishing an intent. It resumes
     * an identical idle job, but coalesces with any in-flight native/network
     * operation so a repeated tap cannot duplicate authorization or delivery. */
    resume(value: WatchRoundDeliveryIntent | null = intent) {
      if (!value) return false;
      if (!isValidWatchRoundDeliveryIntent(value)) throw Error('Invalid Watch round delivery intent');
      const changed = JSON.stringify(value) !== JSON.stringify(intent);
      if (changed) {
        this.setIntent(value);
        return true;
      }
      if (busy) {
        foregroundRetryRequested = true;
        return false;
      }
      stopTimers();
      if (prepared && prepared.expiresAt > now()) {
        attempts = 0;
        void pump(generation);
        return true;
      }
      prepared = null;
      attempts = 0;
      // A user initiated Resume starts a new bounded authorization cycle after
      // a prior terminal failure/expiry. The configured per-cycle cap remains.
      cycles = 0;
      void prepare(generation);
      return true;
    },
    reachabilityChanged(value: boolean) {
      reachabilityRevision += 1;
      const reconnected = value && !reachable;
      reachable = value;
      if (reconnected && intent && prepared && attempts >= maxAttempts && !usedReconnectRetry) {
        usedReconnectRetry = true;
        attempts = 0;
      }
      if (reconnected && intent && prepared && timer != null) {
        cancel(timer);
        timer = null;
      }
      if (value && intent && prepared && timer == null) void pump(generation);
      else if (value && intent && !prepared && !busy && cycles < maxCycles) void prepare(generation);
    },
    foregrounded() {
      if (!intent) return;
      if (busy) { foregroundRetryRequested = true; return; }
      if (!prepared || prepared.expiresAt <= now()) {
        stopTimers();
        prepared = null;
        attempts = 0;
        if (cycles >= maxCycles) cycles = 0;
        void prepare(generation);
      } else {
        if (timer != null) cancel(timer);
        timer = null;
        attempts = 0;
        void pump(generation);
      }
    },
    cancel() { generation += 1; reset(); status('No active phone round.'); },
    inspect() { return { hasIntent: !!intent, attempts, hasTimer: timer != null || expiryTimer != null, hasCoursePayload: false, hasPreparedAuthorization: !!prepared, authorizationCycles: cycles, expiresAt: prepared?.expiresAt ?? null }; },
  };
}
