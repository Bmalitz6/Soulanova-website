import type { StrengthNarrationCue } from './strengthSessionMedia';

export type GuidedWorkoutPhase = 'warmup' | 'strength' | 'cooldown' | 'completion';

export function nextGuidedWorkoutPhase(phase: GuidedWorkoutPhase): GuidedWorkoutPhase {
  switch (phase) {
    case 'warmup': return 'strength';
    case 'strength': return 'cooldown';
    case 'cooldown': return 'completion';
    case 'completion': return 'completion';
  }
}

export function findNarrationCueIndex(timeSeconds: number, cues: readonly StrengthNarrationCue[]) {
  for (let index = cues.length - 1; index >= 0; index -= 1) {
    const cue = cues[index];
    if (timeSeconds >= cue.startSeconds && timeSeconds < cue.startSeconds + cue.durationSeconds) return index;
  }
  return -1;
}

export function findUpcomingNarrationCueIndex(timeSeconds: number, cues: readonly StrengthNarrationCue[]) {
  return cues.findIndex(cue => timeSeconds < cue.startSeconds);
}

function findCurrentNarrationSlotIndex(timeSeconds: number, cues: readonly StrengthNarrationCue[]) {
  for (let index = cues.length - 1; index >= 0; index -= 1) {
    const cue = cues[index];
    const nextCue = cues[index + 1];
    if (timeSeconds >= cue.startSeconds && (!nextCue || timeSeconds < nextCue.startSeconds)) return index;
  }
  return -1;
}

export function shouldStartNarrationCue(cueIndex: number, completedCueIndexes: ReadonlySet<number>) {
  return cueIndex >= 0 && !completedCueIndexes.has(cueIndex);
}

export type SegmentTransitionState = { transitioned: boolean };

export function claimSegmentTransition(state: SegmentTransitionState) {
  if (state.transitioned) return false;
  state.transitioned = true;
  return true;
}

export type UnexpectedNarratedSegmentStopState = {
  wasPlaying: boolean;
  explicitlyPaused: boolean;
  pauseIntent: 'unclassified' | 'manual' | 'app-state' | 'transition';
  appState: string;
  transitioned: boolean;
  reachedEnd: boolean;
  playerStatus: string;
};

/** Recover an unsolicited warm-up or cool-down stop only while the member is actively watching. */
export function shouldAutomaticallyResumeNarratedSegment(state: UnexpectedNarratedSegmentStopState) {
  return state.wasPlaying
    && !state.explicitlyPaused
    && state.pauseIntent === 'unclassified'
    && state.appState === 'active'
    && !state.transitioned
    && !state.reachedEnd
    && state.playerStatus !== 'error';
}

export type StrengthPlaybackEndGuard = { claimed: boolean };

/** Claims one natural end event per video pass, even if the native player emits duplicates. */
export function claimStrengthSetPlaybackEnd(state: StrengthPlaybackEndGuard) {
  if (state.claimed) return false;
  state.claimed = true;
  return true;
}

export function releaseStrengthSetPlaybackEnd(state: StrengthPlaybackEndGuard) {
  state.claimed = false;
}

export function getNextStrengthSetProgress(currentSet: number, prescribedSets: number) {
  const totalSets = Math.max(1, Math.floor(Number(prescribedSets) || 1));
  const setComplete = Math.max(1, Math.floor(Number(currentSet) || 1)) >= totalSets;
  return { currentSet: setComplete ? totalSets : Math.max(1, Math.floor(Number(currentSet) || 1)) + 1, exerciseComplete: setComplete };
}

export function getStrengthRestAction(exerciseComplete: boolean) {
  return exerciseComplete ? 'next-exercise' as const : 'replay-set' as const;
}

export type NarrationPlaybackSnapshot = {
  videoTimeSeconds: number;
  videoPlaying: boolean;
  videoTimelineStalled: boolean;
  paused: boolean;
  externalPlaybackActive?: boolean;
  audioLoaded: boolean;
  audioSeeking: boolean;
  audioPlaying: boolean;
  audioBuffering: boolean;
  audioCurrentTime: number;
  audioDuration: number;
  audioDidJustFinish: boolean;
  activeCueIndex: number;
  completedCueIndexes: ReadonlySet<number>;
  cues: readonly StrengthNarrationCue[];
};

export type NarrationPlaybackDecision =
  | { action: 'none' | 'wait' | 'keep' | 'pause' | 'resume' | 'pause-ahead' }
  | { action: 'start'; cueIndex: number; offsetSeconds: number }
  | { action: 'seek-forward'; cueIndex: number; offsetSeconds: number }
  | { action: 'complete'; cueIndex: number }
  | { action: 'expired'; cueIndex: number };

/** Chooses cue actions solely from the current video timeline and native player states. */
export function getNarrationPlaybackDecision(snapshot: NarrationPlaybackSnapshot): NarrationPlaybackDecision {
  const {
    videoTimeSeconds, videoPlaying, videoTimelineStalled, paused, audioLoaded, audioPlaying,
    audioBuffering, audioSeeking, audioCurrentTime, audioDuration, audioDidJustFinish, activeCueIndex,
    completedCueIndexes, cues,
  } = snapshot;
  if (paused || !videoPlaying || videoTimelineStalled) return audioPlaying ? { action: 'pause' } : { action: 'none' };

  const dueCueIndex = findNarrationCueIndex(videoTimeSeconds, cues);
  const activeCue = cues[activeCueIndex];
  if (activeCue) {
    const audioFinished = audioDidJustFinish || (audioDuration > 0 && audioCurrentTime >= audioDuration - 0.08);
    if (audioFinished) return { action: 'complete', cueIndex: activeCueIndex };
    if (!audioLoaded || audioBuffering || audioSeeking) return { action: 'wait' };

    if (dueCueIndex >= 0 && dueCueIndex !== activeCueIndex) return { action: 'wait' };
    if (dueCueIndex === activeCueIndex) {
      const expectedOffset = Math.max(0, videoTimeSeconds - activeCue.startSeconds);
      const drift = expectedOffset - audioCurrentTime;
      if (drift > 0.85) return { action: 'seek-forward', cueIndex: activeCueIndex, offsetSeconds: expectedOffset };
      if (drift < -0.85) return { action: 'pause-ahead' };
      return audioPlaying ? { action: 'keep' } : { action: 'resume' };
    }
    return { action: 'keep' };
  }

  const scheduledCueIndex = dueCueIndex >= 0 ? dueCueIndex : findCurrentNarrationSlotIndex(videoTimeSeconds, cues);
  if (scheduledCueIndex < 0 || completedCueIndexes.has(scheduledCueIndex)) return { action: 'none' };
  const cue = cues[scheduledCueIndex];
  // Audio/player route latency can make the initial cue window pass. Keep that
  // cue within its 32-second movement slot and play it from the beginning rather
  // than discarding it; every cue remains selected by the video timeline.
  const offsetSeconds = dueCueIndex >= 0 ? Math.max(0, videoTimeSeconds - cue.startSeconds) : 0;
  return { action: 'start', cueIndex: scheduledCueIndex, offsetSeconds };
}

export function getNarrationScheduleIssues(cues: readonly StrengthNarrationCue[]) {
  const issues: string[] = [];
  for (let index = 0; index < cues.length; index += 1) {
    const cue = cues[index];
    const next = cues[index + 1];
    if (cue.durationSeconds <= 0) issues.push(`${cue.id} has no duration`);
    if (next && cue.startSeconds + cue.durationSeconds > next.startSeconds) issues.push(`${cue.id} overlaps ${next.id}`);
  }
  return issues;
}
