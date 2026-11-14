import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const createAppRequire = createRequire(resolve(appDir, 'package.json'));
const ts = createAppRequire('typescript');

function loadTypeScript(name) {
  const filename = resolve(appDir, name);
  const source = createAppRequire('node:fs').readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, createRequire(filename));
  return module.exports;
}

test('Yoga discovery preserves all 36 approved workout sequences and level loop counts', () => {
  const catalog = loadTypeScript('yogaMobileCatalog.ts');
  assert.deepEqual(catalog.CHAIR_YOGA_LEVELS.map(level => [level.id, level.workouts.length, level.loopCount]), [
    ['beginner', 12, 2], ['intermediate', 12, 3], ['advanced', 12, 4],
  ]);
  for (const level of catalog.CHAIR_YOGA_LEVELS) {
    for (const workout of level.workouts) {
      assert.equal(workout.movementIds.length, 12, workout.id);
      assert.ok(workout.movementIds.every(id => catalog.movementName(id) !== 'Movement details unavailable'), workout.id);
    }
  }
});

test('discovery fixture has no media paths and playback stays disabled while all video approvals are pending', () => {
  const catalog = loadTypeScript('yogaMobileCatalog.ts');
  assert.equal(catalog.CHAIR_YOGA_PLAYBACK_AVAILABLE, false);
  assert.equal(catalog.CHAIR_YOGA_MOVEMENTS.length, 36);
  assert.ok(catalog.CHAIR_YOGA_MOVEMENTS.every(item => item.approvalStatus === 'candidate_pending_owner_review'));
  const serialized = JSON.stringify(catalog.CHAIR_YOGA_MOVEMENTS);
  assert.doesNotMatch(serialized, /videoUrl|thumbnailUrl|audioUrl|objectKey|\.mp4|\.mp3|sha256|\/app\//i);
});

test('Yoga card routes to authenticated discovery without opening the legacy private player', () => {
  const app = createAppRequire('node:fs').readFileSync(resolve(appDir, 'App.tsx'), 'utf8');
  assert.match(app, /if\(title==='Yoga'\)\{setScreen\('yogaDiscovery'\);return;\}/);
  assert.match(app, /screen === 'yogaDiscovery' && session\?\.user.id.*<YogaDiscoveryScreen/);
  const screen = createAppRequire('node:fs').readFileSync(resolve(appDir, 'YogaDiscoveryScreen.tsx'), 'utf8');
  assert.doesNotMatch(screen, /ChairYogaScreen|expo-video|expo-av|fetch\(|supabase|assets\/chair-yoga/);
  assert.match(screen, /Media and playback controls are intentionally unavailable/);
});
