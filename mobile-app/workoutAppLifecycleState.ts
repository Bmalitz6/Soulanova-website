export function shouldPauseWorkoutForAppState(previous: string, next: string) {
  return previous === 'active' && next !== 'active';
}

export function getWorkoutPlaybackButtonLabel(isActuallyPlaying: boolean, explicitlyPaused: boolean) {
  return isActuallyPlaying && !explicitlyPaused ? 'Pause' : 'Resume';
}

export function getWorkoutPausedStateAfterAppState(currentlyPaused: boolean, previous: string, next: string) {
  return currentlyPaused || shouldPauseWorkoutForAppState(previous, next);
}
