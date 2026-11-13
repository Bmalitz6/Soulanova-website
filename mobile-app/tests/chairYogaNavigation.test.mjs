import test from 'node:test';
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
