import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOULSTRENGTH_CATALOG } from '../strengthLibraryCatalog.ts';
import { STRENGTH_WORKOUT_LIBRARY } from '../strengthWorkouts.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const thumbDir = join(root, 'assets/strength/workout-thumbnails');

function jpegDimensions(buffer) {
  assert.equal(buffer.readUInt16BE(0), 0xffd8, 'JPEG start marker');
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) { offset += 1; continue; }
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  throw new Error('JPEG frame dimensions were not found');
}

test('all workout rows select an approved featured exercise present in that plan', () => {
  const approvedIds = new Set(SOULSTRENGTH_CATALOG.map(exercise => exercise.id));
  for (const [level, plans] of Object.entries(STRENGTH_WORKOUT_LIBRARY)) {
    assert.equal(plans.length, 12);
    assert.ok(new Set(plans.map(plan => plan.thumbnailExerciseId)).size >= 7, `${level} should vary featured exercises`);
    for (const plan of plans) {
      assert.ok(approvedIds.has(plan.thumbnailExerciseId), `${plan.id} thumbnail ID is approved`);
      assert.ok(plan.exercises.some(exercise => exercise.exerciseId === plan.thumbnailExerciseId), `${plan.id} thumbnail is from its own routine`);
    }
  }
});

test('17 optimized static thumbnail stills have complete approved-video provenance', () => {
  const csv = readFileSync(join(thumbDir, 'SOULSTRENGTH_WORKOUT_THUMBNAILS.csv'), 'utf8').trim().split(/\r?\n/);
  assert.equal(csv.length, SOULSTRENGTH_CATALOG.length + 1);
  const files = readdirSync(thumbDir).filter(file => /^STR-\d+\.jpg$/.test(file));
  assert.equal(files.length, 17);
  let totalBytes = 0;
  for (const line of csv.slice(1)) {
    const [exerciseId, sourcePath, sourceHash, frameFraction, thumbPath, width, height, bytes, thumbHash] = line.split(',');
    const exercise = SOULSTRENGTH_CATALOG.find(entry => entry.id === exerciseId);
    assert.ok(exercise);
    assert.equal(exercise.sha256, sourceHash, `${exerciseId} source approval hash`);
    assert.ok(Number(frameFraction) > 0 && Number(frameFraction) < 1);
    const sourceFile = join(root, sourcePath);
    assert.equal(createHash('sha256').update(readFileSync(sourceFile)).digest('hex'), sourceHash);
    const imagePath = join(root, thumbPath);
    const image = readFileSync(imagePath);
    const dimensions = jpegDimensions(image);
    assert.equal(dimensions.width, Number(width));
    assert.equal(dimensions.height, Number(height));
    assert.equal(image.length, Number(bytes));
    assert.equal(createHash('sha256').update(image).digest('hex'), thumbHash);
    totalBytes += image.length;
  }
  assert.ok(totalBytes < 200_000, `thumbnail bundle should stay compact (got ${totalBytes} bytes)`);
});

test('the three level cards use square approved exercise stills without broken asset references', () => {
  const rows = readFileSync(join(thumbDir, 'SOULSTRENGTH_LEVEL_THUMBNAILS.csv'), 'utf8').trim().split(/\r?\n/);
  assert.equal(rows.length, 4);
  const expected = { beginner: 'STR-058', intermediate: 'STR-053', advanced: 'STR-115' };
  const catalog = new Map(SOULSTRENGTH_CATALOG.map(exercise => [exercise.id, exercise]));
  const component = readFileSync(join(root, 'strengthWorkoutThumbnails.ts'), 'utf8');
  for (const line of rows.slice(1)) {
    const [level, exerciseId, sourcePath, sourceHash, frameFraction, thumbnailPath, width, height, bytes, thumbnailHash] = line.split(',');
    assert.equal(exerciseId, expected[level]);
    assert.equal(catalog.get(exerciseId)?.sha256, sourceHash);
    assert.ok(Number(frameFraction) > 0 && Number(frameFraction) < 1);
    const sourceFile = join(root, sourcePath);
    assert.equal(createHash('sha256').update(readFileSync(sourceFile)).digest('hex'), sourceHash);
    const imagePath = join(root, thumbnailPath);
    assert.ok(component.includes(`${level}: require('./assets/strength/workout-thumbnails/level-${level}.jpg')`), `${level} static image mapping exists`);
    const image = readFileSync(imagePath);
    assert.deepEqual(jpegDimensions(image), { width: Number(width), height: Number(height) });
    assert.equal(image.length, Number(bytes));
    assert.equal(createHash('sha256').update(image).digest('hex'), thumbnailHash);
  }
});
