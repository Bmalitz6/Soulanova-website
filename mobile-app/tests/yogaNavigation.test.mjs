import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(appDir, 'package.json'));
const ts = require('typescript');

function loadTypeScript(name) {
  const filename = resolve(appDir, name);
  const source = require('node:fs').readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  });
  const module = { exports: {} };
  new Function('module', 'exports', outputText)(module, module.exports);
  return module.exports;
}

const { canOpenChairYogaOwnerPreview } = loadTypeScript('chairYogaOwnerGate.ts');
const { visibleYogaProgramCards, yogaProgramOptions } = loadTypeScript('yogaNavigation.ts');

test('Programs keeps the approved Yoga card but nests Chair Yoga in the Yoga selector', () => {
  const cards = visibleYogaProgramCards([
    { title: 'Yoga', image: 'approved-yoga' },
    { title: 'Chair Yoga with Miriam', image: 'approved-yoga' },
    { title: 'SoulWalk', image: 'walk' },
  ]);
  assert.deepEqual(cards.map(({ title }) => title), ['Yoga', 'SoulWalk']);
  assert.equal(cards[0].image, 'approved-yoga');
  assert.deepEqual(yogaProgramOptions(true).map(({ title }) => title), ['Traditional Yoga', 'Chair Yoga with Miriam']);
  assert.deepEqual(yogaProgramOptions(false).map(({ title }) => title), ['Traditional Yoga']);
});

test('owner Development gate fails closed for missing, malformed, or different Auth IDs', () => {
  const owner = '3f2f4de6-c383-4c09-8d0d-c22cbe4e5c9b';
  const other = '78a69f76-51a9-4c38-a3f1-b2f2823f3b12';
  assert.equal(canOpenChairYogaOwnerPreview(false, owner, owner), false);
  assert.equal(canOpenChairYogaOwnerPreview(true, null, owner), false);
  assert.equal(canOpenChairYogaOwnerPreview(true, owner, null), false);
  assert.equal(canOpenChairYogaOwnerPreview(true, 'not-a-uuid', owner), false);
  assert.equal(canOpenChairYogaOwnerPreview(true, other, owner), false);
  assert.equal(canOpenChairYogaOwnerPreview(true, owner.toUpperCase(), owner), true);
});
