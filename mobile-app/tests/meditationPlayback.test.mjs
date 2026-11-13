import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MEDITATION_SESSIONS, meditationAudioUrl } from '../libraryAssets.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Meditation catalog maps 17 unique approved sessions to correctly named audio sources', () => {
  assert.equal(MEDITATION_SESSIONS.length, 17);
  assert.equal(new Set(MEDITATION_SESSIONS.map(session => session.id)).size, 17);
  for (const session of MEDITATION_SESSIONS) {
    assert.ok([10, 20].includes(session.minutes));
    assert.match(session.voiceFile, /^Soulanova_.+_Voice\.mp3$/);
    assert.match(meditationAudioUrl(session.voiceFile), /^https:\/\/www\.soulanova\.com\/app\/meditation-audio\/production\//);
    assert.ok(session.oceanFile.endsWith('.mp3'));
  }
});

test('published Meditation library has all 17 narration files plus the three referenced ambience tracks', () => {
  const dir = resolve(root, '../../Soulanova-website/app/meditation-audio/production');
  const files = new Set(readdirSync(dir));
  for (const session of MEDITATION_SESSIONS) {
    assert.ok(files.has(session.voiceFile), `missing ${session.voiceFile}`);
    assert.ok(files.has(session.oceanFile), `missing ${session.oceanFile}`);
  }
});

test('Meditation player event subscriptions survive playback state changes', () => {
  const source = readFileSync(resolve(root, 'MeditationScreen.tsx'), 'utf8');
  const listenerEffect = source.slice(source.indexOf("const voiceSubscription ="), source.indexOf("useEffect(() => {\n    if (playing"));
  assert.match(listenerEffect, /\}, \[voice, ocean\]\);/);
  assert.doesNotMatch(listenerEffect, /\}, \[voice, ocean, playing, selected\]\);/);
  assert.match(listenerEffect, /voice\.pause\(\); ocean\.pause\(\); voice\.setActiveForLockScreen\(false\);/);
  assert.match(listenerEffect, /playingRef\.current/);
});
