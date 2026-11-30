import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync(path.resolve('soulgolf/ownerFieldTest.ts'), 'utf8');
const module = { exports: {} };
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(module, module.exports);

test('owner field-test flag is opt-in and cannot turn a Development bundle into a Release field build', () => {
  const { isOwnerFieldTestBuild } = module.exports;
  assert.equal(isOwnerFieldTestBuild(false, 'true'), true);
  assert.equal(isOwnerFieldTestBuild(true, 'true'), false);
  assert.equal(isOwnerFieldTestBuild(false, 'false'), false);
  assert.equal(isOwnerFieldTestBuild(false, undefined), false);
});

test('Release field build has cache-only geometry and preserves native enrollment, Watch, and acquisition Release gates', () => {
  const host = fs.readFileSync(path.resolve('soulgolf/SoulGolfHostScreen.tsx'), 'utf8');
  const native = fs.readFileSync(path.resolve('ios/mobileapp/SoulGolfTransientModule.swift'), 'utf8');
  assert.match(host, /withDeviceCourseCache\(native,host,ownerFieldCacheOnlyGeometry\)/);
  assert.match(native, /#if SOULGOLF_OWNER_FIELD_TEST[\s\S]*?true[\s\S]*?#else[\s\S]*?false/);
  assert.match(native, /let cacheAccessEnabled = ownerFieldTestCacheEnabled/);
  assert.match(native, /@objc func deviceCacheCommit[\s\S]*?#if DEBUG[\s\S]*?#else[\s\S]*?reject\("GOLF_CACHE_CLOSED"/);
  assert.match(native, /@objc func deviceCacheWatchBinding[\s\S]*?#if DEBUG[\s\S]*?#else[\s\S]*?reject\("GOLF_WATCH_BINDING_CLOSED"/);
  assert.match(native, /deviceCache\.open\(member:member,token:token,publicId:id,apiKey:publishableKey\)/);
});

test('native encrypted-cache replacement guards use a local compile-time owner-field gate', () => {
  const cacheAccess = fs.readFileSync(path.resolve('native/SoulGolfDeviceCacheAccess.swift'), 'utf8');
  const transient = fs.readFileSync(path.resolve('ios/mobileapp/SoulGolfTransientModule.swift'), 'utf8');
  assert.match(cacheAccess, /final class SoulGolfDeviceCacheAccess[\s\S]{0,260}private var ownerFieldTestCacheEnabled: Bool\s*\{\s*#if SOULGOLF_OWNER_FIELD_TEST\s*true\s*#else\s*false\s*#endif\s*\}/);
  assert.ok((cacheAccess.match(/guard ownerFieldTestCacheEnabled/g) ?? []).length >= 7);
  assert.match(transient, /deviceCacheReplacementV2Readback\([\s\S]{0,180}resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock/);
});

test('field-test cache miss fails closed without running any network or acquisition gateway', async () => {
  const file = path.resolve('soulgolf/ownerFieldTest.ts');
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const isolated = { exports: {} };
  new Function('module', 'exports', 'require', js)((isolated), isolated.exports, () => ({}));
  const gateway = isolated.exports.ownerFieldCacheOnlyGeometry;
  const result = await gateway.readiness({});
  assert.equal(result.ready, false);
  assert.match(result.reason, /No verified saved course/);
  await assert.rejects(() => gateway.receive({}, 'anything'), /Only an existing authenticated device cache/);
});

test('Release Supabase client only initializes for the pinned Soulanova Development project in owner field-test mode', () => {
  const supabase = fs.readFileSync(path.resolve('supabase.ts'), 'utf8');
  assert.match(supabase, /url === 'https:\/\/rhkaerduobytsmezllpe\.supabase\.co'/);
  assert.match(supabase, /process\.env\.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF === 'rhkaerduobytsmezllpe'/);
  assert.match(supabase, /isDevelopment: __DEV__ \|\| ownerFieldTestEnabled/);
});

test('owner field scorecards require member-scoped AES-GCM and device-only Keychain storage', () => {
  const screen = fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'), 'utf8');
  const native = fs.readFileSync(path.resolve('ios/mobileapp/SoulWalkWatchConnectivityModule.swift'), 'utf8');
  const bridge = fs.readFileSync(path.resolve('ios/mobileapp/SoulWalkWatchConnectivityBridge.m'), 'utf8');
  assert.doesNotMatch(screen, /AsyncStorage/);
  assert.match(screen, /readPhoneFieldRounds/);
  assert.match(screen, /writePhoneFieldRounds/);
  assert.match(native, /SoulGolfWatchVault\(directory: root, service:/);
  assert.match(native, /soulanova-phone-rounds-data-v1/);
  assert.match(native, /rounds\.allSatisfy\(\{ \(\$0\["memberId"\] as\? String\) == memberScope \}\)/);
  assert.match(native, /#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST/);
  assert.match(bridge, /RCT_EXTERN_METHOD\(writePhoneFieldRounds:/);
});

test('phone-only manual scoring does not require Watch pairing and exposes both round lengths', () => {
  const screen = fs.readFileSync(path.resolve('soulgolf/PhoneFieldScoring.tsx'), 'utf8');
  assert.match(screen, /Start 9 holes · Front 9/);
  assert.match(screen, /Start 18 holes/);
  assert.match(screen, /Complete \$\{fieldRoundHoleCount\(round\)\}-Hole Round/);
  assert.match(screen, /readPhoneFieldRounds/);
  assert.match(screen, /writePhoneFieldRounds/);
  assert.doesNotMatch(screen, /isPaired|isReachable|pairingReady|watchRequired/);
});
