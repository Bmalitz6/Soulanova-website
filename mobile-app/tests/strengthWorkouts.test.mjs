import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOULSTRENGTH_CATALOG } from '../strengthLibraryCatalog.ts';
import {
  STRENGTH_MOVEMENT_INSTRUCTIONS,
  STRENGTH_WORKOUT_LIBRARY,
  STRENGTH_WORKOUT_PLANS,
  REST_DURATION_PRESETS,
  adjustRestDuration,
  adjustCurrentRestRemaining,
  getPlanRestDurations,
  getWorkoutEquipment,
  getStrengthRestPreview,
  isValidCustomRestDuration,
  getStrengthWorkoutPlan,
  getStrengthWorkouts,
  getWorkoutProgress,
  getWorkoutSetCount,
} from '../strengthWorkouts.ts';
import { getGuidedVideoPlaybackAction, sampleVideoClock } from '../guidedVideoPlayback.ts';

test('beginner, intermediate, and advanced plans use only approved exercise videos', () => {
  const approvedIds = new Set(SOULSTRENGTH_CATALOG.map(item => item.id));
  assert.deepEqual(Object.keys(STRENGTH_WORKOUT_PLANS), ['Beginner', 'Intermediate', 'Advanced']);
  for (const plan of Object.values(STRENGTH_WORKOUT_PLANS)) {
    assert.ok(plan.exercises.length >= 5);
    for (const item of plan.exercises) {
      assert.ok(approvedIds.has(item.exerciseId), `${plan.level}: ${item.exerciseId} must be approved`);
      assert.ok(item.sets >= 1);
      assert.ok(item.reps.length > 0);
      assert.ok(item.restSeconds >= 45 && item.restSeconds <= 90);
      assert.ok(item.instruction.length > 10);
    }
  }
});

test('the selectable library contains twelve uniquely identified plans per level', () => {
  const ids = [];
  for (const level of ['Beginner', 'Intermediate', 'Advanced']) {
    const plans = getStrengthWorkouts(level);
    assert.equal(plans.length, 12, `${level} count`);
    for (const plan of plans) {
      assert.equal(plan.level, level);
      assert.ok(plan.id.startsWith(`${level.toLowerCase()}-`));
      assert.ok(plan.title && plan.description && plan.guidance);
      assert.ok(plan.estimatedMinutes >= 12 && plan.estimatedMinutes <= 60);
      ids.push(plan.id);
    }
    const sequences = plans.map(plan => plan.exercises.map(item => `${item.exerciseId}:${item.sets}:${item.reps}:${item.restSeconds}`).join('|'));
    assert.equal(new Set(sequences).size, 12, `${level} routines must be distinct, not relabeled copies`);
  }
  assert.equal(ids.length, 36);
  assert.equal(new Set(ids).size, 36);
});

test('all 36 routines map to real approved catalog entries and preserve bilateral sides', () => {
  const approved = new Map(SOULSTRENGTH_CATALOG.map(exercise => [exercise.id, exercise]));
  for (const [level, plans] of Object.entries(STRENGTH_WORKOUT_LIBRARY)) {
    for (const plan of plans) {
      assert.equal(plan.level, level);
      assert.ok(plan.exercises.length >= 4);
      assert.ok(plan.exercises.every(item => approved.has(item.exerciseId)));
      assert.ok(plan.exercises.every(item => item.sets >= 1 && item.restSeconds >= 45 && item.restSeconds <= 90));
      const ids = plan.exercises.map(item => item.exerciseId);
      if (ids.includes('STR-091')) assert.ok(ids.includes('STR-104'), `${plan.id} must include both split-squat sides`);
      if (ids.includes('STR-104')) assert.ok(ids.includes('STR-091'), `${plan.id} must include both split-squat sides`);
    }
  }
});

test('member-facing exercise names and instructions are clean while internal provenance remains intact', () => {
  const internalNote = /user-confirmed|original gallery mapping|review\s*#|img_\d+|pinned master|historical|approved alternate/i;
  assert.equal(SOULSTRENGTH_CATALOG.length, 17);
  for (const exercise of SOULSTRENGTH_CATALOG) {
    assert.doesNotMatch(exercise.name, internalNote, exercise.id);
    assert.ok(exercise.sourceFile && exercise.reviewNumber && exercise.sha256 && exercise.approvalEvidence, `${exercise.id} keeps provenance`);
    assert.doesNotMatch(STRENGTH_MOVEMENT_INSTRUCTIONS[exercise.id], internalNote, exercise.id);
  }
  assert.match(STRENGTH_MOVEMENT_INSTRUCTIONS['STR-092'], /dumbbell/i);
  assert.doesNotMatch(STRENGTH_MOVEMENT_INSTRUCTIONS['STR-112'], /IMG_/i);

  const libraryScreen = fs.readFileSync(path.join(process.cwd(), 'SoulStrengthScreen.tsx'), 'utf8');
  assert.doesNotMatch(libraryScreen, /exercise\.variationLabel|exercise\.reviewNumber|exercise\.sourceFile|exercise\.approvalEvidence/);
  assert.doesNotMatch(libraryScreen, /Review #\$\{|APPROVED VIDEOS/);
});

test('original Beginner Strength Foundations remains the exact playback regression baseline', () => {
  const plan = STRENGTH_WORKOUT_PLANS.Beginner;
  assert.equal(plan.id, 'beginner-foundations');
  assert.equal(plan.title, 'Strength Foundations');
  assert.deepEqual(plan.exercises.map(item => [item.exerciseId, item.sets, item.reps, item.restSeconds]), [
    ['STR-058', 2, '8–10', 75],
    ['STR-112', 2, '8–10', 75],
    ['STR-036', 2, '8–10', 60],
    ['STR-057', 2, '10–12', 60],
    ['STR-092', 2, '8 each side', 45],
  ]);
});

test('selected workout lookup routes the requested plan and difficulty', () => {
  const selected = getStrengthWorkouts('Advanced')[8];
  assert.equal(getStrengthWorkoutPlan('Advanced', selected.id), selected);
  assert.equal(getStrengthWorkoutPlan('Beginner', 'not-a-plan').id, 'beginner-foundations');
});

test('left and right Bulgarian split-squat videos stay as separate guided steps', () => {
  const plan = STRENGTH_WORKOUT_PLANS.Intermediate;
  assert.deepEqual(plan.exercises.filter(item => ['STR-091', 'STR-104'].includes(item.exerciseId)).map(item => item.exerciseId), ['STR-091', 'STR-104']);
});

test('progress is bounded and uses completed sets', () => {
  const total = getWorkoutSetCount(STRENGTH_WORKOUT_PLANS.Beginner);
  assert.equal(total, 10);
  assert.equal(getWorkoutProgress(0, total), 0);
  assert.equal(getWorkoutProgress(5, total), 0.5);
  assert.equal(getWorkoutProgress(99, total), 1);
  assert.equal(getWorkoutProgress(-1, total), 0);
  assert.equal(getWorkoutProgress(1, 0), 0);
});

test('rest adjustments move in bounded increments suitable for a timer', () => {
  assert.equal(adjustRestDuration(75, -15), 60);
  assert.equal(adjustRestDuration(75, 15), 90);
  assert.equal(adjustRestDuration(15, -15), 15);
  assert.equal(adjustRestDuration(180, 15), 180);
});

test('rest override choices support plan defaults, presets, and only 5-second custom increments from 10 to 180', () => {
  assert.deepEqual(REST_DURATION_PRESETS, [15, 30, 45, 60, 90]);
  for (const valid of [10, 15, 35, 175, 180]) assert.equal(isValidCustomRestDuration(valid), true);
  for (const invalid of [9, 11, 181, 0, 30.5, '']) assert.equal(isValidCustomRestDuration(invalid), false);
  assert.deepEqual(getPlanRestDurations([{ restSeconds: 60 }, { restSeconds: 90 }, { restSeconds: 60 }]), [60, 90]);
});

test('in-workout rest adjustments change only the current countdown and allow it to end', () => {
  assert.equal(adjustCurrentRestRemaining(45, 15), 60);
  assert.equal(adjustCurrentRestRemaining(45, -15), 30);
  assert.equal(adjustCurrentRestRemaining(10, -15), 0);
  assert.equal(adjustCurrentRestRemaining(180, 15), 180);
});

test('workout equipment is deduplicated and only inferred from explicit approved instructions', () => {
  const plan = STRENGTH_WORKOUT_PLANS.Beginner;
  const equipment = getWorkoutEquipment(plan.exercises, SOULSTRENGTH_CATALOG);
  assert.deepEqual(equipment.required, ['Dumbbells']);
  assert.deepEqual(equipment.optional, ['Stable support']);
  assert.equal(equipment.noEquipmentRequired, false);
  assert.ok(equipment.unspecifiedExerciseCount > 0);
  const bodyweight = getWorkoutEquipment([{ exerciseId: 'STR-092', instruction: 'No equipment is required.' }], SOULSTRENGTH_CATALOG);
  assert.deepEqual(bodyweight, { required: [], optional: [], unspecifiedExerciseCount: 0, noEquipmentRequired: true });
});

test('rest preview identifies the next set, next exercise and final cool-down without changing progression', () => {
  const plan = STRENGTH_WORKOUT_PLANS.Beginner;
  assert.deepEqual(getStrengthRestPreview(plan, 0, 2, false, SOULSTRENGTH_CATALOG), {
    kind: 'set', exerciseId: 'STR-058', exerciseName: 'Goblet Squat', setNumber: 2, totalSets: 2, sets: null, reps: null,
  });
  const next = getStrengthRestPreview(plan, 0, 2, true, SOULSTRENGTH_CATALOG);
  assert.equal(next.kind, 'exercise');
  assert.equal(next.exerciseId, 'STR-112');
  assert.equal(next.sets, 2);
  assert.equal(next.reps, '8–10');
  assert.equal(getStrengthRestPreview(plan, plan.exercises.length - 1, 2, true, SOULSTRENGTH_CATALOG).kind, 'cooldown');
});

test('guided video waits for readiness, pauses for rest, and resumes after rest', () => {
  assert.equal(getGuidedVideoPlaybackAction('loading', false), 'pause');
  assert.equal(getGuidedVideoPlaybackAction('error', false), 'pause');
  assert.equal(getGuidedVideoPlaybackAction('readyToPlay', false), 'play');
  assert.equal(getGuidedVideoPlaybackAction('readyToPlay', true), 'pause');
  assert.equal(getGuidedVideoPlaybackAction('readyToPlay', false), 'play');
});

test('the native exercise clock detects a playback stall and clears it on pause or renewed movement', () => {
  let sample = { position: 8, lastMovementAt: 0, stalled: false };
  sample = sampleVideoClock(sample, 8, 7000, true);
  assert.equal(sample.stalled, false);
  sample = sampleVideoClock(sample, 8, 8000, true);
  assert.equal(sample.stalled, true);
  sample = sampleVideoClock(sample, 8.5, 9000, true);
  assert.equal(sample.stalled, false);
  sample = sampleVideoClock(sample, 8.5, 30000, false);
  assert.equal(sample.stalled, false, 'rest and intentional pauses do not trigger a retry');
  sample = sampleVideoClock(sample, 0, 31000, true);
  assert.equal(sample.stalled, false, 'a replay resets the clock');
});

test('rest countdown and exercise preview render inside the responsive video frame', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'GuidedStrengthWorkout.tsx'), 'utf8');
  assert.match(source, /<View style=\{\[styles\.videoFrame,[\s\S]*?<GuidedVideo[\s\S]*?styles\.restOverlay/);
  assert.match(source, /resting \? formatClock\(restRemaining\) : 'Starting…'/);
  assert.match(source, /styles\.restThumbnail/);
  assert.match(source, /styles\.restControlBar/);
  assert.doesNotMatch(source, /styles\.restCard/);
});

test('set and exercise transitions keep the in-frame preview until playback reports active', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'GuidedStrengthWorkout.tsx'), 'utf8');
  assert.match(source, /setTransitioningToNextExercise\(true\);\s*setGuidedRestartRequest/);
  assert.match(source, /if \(isPlaying\) setTransitioningToNextExercise\(false\)/);
  assert.match(source, /if \(status === 'error'\) setTransitioningToNextExercise\(false\)/);
  assert.match(source, /transitioningToNextExercise \? 'UP NEXT'/);
});
