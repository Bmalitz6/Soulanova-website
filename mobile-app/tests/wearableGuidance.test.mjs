import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync(path.resolve('wearableGuidance.ts'), 'utf8');
const loaded = { exports: {} };
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(loaded, loaded.exports);

test('Garmin onboarding accurately describes the Apple Health-only, delayed sync path and its limits', () => {
  const text = loaded.exports.GARMIN_HEALTH_SETUP_GUIDANCE;
  assert.match(text, /Garmin Connect can share compatible steps, walking\/running distance, active energy, heart rate, resting energy, sleep and workouts with Apple Health/);
  assert.match(text, /Open Garmin Connect in the foreground and sync your watch/);
  assert.match(text, /does not connect to Garmin directly/);
  assert.match(text, /Garmin GPS tracks are not imported/);
});

test('health guidance keeps aggregate totals separate from app workout history and makes Apple Watch optional', () => {
  assert.match(loaded.exports.HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE, /does not add a separate Garmin total or saved workout history/);
  assert.match(loaded.exports.SOULWALK_NO_WATCH_GUIDANCE, /Apple Watch is optional/);
  const dashboard = fs.readFileSync(path.resolve('DashboardScreen.tsx'), 'utf8');
  const walk = fs.readFileSync(path.resolve('SoulWalkScreen.tsx'), 'utf8');
  assert.match(dashboard, /GARMIN_HEALTH_SETUP_GUIDANCE/);
  assert.match(dashboard, /HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE/);
  assert.match(walk, /SOULWALK_NO_WATCH_GUIDANCE/);
});

test('Android guidance routes supported devices through Health Connect and avoids claims of direct device or live-watch integration',()=>{
 const copy=loaded.exports.HEALTH_CONNECT_SETUP_GUIDANCE;
 assert.match(copy,/does not connect to Garmin, Samsung or Fitbit\/Google Health devices directly/);
 assert.match(copy,/Android 14 and later/);
 assert.match(copy,/only when the provider app actually writes that data type to Health Connect/);
 assert.match(copy,/GPS routes and live watch biometrics are not imported/);
 assert.match(loaded.exports.HEALTH_CONNECT_SOURCE_GUIDANCE,/duplicate handling/);
});
