export type WatchWorkoutState = 'ready' | 'starting' | 'active' | 'pausing' | 'paused' | 'resuming' | 'finishing' | 'completed' | 'failed';

export type WatchConnectionStatus = {
  supported: boolean;
  activated: boolean;
  activationState?: 'notActivated'|'inactive'|'activated'|'unsupported'|'unknown';
  paired: boolean;
  appInstalled: boolean;
  reachable: boolean;
};

export type WatchWorkoutSnapshot = {
  sessionId: string;
  revision: number;
  state: WatchWorkoutState;
  origin: 'iphone' | 'watch';
  activity?: 'outdoor-walk' | 'outdoor-run' | 'indoor-run';
  startedAt: string | null;
  seconds: number;
  steps: number | null;
  miles: number | null;
  heartRate: number | null;
  activeCalories: number | null;
  status: string;
  updatedAt: string;
};
export type WatchWorkoutCommand = {action:'start'|'pause'|'resume'|'finish';sessionId:string;sequence:number};
export type WatchCommandDecision = 'accept'|'duplicate'|'reject';
export type WatchConnectionPhase = 'connecting'|'connected'|'unavailable';

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const liveStates = new Set<WatchWorkoutState>(['starting', 'active', 'pausing', 'paused', 'resuming', 'finishing']);

export function watchCanStartFromPhone(status: WatchConnectionStatus): boolean {
  return status.supported && status.activated && status.paired && status.appInstalled && status.reachable;
}

/** HealthKit launches the paired Watch app; WatchConnectivity reachability is not required. */
export function watchCanLaunchMirroredWorkout(status: WatchConnectionStatus): boolean {
  return status.supported && status.paired && status.appInstalled;
}

export function watchConnectionPhase(
  status: WatchConnectionStatus,
  options: {retrying?:boolean;updatedAt?:number;now?:number;staleAfterMs?:number} = {},
): WatchConnectionPhase {
  if (!status.supported || !status.paired || !status.appInstalled) return 'unavailable';
  if (options.retrying || !status.activated) return 'connecting';
  const now=options.now??Date.now(), staleAfter=options.staleAfterMs??10_000;
  if (options.updatedAt!==undefined && now-options.updatedAt>staleAfter) return 'connecting';
  return status.reachable?'connected':'unavailable';
}

export function watchStartShouldBeBlocked(phase:WatchConnectionPhase,hasUnresolvedStartIssue:boolean):boolean {
  return phase!=='connected'||hasUnresolvedStartIssue;
}

/** A known paused session may queue Resume while interactive reachability is down. */
export function watchCanResumeConfirmedSession(
  status: WatchConnectionStatus,
  snapshot: WatchWorkoutSnapshot|null,
  sessionId: string,
): boolean {
  return status.supported && status.activated && status.paired && status.appInstalled
    && snapshot?.sessionId === sessionId && snapshot.state === 'paused';
}

/** Atomically suppress another Start tap while a Watch command is awaiting its acknowledgment. */
export function acquireWatchStart(lock:{current:boolean}):boolean {
  if(lock.current)return false;
  lock.current=true;
  return true;
}

export function isLiveWatchWorkout(snapshot: WatchWorkoutSnapshot | null): boolean {
  return snapshot !== null && liveStates.has(snapshot.state);
}

/** Older Watch builds label their local HealthKit origin "apple-watch". */
export function normalizeWatchWorkoutSnapshot(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const item = value as Record<string, unknown>;
  return item.origin === 'apple-watch' ? {...item, origin: 'watch'} : value;
}

export type PhoneWatchSnapshotAction = 'ignore'|'wait'|'start'|'pause'|'finish';
export function reconcilePhoneWatchSnapshot(
  currentSessionId: string,
  pendingSessionId: string|null,
  value: unknown,
  allowWatchOriginAdoption = false,
): {sessionId: string|null; action: PhoneWatchSnapshotAction; snapshot?: WatchWorkoutSnapshot} {
  const normalized = normalizeWatchWorkoutSnapshot(value);
  if (!isValidWatchWorkoutSnapshot(normalized)) return {sessionId: null, action: 'ignore'};
  const snapshot = normalized;
  const matchesCurrent = snapshot.sessionId === currentSessionId;
  const matchesPending = snapshot.sessionId === pendingSessionId
    || (pendingSessionId !== null && snapshot.origin === 'iphone'
      && ['starting','active','paused','pausing','resuming'].includes(snapshot.state));
  const mayAdoptWatchSession = allowWatchOriginAdoption && snapshot.origin === 'watch';
  if (!matchesCurrent && !matchesPending && !mayAdoptWatchSession) return {sessionId: null, action: 'ignore'};
  if (mayAdoptWatchSession && !matchesCurrent && !matchesPending) {
    return {sessionId: snapshot.sessionId, action: actionForSnapshot(snapshot.state), snapshot};
  }
  return {sessionId: snapshot.sessionId, action: actionForSnapshot(snapshot.state), snapshot};
}

function actionForSnapshot(state: WatchWorkoutState): PhoneWatchSnapshotAction {
  if (state === 'starting' || state === 'pausing' || state === 'resuming' || state === 'finishing') return 'wait';
  if (state === 'active') return 'start';
  if (state === 'paused') return 'pause';
  if (state === 'completed') return 'finish';
  return 'ignore';
}

export function isValidWatchWorkoutSnapshot(value: unknown): value is WatchWorkoutSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const nullableNumber = (candidate: unknown) => candidate === null || (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0);
  return typeof item.sessionId === 'string' && uuidPattern.test(item.sessionId)
    && Number.isInteger(item.revision) && Number(item.revision) > 0
    && ['ready', 'starting', 'active', 'pausing', 'paused', 'resuming', 'finishing', 'completed', 'failed'].includes(String(item.state))
    && (item.origin === 'iphone' || item.origin === 'watch')
    && (item.activity === undefined || item.activity === 'outdoor-walk' || item.activity === 'outdoor-run' || item.activity === 'indoor-run')
    && (item.startedAt === null || (typeof item.startedAt === 'string' && Number.isFinite(Date.parse(item.startedAt))))
    && typeof item.seconds === 'number' && Number.isFinite(item.seconds) && item.seconds >= 0
    && nullableNumber(item.steps) && nullableNumber(item.miles)
    && nullableNumber(item.heartRate) && nullableNumber(item.activeCalories)
    && typeof item.status === 'string' && typeof item.updatedAt === 'string' && Number.isFinite(Date.parse(item.updatedAt));
}

/** Keep the latest revision for a workout and never let an old session replace a live one. */
export function shouldAcceptWatchWorkoutSnapshot(
  current: WatchWorkoutSnapshot | null,
  incoming: unknown,
): incoming is WatchWorkoutSnapshot {
  if (!isValidWatchWorkoutSnapshot(incoming)) return false;
  if (!current) return true;
  if (current.sessionId === incoming.sessionId) return incoming.revision > current.revision;
  if (isLiveWatchWorkout(current)) return false;
  return true;
}

export function watchConnectionMessage(status: WatchConnectionStatus): string {
  if (!status.supported) return 'Apple Watch workout sync is unavailable on this device.';
  if (!status.activated) return 'Connecting to Apple Watch…';
  if (!status.paired) return 'Pair an Apple Watch to start workouts from iPhone.';
  if (!status.appInstalled) return 'Install SoulwalkWatch from the iPhone Watch app.';
  if (!status.reachable) return 'WatchConnectivity is active, but the Watch is not currently reachable. Keep SoulwalkWatch open and retry the connection.';
  return 'Apple Watch connected · HealthKit workout recording';
}

/** Idempotency contract mirrored by the native Watch receiver. */
export function decideWatchWorkoutCommand(
  command: WatchWorkoutCommand,
  current: Pick<WatchWorkoutSnapshot,'sessionId'|'state'> | null,
  lastSequence: number,
): WatchCommandDecision {
  if (!uuidPattern.test(command.sessionId) || !Number.isInteger(command.sequence) || command.sequence < 1) return 'reject';
  if (command.sequence <= lastSequence) return 'duplicate';
  if (command.action === 'start') {
    if (current?.sessionId === command.sessionId && (current.state === 'completed' || current.state === 'failed')) return 'reject';
    if (current?.sessionId === command.sessionId && liveStates.has(current.state)) return 'duplicate';
    return !current || current.state === 'ready' || current.state === 'completed' || current.state === 'failed' ? 'accept' : 'reject';
  }
  return current?.sessionId === command.sessionId && isLiveWatchWorkout({...minimalSnapshot, ...current}) ? 'accept' : 'reject';
}

/** A command ACK is valid only after the Watch publishes its expected HealthKit state. */
export function isWatchWorkoutCommandAcknowledged(
  action: WatchWorkoutCommand['action'],
  snapshot: Pick<WatchWorkoutSnapshot,'state'>,
): boolean {
  switch (action) {
    case 'start': return snapshot.state === 'starting' || snapshot.state === 'active';
    case 'pause': return snapshot.state === 'paused';
    case 'resume': return snapshot.state === 'active';
    case 'finish': return snapshot.state === 'finishing' || snapshot.state === 'completed';
  }
}

const minimalSnapshot: WatchWorkoutSnapshot = {
  sessionId:'a1234567-1234-4234-9234-123456789abc', revision:1, state:'ready', origin:'watch', startedAt:null,
  seconds:0, steps:null, miles:null, heartRate:null, activeCalories:null, status:'', updatedAt:'2026-11-09T00:00:00.000Z',
};
