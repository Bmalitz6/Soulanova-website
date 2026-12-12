import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function loadNativeCacheClient() {
  const source = fs.readFileSync(path.resolve('soulgolf/courseCache/nativePort.ts'), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', output)(module, module.exports, () => ({}));
  return module.exports.nativeCacheClient;
}

test('native cache sends the Development publishable key only for the pinned Stony Ford authorization request', async () => {
  const old = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_synthetic_only';
  const member = '11111111-2222-4333-8444-555555555555';
  const calls = [];
  const bridge = {
    deviceCourseCacheVersion: 'soulgolf.device-course-cache.v1',
    async deviceCacheOpen(config) { calls.push(config); return { status: 'miss' }; },
    async deviceCacheCommit() {}, async deviceCacheSelect() {}, async deviceCacheClear() {},
  };
  const host = {
    memberId: member, currentMember: () => member, ownerAllowed: () => true, foreground: () => true,
    async verifyMember() {}, async accessToken() { return 'synthetic-bearer'; },
  };
  try {
    const client = loadNativeCacheClient()(bridge, host);
    await client.open('2XS4FGGP');
    await client.open('SYNTHETIC-OTHER-COURSE');
    assert.equal(calls[0].publishableKey, 'sb_publishable_synthetic_only');
    assert.equal(calls[0].developmentProjectRef, 'rhkaerduobytsmezllpe');
    assert.equal(calls[0].memberId, member);
    assert.equal(calls[1].publishableKey, undefined);
    assert.equal(calls[1].accessToken, 'synthetic-bearer');
    assert.deepEqual(Object.keys(calls[1]).sort(), ['accessToken', 'developmentProjectRef', 'memberId', 'publicId']);
    client.dispose();
  } finally {
    if (old === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = old;
  }
});
