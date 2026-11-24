import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APPROVED_DEV_SIGNER_KEY_ID, DEV_PROJECT_REF, DEV_SUPABASE_URL, OWNER_FIELD_BUILD_NUMBER, ownerFieldArchiveBuildSettings, parseApprovedDevelopmentSignerPin, prepareOwnerFieldTestEnvironment, verifyLicensedWatchTransferDisabled, verifyOwnerFieldSupabaseBundle, verifyOwnerFieldWatchReceiverCommit } from '../tools/owner-field-test-build-env.mjs';

const valid = {
  EXPO_PUBLIC_SUPABASE_URL: DEV_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_test_value',
  EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW: 'true',
  EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID: '11111111-2222-4333-8444-555555555555',
  EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF: DEV_PROJECT_REF,
};
const envText = [...Object.entries(valid).map(([key, value]) => `${key}="${value}"`), 'EXPO_PUBLIC_OTHER_FEATURE="development-only"'].join('\n');
const sourceCommit = 'a'.repeat(40);
const pinText = 'algorithm: P-256 ECDSA-SHA256\nkeyId: 1e9be7bb2fe0ab8175f904948b2b59dc8c73301c29101bace303dc53dcbe8109\npublicKeyX963Base64: BC9rzVg+T0RYidzJ7HbXSa+dR/F1TVez8tAtPeHHedNj+za6qQ5/YJ7P68awsHc3KqvCVavWWXFH9SZRorJTwow=\n';

test('owner Release config forwards Development public values and enables only the owner field-test flag', () => {
  const env = prepareOwnerFieldTestEnvironment(envText, { EXPO_PUBLIC_UNRELATED: 'must-not-forward', KEEP_EXISTING: 'yes' });
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, DEV_SUPABASE_URL);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, valid.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW, 'true');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF, DEV_PROJECT_REF);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST, 'true');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULFUEL_INTERNAL_FIXTURES, 'true');
  assert.equal(env.EXPO_PUBLIC_UNRELATED, undefined);
  assert.equal(env.EXPO_PUBLIC_OTHER_FEATURE, 'development-only');
  assert.equal(env.KEEP_EXISTING, 'yes');
});

test('owner archive forcibly overrides a stale licensed Watch enable flag from local env or inherited process config', () => {
  const staleFile = `${envText}\nEXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED="true"`;
  const env = prepareOwnerFieldTestEnvironment(staleFile, { EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED: 'true' });
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED, 'false');
});

test('owner build fails closed when the Supabase publishable key is absent', () => {
  const withoutKey = envText.replace(/^EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=.*\n/m, '');
  assert.throws(() => prepareOwnerFieldTestEnvironment(withoutKey), /EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
});

test('owner build rejects Production Supabase config', () => {
  const production = envText.replace(DEV_SUPABASE_URL, 'https://production.invalid');
  assert.throws(() => prepareOwnerFieldTestEnvironment(production), /must target the verified Development project/);
});

test('owner build rejects owner preview disabled or an invalid owner UUID', () => {
  assert.throws(() => prepareOwnerFieldTestEnvironment(envText.replace('EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW="true"', 'EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW="false"')), /must be explicitly enabled/);
  assert.throws(() => prepareOwnerFieldTestEnvironment(envText.replace(valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, 'not-a-uuid')), /valid owner UUID/);
});

test('owner build does not accept inherited Production settings over a missing Development file value', () => {
  const noUrl = envText.replace(`EXPO_PUBLIC_SUPABASE_URL="${DEV_SUPABASE_URL}"\n`, '');
  assert.throws(() => prepareOwnerFieldTestEnvironment(noUrl, { EXPO_PUBLIC_SUPABASE_URL: 'https://production.invalid' }), /Missing required Development owner-build configuration: EXPO_PUBLIC_SUPABASE_URL/);
});

test('Development Release archive accepts only the approved public signer identity and injects owner-field compiler marker', () => {
  const pin = parseApprovedDevelopmentSignerPin(pinText);
  assert.equal(pin.keyId, APPROVED_DEV_SIGNER_KEY_ID);
  const settings = ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'mobileapp', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit);
  assert.ok(settings.includes('SOULGOLF_CACHE_SIGNER_ENV=development-owner-field-test'));
  assert.ok(settings.includes('SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) SOULGOLF_OWNER_FIELD_TEST'));
  assert.ok(settings.some(value => value.startsWith('SOULGOLF_CACHE_SIGNER_PUBLIC_KEY_X963=')));
  assert.ok(settings.includes(`SOULGOLF_DEVELOPMENT_PROJECT_REF=${DEV_PROJECT_REF}`));
  assert.ok(settings.includes(`SOULGOLF_FIELD_OWNER_UUID=${valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID}`));
  assert.ok(settings.includes('GCC_PREPROCESSOR_DEFINITIONS=$(inherited) SOULGOLF_OWNER_FIELD_TEST=1'));
  assert.ok(settings.includes(`SOULGOLF_NATIVE_INTEGRATION_COMMIT=${sourceCommit}`));
  assert.ok(settings.includes('SOULGOLF_DERIVED_WATCH_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_LICENSED_SCORECARD_WATCH_V2_ENABLED=NO'));
  assert.ok(settings.includes(`CURRENT_PROJECT_VERSION=${OWNER_FIELD_BUILD_NUMBER}`));
  assert.equal(OWNER_FIELD_BUILD_NUMBER, 42);
  assert.equal(settings.some(value => value.includes('DerivedWatchEnabled=YES')), false);
});

test('archive postflight rejects licensed Watch transfer enabled in either app target', () => {
  assert.equal(verifyLicensedWatchTransferDisabled(target => target === 'iPhone' ? 'NO' : 'false'), true);
  assert.throws(() => verifyLicensedWatchTransferDisabled(target => target === 'iPhone' ? 'true' : 'NO'), /unexpectedly enables licensed Watch transfer in the iPhone target/);
  assert.throws(() => verifyLicensedWatchTransferDisabled(target => target === 'Watch' ? 'YES' : 'NO'), /unexpectedly enables licensed Watch transfer in the Watch target/);
});

test('owner-field Watch archive must embed the exact reviewed receiver commit', () => {
  assert.equal(verifyOwnerFieldWatchReceiverCommit('/fixture/Watch/Info.plist', sourceCommit, () => sourceCommit), true);
  assert.throws(() => verifyOwnerFieldWatchReceiverCommit('/fixture/Watch/Info.plist', sourceCommit, () => 'b'.repeat(40)), /does not match/);
  assert.throws(() => verifyOwnerFieldWatchReceiverCommit('/fixture/Watch/Info.plist', sourceCommit, () => { throw Error('missing'); }), /missing its native receiver commit/);
  assert.throws(() => verifyOwnerFieldWatchReceiverCommit('/fixture/Watch/Info.plist', 'bad', () => sourceCommit), /commit is invalid/);
});

test('Watch Release source Info.plist includes the build-time receiver commit substitution', () => {
  const plist = fs.readFileSync(new URL('../ios/SoulWalkWatch-Info.plist', import.meta.url), 'utf8');
  assert.match(plist, /<key>SoulGolfNativeReceiverIntegrationCommit<\/key>\s*<string>\$\(SOULGOLF_NATIVE_INTEGRATION_COMMIT\)<\/string>/);
});

test('archive postflight verifies both Development Supabase public values without printing them', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulanova-owner-bundle-'));
  const bundlePath = path.join(dir, 'main.jsbundle');
  const key = valid.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  fs.writeFileSync(bundlePath, `bundle:${DEV_SUPABASE_URL}:${key}`);
  assert.equal(verifyOwnerFieldSupabaseBundle(bundlePath, valid), true);
  fs.writeFileSync(bundlePath, `bundle:${DEV_SUPABASE_URL}`);
  assert.throws(() => verifyOwnerFieldSupabaseBundle(bundlePath, valid), /EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  fs.writeFileSync(bundlePath, `bundle:${key}`);
  assert.throws(() => verifyOwnerFieldSupabaseBundle(bundlePath, valid), /EXPO_PUBLIC_SUPABASE_URL/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('archive postflight reports only the missing setting when the client key was omitted at bundle time', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulanova-owner-bundle-missing-'));
  const bundlePath = path.join(dir, 'main.jsbundle');
  fs.writeFileSync(bundlePath, `bundle:${DEV_SUPABASE_URL}`);
  let message = '';
  try { verifyOwnerFieldSupabaseBundle(bundlePath, valid); } catch (error) { message = error.message; }
  assert.match(message, /EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.equal(message.includes(valid.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Development signer settings reject wrong key, malformed public point, and non-archive or non-Release commands', () => {
  assert.throws(() => parseApprovedDevelopmentSignerPin(pinText.replace(APPROVED_DEV_SIGNER_KEY_ID, '0'.repeat(64))), /does not match/);
  assert.throws(() => parseApprovedDevelopmentSignerPin(pinText.replace('BC9rzVg+T0RYidzJ7HbXSa+dR/F1TVez8tAtPeHHedNj+za6qQ5/YJ7P68awsHc3KqvCVavWWXFH9SZRorJTwow=', 'AQ==')), /65-byte/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'mobileapp', 'build'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /only for an explicit mobileapp Xcode Release archive/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Debug', '-scheme', 'mobileapp', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /only for an explicit mobileapp Xcode Release archive/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'other-app', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /only for an explicit mobileapp Xcode Release archive/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'mobileapp', 'archive'], pinText, 'not-a-uuid', sourceCommit), /verified Development owner UUID/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'mobileapp', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID), /exact reviewed 40-character source commit/);
});
