import test from 'node:test';
import assert from 'node:assert/strict';
import { getVideoOutputStatus, supportsAirPlay } from '../videoOutputCapabilities.ts';

test('AirPlay route picker is offered only on iOS', () => {
  assert.equal(supportsAirPlay('ios'), true);
  assert.equal(supportsAirPlay('android'), false);
  assert.equal(supportsAirPlay('web'), false);
});

test('external playback status follows native AirPlay route changes', () => {
  assert.equal(getVideoOutputStatus(false), 'Choose an AirPlay receiver');
  assert.equal(getVideoOutputStatus(true), 'Playing on TV · controls stay on iPhone');
});
