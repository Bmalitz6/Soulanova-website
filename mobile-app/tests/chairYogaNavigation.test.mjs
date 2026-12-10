import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import { programsForPreview } from './support/chairYogaRuntime.mjs';

test('Chair Yoga is nested under Yoga and never appears as a top-level Programs card', () => {
  const production = programsForPreview(false, true);
  const developmentOff = programsForPreview(true, false);
  const developmentOn = programsForPreview(true, true);
  for (const programs of [production, developmentOff, developmentOn]) {
    assert.equal(programs.some(program => program.screen === 'chairYoga'), false);
    assert.equal(programs.some(program => program.title === 'Chair Yoga with Miriam'), false);
  }
});

test('the normal Yoga route opens the selected workout in the signed-in player', () => {
  const source = name => readFileSync(new URL(`../${name}.tsx`, import.meta.url), 'utf8');
  assert.match(source('YogaDiscoveryScreen'), /onOpenChairYoga\(workout.id\)/);
  assert.match(source('App'), /<ChairYogaScreen[^>]+memberId=\{chairYogaMemberPlayback\?session.user.id:undefined\} initialWorkoutId=\{chairYogaWorkoutId\}/);
  assert.match(source('ChairYogaScreen'), /startWorkout\(selectedLevel,selectedWorkout\)/);
});
