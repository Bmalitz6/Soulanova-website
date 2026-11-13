import test from 'node:test';
import assert from 'node:assert/strict';
import { programsForPreview } from './support/chairYogaRuntime.mjs';

test('Chair Yoga is listed only in an explicitly enabled Development preview', () => {
  const production = programsForPreview(false, true);
  const developmentOff = programsForPreview(true, false);
  const developmentOn = programsForPreview(true, true);
  assert.equal(production.some(program => program.screen === 'chairYoga'), false);
  assert.equal(developmentOff.some(program => program.screen === 'chairYoga'), false);
  assert.equal(developmentOn.filter(program => program.screen === 'chairYoga').length, 1);
});
