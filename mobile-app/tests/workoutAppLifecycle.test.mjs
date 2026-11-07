import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getWorkoutPausedStateAfterAppState,
  getWorkoutPlaybackButtonLabel,
  shouldPauseWorkoutForAppState,
} from '../workoutAppLifecycleState.ts';

test('foreground-to-inactive/background pauses an active workout once', () => {
  assert.equal(shouldPauseWorkoutForAppState('active', 'inactive'), true);
  assert.equal(shouldPauseWorkoutForAppState('active', 'background'), true);
  assert.equal(shouldPauseWorkoutForAppState('inactive', 'background'), false);
  assert.equal(shouldPauseWorkoutForAppState('background', 'active'), false);
});

test('manual pause is preserved when leaving and returning to the app', () => {
  const manuallyPaused = getWorkoutPausedStateAfterAppState(true, 'active', 'background');
  const afterReturn = getWorkoutPausedStateAfterAppState(manuallyPaused, 'background', 'active');
  assert.equal(manuallyPaused, true);
  assert.equal(afterReturn, true);
});

test('returning from an interruption never auto-resumes playback', () => {
  const pausedOnExit = getWorkoutPausedStateAfterAppState(false, 'active', 'inactive');
  const afterBackground = getWorkoutPausedStateAfterAppState(pausedOnExit, 'inactive', 'background');
  const foregrounded = getWorkoutPausedStateAfterAppState(afterBackground, 'background', 'active');
  assert.equal(pausedOnExit, true);
  assert.equal(foregrounded, true);
  assert.equal(shouldPauseWorkoutForAppState('background', 'active'), false);
});

test('playback control label follows native player state rather than stale intent', () => {
  assert.equal(getWorkoutPlaybackButtonLabel(true, false), 'Pause');
  assert.equal(getWorkoutPlaybackButtonLabel(false, false), 'Resume');
  assert.equal(getWorkoutPlaybackButtonLabel(true, true), 'Resume');
});
