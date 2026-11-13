import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOULSTRENGTH_CATALOG } from '../strengthLibraryCatalog.ts';
import { STRENGTH_WORKOUT_PLANS } from '../strengthWorkouts.ts';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const approvedDir = join(root, 'assets', 'strength');

test('library contains exactly the 17 reconciled approved video files', () => {
  assert.equal(SOULSTRENGTH_CATALOG.length, 17);
  assert.equal(new Set(SOULSTRENGTH_CATALOG.map(item => item.id)).size, 17);
  assert.deepEqual(
    SOULSTRENGTH_CATALOG.map(item => item.id).sort(),
    ['STR-001', 'STR-020', 'STR-036', 'STR-045', 'STR-053', 'STR-056', 'STR-057', 'STR-058', 'STR-061', 'STR-087', 'STR-091', 'STR-092', 'STR-104', 'STR-112', 'STR-114', 'STR-115', 'STR-117'].sort(),
  );
});

test('all bundled videos exist and retain their approval-manifest SHA-256', async () => {
  const source = readFileSync(join(root, 'strengthLibrary.ts'), 'utf8');
  const bundledAssets = new Map([...source.matchAll(/"(STR-\d+)": require\("\.\/assets\/strength\/([^\"]+)"\)/g)].map(match => [match[1], match[2]]));
  assert.equal(bundledAssets.size, SOULSTRENGTH_CATALOG.length, 'each approved video has one static Metro asset mapping');
  for (const item of SOULSTRENGTH_CATALOG) {
    const bundledFile = bundledAssets.get(item.id);
    assert.ok(bundledFile, `${item.id} has a static bundled video mapping`);
    const bytes = await readFile(join(approvedDir, bundledFile));
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert.equal(hash, item.sha256, `${item.id} bundled video checksum`);
    assert.ok(item.width > 0 && item.height > 0, `${item.id} aspect metadata`);
    assert.ok(item.durationSeconds > 0, `${item.id} duration`);
    assert.match(item.approvalEvidence, /APPROVED|USER-APPROVED/);
  }
});

test('every guided-workout exercise maps to an ASCII-safe exact-hash Metro asset', async () => {
  const source = readFileSync(join(root, 'strengthLibrary.ts'), 'utf8');
  const mappedAssets = new Map([...source.matchAll(/"(STR-\d+)": require\("\.\/assets\/strength\/([^\"]+)"\)/g)].map(match => [match[1], match[2]]));
  const catalog = new Map(SOULSTRENGTH_CATALOG.map(item => [item.id, item]));
  const workoutIds = new Set(Object.values(STRENGTH_WORKOUT_PLANS).flatMap(plan => plan.exercises.map(item => item.exerciseId)));

  assert.equal(mappedAssets.size, SOULSTRENGTH_CATALOG.length, 'each approved exercise has one static Metro require');
  for (const id of workoutIds) {
    const item = catalog.get(id);
    const bundledFile = mappedAssets.get(id);
    assert.ok(item, `${id} is present in the approved manifest`);
    assert.ok(bundledFile, `${id} has a static bundled file`);
    assert.ok(/^[\x20-\x7E]+$/.test(bundledFile), `${id} filename is ASCII-safe`);
    assert.ok(!bundledFile.includes('%'), `${id} filename contains no literal URL escapes`);
    assert.equal(createHash('sha256').update(await readFile(join(approvedDir, bundledFile))).digest('hex'), item.sha256, `${id} bundled alias matches approved SHA-256`);
  }
});

test('left/right movements and same-exercise approved versions remain distinguishable', () => {
  const left = SOULSTRENGTH_CATALOG.find(item => item.id === 'STR-091');
  const right = SOULSTRENGTH_CATALOG.find(item => item.id === 'STR-104');
  assert.match(left.name, /Bulgarian Split Squat Left/);
  assert.match(right.name, /Bulgarian Split Squat Right/);

  const inclinePresses = SOULSTRENGTH_CATALOG.filter(item => item.name === 'Incline Dumbbell Press');
  assert.equal(inclinePresses.length, 2);
  assert.deepEqual(inclinePresses.map(item => item.reviewNumber).sort(), ['09', '10']);

  const sideBends = SOULSTRENGTH_CATALOG.filter(item => item.name === 'Side Bend');
  assert.equal(sideBends.length, 2);
  assert.equal(new Set(sideBends.map(item => item.sourceFile)).size, 2);
});

test('review-list assets remain excluded from the active catalog', () => {
  const excluded = ['STR-011', 'STR-027', 'STR-032', 'STR-039', 'STR-041', 'STR-054', 'STR-079', 'STR-081', 'STR-082', 'STR-090', 'STR-097', 'STR-100', 'STR-105', 'STR-116'];
  const ids = new Set(SOULSTRENGTH_CATALOG.map(item => item.id));
  for (const id of excluded) assert.equal(ids.has(id), false, `${id} must remain review-only`);
});
