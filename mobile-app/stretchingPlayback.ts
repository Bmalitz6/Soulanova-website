export const STRETCH_TRANSITION_SECONDS = 5;
export const STRETCH_TRANSITION_MS = STRETCH_TRANSITION_SECONDS * 1000;

export type StretchTimelineStatus = 'idle' | 'playing' | 'transition' | 'paused' | 'complete';
/** Native readiness/recovery must never override a user's explicit pause. */
export function shouldAutoStartStretchMedia(status: StretchTimelineStatus, pauseIntent: boolean): boolean {
  return status === 'playing' && !pauseIntent;
}

export type StretchTimeline = {
  status: StretchTimelineStatus;
  segmentIndex: number;
  remainingMs: number;
  transitionRemainingMs: number;
  pausedFrom?: 'playing' | 'transition';
  segmentDurationsMs: readonly number[];
  transitionMs: number;
};

export function createStretchTimeline(segmentDurationsMs: readonly number[], transitionMs = STRETCH_TRANSITION_MS): StretchTimeline {
  return { status: 'idle', segmentIndex: 0, remainingMs: segmentDurationsMs[0] ?? 0, transitionRemainingMs: transitionMs, segmentDurationsMs, transitionMs };
}

export function startStretchTimeline(state: StretchTimeline): StretchTimeline {
  if (!state.segmentDurationsMs.length) return { ...state, status: 'complete' };
  if (state.status !== 'idle') return state;
  return { ...state, status: 'playing', segmentIndex: 0, remainingMs: state.segmentDurationsMs[0], transitionRemainingMs: state.transitionMs };
}

export function pauseStretchTimeline(state: StretchTimeline): StretchTimeline {
  if (state.status !== 'playing' && state.status !== 'transition') return state;
  return { ...state, status: 'paused', pausedFrom: state.status };
}

export function resumeStretchTimeline(state: StretchTimeline): StretchTimeline {
  if (state.status !== 'paused' || !state.pausedFrom) return state;
  const { pausedFrom, ...rest } = state;
  return { ...rest, status: pausedFrom };
}

export function tickStretchTimeline(state: StretchTimeline, elapsedMs: number): StretchTimeline {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0 || (state.status !== 'playing' && state.status !== 'transition')) return state;
  let next = { ...state };
  let remaining = elapsedMs;
  // Consume timer time across phase boundaries; video end events never control this clock.
  while (remaining > 0 && (next.status === 'playing' || next.status === 'transition')) {
    if (next.status === 'playing') {
      const used = Math.min(remaining, next.remainingMs);
      next.remainingMs -= used;
      remaining -= used;
      if (next.remainingMs > 0) break;
      if (next.segmentIndex >= next.segmentDurationsMs.length - 1) return { ...next, status: 'complete', remainingMs: 0 };
      next = { ...next, status: 'transition', transitionRemainingMs: next.transitionMs };
    } else {
      const used = Math.min(remaining, next.transitionRemainingMs);
      next.transitionRemainingMs -= used;
      remaining -= used;
      if (next.transitionRemainingMs > 0) break;
      const segmentIndex = next.segmentIndex + 1;
      next = { ...next, status: 'playing', segmentIndex, remainingMs: next.segmentDurationsMs[segmentIndex], transitionRemainingMs: next.transitionMs };
    }
  }
  return next;
}

/** Manual Next at the final movement is deliberately a no-op; only timed completion saves history. */
export function nextStretchTimelineSegment(state: StretchTimeline): StretchTimeline {
  if (state.segmentIndex >= state.segmentDurationsMs.length - 1 || state.status === 'complete' || state.status === 'idle') return state;
  const segmentIndex = state.segmentIndex + 1;
  return { ...state, status: 'playing', segmentIndex, remainingMs: state.segmentDurationsMs[segmentIndex], transitionRemainingMs: state.transitionMs, pausedFrom: undefined };
}

export function previousStretchTimelineSegment(state: StretchTimeline): StretchTimeline {
  if (state.status === 'idle' || state.status === 'complete') return state;
  const segmentIndex = Math.max(0, state.segmentIndex - 1);
  return { ...state, status: 'playing', segmentIndex, remainingMs: state.segmentDurationsMs[segmentIndex] ?? 0, transitionRemainingMs: state.transitionMs, pausedFrom: undefined };
}

export function restartStretchTimeline(state: StretchTimeline): StretchTimeline {
  if (!state.segmentDurationsMs.length) return { ...state, status: 'complete', segmentIndex: 0, remainingMs: 0 };
  return { ...state, status: 'playing', segmentIndex: 0, remainingMs: state.segmentDurationsMs[0], transitionRemainingMs: state.transitionMs, pausedFrom: undefined };
}

/** Serializes native player commands and drops stale work after a segment change. */
export function createPlaybackOperationQueue() {
  let tail: Promise<void> = Promise.resolve();
  return (isCurrent: () => boolean, operation: () => void | Promise<void>): Promise<void> => {
    const task = tail.catch(() => undefined).then(async () => {
      if (isCurrent()) await operation();
    });
    tail = task.then(() => undefined, () => undefined);
    return task;
  };
}

export type StretchVideoReadinessPlayer = {
  status: 'idle' | 'loading' | 'readyToPlay' | 'error';
  addListener: (event: 'statusChange', listener: (event: { status: string }) => void) => { remove: () => void };
};

/** Waits for the native player to report ready, while ignoring readiness from stale segments. */
export function waitForStretchVideoReady(
  player: StretchVideoReadinessPlayer,
  isCurrent: () => boolean,
  timeoutMs = 12000,
): Promise<boolean> {
  if (!isCurrent() || player.status === 'error') return Promise.resolve(false);
  if (player.status === 'readyToPlay') return Promise.resolve(true);
  return new Promise(resolve => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    let subscription: { remove: () => void } | undefined;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription?.remove();
      resolve(ready && isCurrent());
    };
    subscription = player.addListener('statusChange', event => {
      if (!isCurrent() || event.status === 'error') finish(false);
      else if (event.status === 'readyToPlay') finish(true);
    });
    timer = setTimeout(() => finish(false), timeoutMs);
    // Check again after subscribing so a readiness change between the first read and
    // listener registration cannot leave the workout waiting for a second event.
    if (player.status === 'readyToPlay') finish(true);
    else if (player.status === 'error') finish(false);
  });
}

export function shouldPauseStretchForNarrationInterruption(input: {
  expectedNarrationPlaying: boolean;
  narrationHasStarted: boolean;
  timelineStatus: StretchTimelineStatus;
  videoPlaying: boolean;
  audioLoaded: boolean;
  audioBuffering: boolean;
  audioDuration: number;
  audioCurrentTime: number;
}): boolean {
  return input.expectedNarrationPlaying
    && input.narrationHasStarted
    && input.timelineStatus === 'playing'
    && input.videoPlaying
    && input.audioLoaded
    && !input.audioBuffering
    && input.audioDuration > 0
    && input.audioCurrentTime < input.audioDuration - 0.5;
}

export type StretchProgramSequence = { movementIds: readonly string[]; roundMovementIds?: readonly (readonly string[])[]; rounds: number };

function movementIdsForRound(program: StretchProgramSequence, roundIndex: number): readonly string[] {
  return program.roundMovementIds?.[roundIndex] ?? program.movementIds;
}

export function stretchProgramMovementIds(program: StretchProgramSequence): string[] {
  const rounds = Math.max(1, Math.floor(program.rounds));
  return Array.from({ length: rounds }, (_, roundIndex) => [...movementIdsForRound(program, roundIndex)]).flat();
}

export function stretchProgramSegmentCount(program: StretchProgramSequence): number {
  return stretchProgramMovementIds(program).length;
}

export function resolveStretchSegment(program: StretchProgramSequence, segmentIndex: number) {
  const totalSegments = stretchProgramSegmentCount(program);
  if (!Number.isInteger(segmentIndex) || segmentIndex < 0 || segmentIndex >= totalSegments || !program.movementIds.length) return null;
  let offset = 0;
  const rounds = Math.max(1, Math.floor(program.rounds));
  for (let roundIndex = 0; roundIndex < rounds; roundIndex++) {
    const movementIds = movementIdsForRound(program, roundIndex);
    if (segmentIndex < offset + movementIds.length) {
      const movementIndex = segmentIndex - offset;
      return {
        movementId: movementIds[movementIndex],
        movementIndex,
        round: roundIndex + 1,
        segmentNumber: segmentIndex + 1,
        totalSegments,
        remainingSegments: totalSegments - segmentIndex - 1,
      };
    }
    offset += movementIds.length;
  }
  return null;
}

export function nextStretchSegmentIndex(program: StretchProgramSequence, segmentIndex: number, direction: -1 | 1 = 1): number | null {
  const next = segmentIndex + direction;
  return resolveStretchSegment(program, next) ? next : null;
}

export function calculateStretchProgramSeconds(
  program: StretchProgramSequence,
  movementDurations: Readonly<Record<string, number>>,
  transitionSeconds = STRETCH_TRANSITION_SECONDS,
): number {
  const count = stretchProgramSegmentCount(program);
  const movementSeconds = stretchProgramMovementIds(program).reduce((sum, id) => sum + (movementDurations[id] ?? 0), 0);
  return movementSeconds + Math.max(0, count - 1) * transitionSeconds;
}
