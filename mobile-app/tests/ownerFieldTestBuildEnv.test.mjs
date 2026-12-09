import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import { APPROVED_DEV_SIGNER_KEY_ID, DEV_PROJECT_REF, DEV_SUPABASE_URL, DEV_GOLF_GATEWAY_ORIGIN, MEAL_RECOGNITION_BUNDLE_MARKER, OWNER_FIELD_ASSOCIATION_SOURCE_SHA256, OWNER_FIELD_BUILD_NUMBER, ownerFieldArchiveBuildSettings, parseApprovedDevelopmentSignerPin, prepareOwnerFieldTestEnvironment, renderMealRecognitionBuildConfig, verifyAutomaticWatchDeliveryArtifacts, verifyMemberCourseV2Artifacts, verifyNativeSnapshotDiagnosticArtifacts, verifyOwnerFieldNativeCourseIdBinding, verifyOwnerFieldV3SnapshotCorrections, verifyWatchRoundRecoveryAndContinuityArtifacts, verifyDirectCacheWatchV3Gate, verifyOwnerFieldLocalSnapshotGate, verifyLicensedWatchTransferDisabled, verifyOwnerFieldDirectCacheWatchBundle, verifyOwnerFieldRoundReadinessDiagnosticBundle, verifyOwnerFieldMealRecognitionRuntimeBundle, verifyOwnerFieldMealRecognitionBundle, verifyOwnerFieldMealRecognitionGate, verifyOwnerFieldSupabaseBundle, verifyOwnerFieldV2SignerPin, verifyOwnerFieldWatchReceiverCommit, verifyOwnerFieldGoogleMapsKey } from '../tools/owner-field-test-build-env.mjs';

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
  assert.equal(OWNER_FIELD_BUILD_NUMBER, 151);
  assert.match(fs.readFileSync(new URL('../tools/owner-field-test-build-env.mjs', import.meta.url), 'utf8'),
    /route: 'POST \/v2\/course-once'/,
    'Build 109 retains the authenticated member V2 course route');
  const associationSource = fs.readFileSync(new URL('../soulgolf/completeCourse/session.ts', import.meta.url));
  const associationSHA256 = createHash('sha256').update(associationSource).digest('hex');
  assert.equal(OWNER_FIELD_ASSOCIATION_SOURCE_SHA256, associationSHA256);
  const sourceManifest = JSON.parse(fs.readFileSync(new URL('../soulgolf/courseExplorer/SOURCE_MANIFEST.json', import.meta.url), 'utf8'));
  assert.equal(sourceManifest.associationPolicy.associationSourceSHA256, associationSHA256);
  const nativePolicy = fs.readFileSync(new URL('../native/SoulGolfCompleteCoursePolicy.swift', import.meta.url), 'utf8');
  assert.ok(nativePolicy.includes(`static let associationSourceSHA256=\"${associationSHA256}\"`));
  const env = prepareOwnerFieldTestEnvironment(envText, { EXPO_PUBLIC_UNRELATED: 'must-not-forward', KEEP_EXISTING: 'yes' });
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, DEV_SUPABASE_URL);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_GATEWAY_ORIGIN, DEV_GOLF_GATEWAY_ORIGIN);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, valid.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW, 'true');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF, DEV_PROJECT_REF);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST, 'true');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_PROFILE_RENEWAL_ENABLED, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT, 'false');
  assert.equal(env.SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3_ENABLED, 'NO');
  assert.equal(env.SOULGOLF_LOCAL_SNAPSHOT_VALIDATION_ENABLED, 'YES');
  assert.equal(env.EXPO_PUBLIC_SOULFUEL_INTERNAL_FIXTURES, 'true');
  assert.equal(env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED, 'true');
  assert.equal(env.EXPO_PUBLIC_UNRELATED, undefined);
  assert.equal(env.EXPO_PUBLIC_OTHER_FEATURE, 'development-only');
  assert.equal(env.KEEP_EXISTING, 'yes');
});

test('Build 140 exposes V2 course acquisition and paired-Watch transfer while leaving legacy V3 gates off', () => {
  const env = prepareOwnerFieldTestEnvironment(envText);
  assert.equal(env.SOULGOLF_LOCAL_SNAPSHOT_VALIDATION_ENABLED, 'YES');
  assert.equal(env.SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3_ENABLED, 'NO');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT, 'false');
  const settings = ownerFieldArchiveBuildSettings(
    'xcodebuild', ['-configuration','Release','-scheme','mobileapp','-destination','generic/platform=iOS','archive'],
    pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit,
    {},
  );
  assert.ok(settings.includes('SOULGOLF_LOCAL_SNAPSHOT_VALIDATION_ENABLED=YES'));
  assert.ok(settings.includes('SOULGOLF_DIRECT_CACHE_WATCH_V3_ENABLED=NO'), 'Build 140 uses the separate V2 paired-Watch contract');
  assert.ok(settings.includes('SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED=NO'));
});

test('archive postflight rejects Build 79 if effective iPhone local snapshot flag is absent or disabled',()=>{
  assert.equal(verifyOwnerFieldLocalSnapshotGate(()=> 'YES'),true);
  assert.throws(()=>verifyOwnerFieldLocalSnapshotGate(()=> 'NO'),/independently of Watch delivery/);
  assert.throws(()=>verifyOwnerFieldLocalSnapshotGate(()=> {throw Error('missing plist key');}),/missing plist key/);
});

test('owner-field Development cannot silently disable the authorized SoulFuel photo workflow', () => {
  assert.equal(prepareOwnerFieldTestEnvironment(envText).EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED, 'true');
  assert.equal(prepareOwnerFieldTestEnvironment(envText, { SOULFUEL_OWNER_FIELD_MEAL_SCAN: 'disabled' }).EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED, 'true');
  const generated=renderMealRecognitionBuildConfig(prepareOwnerFieldTestEnvironment(envText).EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED==='true');
  assert.match(generated,/"enabled": true/);
  assert.match(generated,/soulfuel\.meal-recognition\.owner-field\.v1\.enabled\.rhkaerduobytsmezllpe/);
});


test('combined owner-field build keeps SoulGolf V2 and SoulFuel enabled while legacy profile and V3 gates stay off', () => {
  const env = prepareOwnerFieldTestEnvironment(envText, {
    SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3: 'enabled',
  });
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED, 'true');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED, 'false');
  const settings = ownerFieldArchiveBuildSettings(
    'xcodebuild', ['-configuration','Release','-scheme','mobileapp','-destination','generic/platform=iOS','archive'],
    pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit,
    { memberCourseV2Enabled: true, mealRecognitionEnabled: env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED === 'true' },
  );
  assert.ok(settings.includes('SOULGOLF_DIRECT_CACHE_WATCH_V3_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_PROFILE_RENEWAL_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED=NO'));
  assert.ok(settings.includes('SOULFUEL_MEAL_RECOGNITION_GATE=development-enabled'));
  assert.ok(settings.includes('SOULGOLF_LICENSED_SCORECARD_WATCH_V2_ENABLED=NO'));
});

test('owner-field Development cannot silently disable the normal authorized course acquisition flow', () => {
  for (const inherited of [{}, { SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT: 'disabled' }, { SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3: 'disabled' }]) {
    const env = prepareOwnerFieldTestEnvironment(envText, inherited);
    assert.equal(env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT, 'false');
    assert.equal(env.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED, 'false');
  }
});

test('owner archive forcibly overrides a stale licensed Watch enable flag from local env or inherited process config', () => {
  const staleFile = `${envText}\nEXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED="true"`;
  const env = prepareOwnerFieldTestEnvironment(staleFile, { EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED: 'true' });
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED, 'false');
});

test('owner Release archive forces provider delivery and synthetic setup controls off', () => {
  const staleFile = `${envText}\nEXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP="true"\nEXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP="true"`;
  const env = prepareOwnerFieldTestEnvironment(staleFile, {
    EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP: 'true',
    EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP: 'true',
  });
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP, 'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP, 'false');
});

test('legacy V3/profile environment cannot change Build 140 V2 member acquisition configuration', () => {
  const disabled = prepareOwnerFieldTestEnvironment(`${envText}\nEXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED="true"`, { EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED: 'true' });
  assert.equal(disabled.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED, 'false');
  assert.equal(disabled.SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3_ENABLED, 'NO');
  const enabled = prepareOwnerFieldTestEnvironment(envText, { SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3: 'disabled' });
  assert.equal(enabled.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED, 'false');
  assert.equal(enabled.SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3_ENABLED, 'NO');
  assert.equal(enabled.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT, 'false');
});

test('Build 140 archive rejects an incomplete V2 acquisition or direct paired-Watch bundle',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'soulgolf-v2-build-gate-'));
  try{
    const bundle=path.join(dir,'main.jsbundle');
    // Hermes may inline callback names; the V2 wire-schema is in native code.
    const javascript=['memberCourseV2Acquire','memberCourseV2Open','memberCourseV2Store','memberCourseV2SendWatch'];
    const phone=['paired-device-direct-volatile','phoneCacheReopened','course-projection-source-mismatch','paired-watch-unreachable','soulgolf.member-course-watch-v2-challenge'];
    const watch=['soulgolf.member-course-watch.v2','paired-device-direct-volatile','phoneCacheReopened','watchPersistence','serverPersistence','noAITransfer','memberCourseV2Challenge'];
    fs.writeFileSync(bundle,javascript.join(' '));
    const verified=verifyMemberCourseV2Artifacts(bundle,phone,watch);
    assert.equal(verified.courseFactsPersistentOnWatch,false);
    assert.throws(()=>verifyMemberCourseV2Artifacts(bundle,phone.filter(value=>value!=='paired-watch-unreachable'),watch),/missing authenticated V2 paired-Watch contract markers/);
    assert.throws(()=>verifyMemberCourseV2Artifacts(bundle,phone,watch.filter(value=>value!=='watchPersistence')),/missing authenticated V2 paired-Watch contract markers/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('archive pin check accepts only the exact approved V2 signer and V3 bundle gate marker', () => {
  const pin = parseApprovedDevelopmentSignerPin(pinText);
  const info = { SoulGolfCacheAccessSignerEnvironment: 'development-owner-field-test', SoulGolfCacheAccessSignerPins: [pin] };
  assert.equal(verifyOwnerFieldV2SignerPin(info, pin), true);
  assert.throws(() => verifyOwnerFieldV2SignerPin({ ...info, SoulGolfCacheAccessSignerPins: [{ ...pin, keyId: '0'.repeat(64) }] }, pin), /exactly the approved Development V2 cache signer pin/);
  assert.throws(() => verifyOwnerFieldV2SignerPin({ ...info, SoulGolfCacheAccessSignerPins: [...info.SoulGolfCacheAccessSignerPins, pin] }, pin), /exactly the approved Development V2 cache signer pin/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulgolf-v3-build-gate-'));
  try {
    const bundle = path.join(dir, 'main.jsbundle');
    fs.writeFileSync(bundle, 'soulgolf.scorecard-watch.authorization.v3 soulgolf.direct-cache-watch-v3.owner-development-enabled');
    assert.equal(verifyOwnerFieldDirectCacheWatchBundle(bundle, true), true);
    assert.throws(() => verifyOwnerFieldDirectCacheWatchBundle(bundle, false), /V3 enabled marker while the explicit Development V3 gate is off/);
    fs.writeFileSync(bundle, 'memberCourseV2Acquire memberCourseV2SendWatch');
    assert.equal(verifyOwnerFieldDirectCacheWatchBundle(bundle, false), true, 'V2 delivery does not require tree-shaken legacy V3 protocol markers');
    fs.writeFileSync(bundle, 'memberCourseV2Acquire soulgolf.direct-cache-watch-v3.owner-development-enabled');
    assert.throws(() => verifyOwnerFieldDirectCacheWatchBundle(bundle, false), /V3 enabled marker while the explicit Development V3 gate is off/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('meal recognition generated config and Hermes bundle verify the selected marker alongside native gate metadata', () => {
  assert.equal(verifyOwnerFieldMealRecognitionGate({ SoulFuelMealRecognitionOwnerFieldGate: 'development-enabled' }, true), true);
  assert.equal(verifyOwnerFieldMealRecognitionGate({ SoulFuelMealRecognitionOwnerFieldGate: 'disabled' }, false), true);
  assert.throws(() => verifyOwnerFieldMealRecognitionGate({ SoulFuelMealRecognitionOwnerFieldGate: 'disabled' }, true), /does not match the explicit owner-field Development build configuration/);
  assert.throws(() => verifyOwnerFieldMealRecognitionGate({}, false), /does not match the explicit owner-field Development build configuration/);
  assert.match(renderMealRecognitionBuildConfig(true), /"enabled": true/);
  assert.match(renderMealRecognitionBuildConfig(true), new RegExp(MEAL_RECOGNITION_BUNDLE_MARKER.enabled.replaceAll('.', '\\.')));
  assert.match(renderMealRecognitionBuildConfig(false), new RegExp(MEAL_RECOGNITION_BUNDLE_MARKER.disabled.replaceAll('.', '\\.')));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulfuel-hermes-gate-'));
  try {
    const bundle = path.join(dir, 'main.jsbundle');
    fs.writeFileSync(bundle, `active config ${MEAL_RECOGNITION_BUNDLE_MARKER.enabled}`);
    assert.equal(verifyOwnerFieldMealRecognitionBundle(bundle, true).marker, MEAL_RECOGNITION_BUNDLE_MARKER.enabled);
    assert.throws(() => verifyOwnerFieldMealRecognitionBundle(bundle, false), /exact effective meal-recognition configuration/);
    fs.writeFileSync(bundle, `active config ${MEAL_RECOGNITION_BUNDLE_MARKER.disabled}`);
    assert.equal(verifyOwnerFieldMealRecognitionBundle(bundle, false).marker, MEAL_RECOGNITION_BUNDLE_MARKER.disabled);
    assert.throws(() => verifyOwnerFieldMealRecognitionBundle(bundle, true), /exact effective meal-recognition configuration/);
    fs.writeFileSync(bundle, `both ${MEAL_RECOGNITION_BUNDLE_MARKER.enabled} ${MEAL_RECOGNITION_BUNDLE_MARKER.disabled}`);
    assert.equal(verifyOwnerFieldMealRecognitionBundle(bundle, true).marker, MEAL_RECOGNITION_BUNDLE_MARKER.enabled,
      'Hermes retains the opposite-state validator literal; the independently signed Info.plist gate check establishes the selected state');
    assert.equal(verifyOwnerFieldMealRecognitionBundle(bundle, false).marker, MEAL_RECOGNITION_BUNDLE_MARKER.disabled);
    fs.writeFileSync(bundle, `only ${MEAL_RECOGNITION_BUNDLE_MARKER.disabled}`);
    assert.throws(() => verifyOwnerFieldMealRecognitionBundle(bundle, true), /exact effective meal-recognition configuration/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('actual Hermes runtime must include the member meal workflow and cannot retain the disabled screen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulfuel-hermes-runtime-'));
  try {
    const bundle = path.join(dir, 'main.jsbundle');
    const markers = [
      'Analyze meal photo', 'I agree to send this meal photo to OpenAI', 'soulfuel-meal-recognition',
      'The authenticated service controls the daily photo allowance.', 'photo scans remain',
      'No photo scans remain today', 'PHOTO', 'ESTIMATE', 'Ingredients', 'Tap a row to edit', 'Edit ingredient',
      'No result is selected automatically', 'Save Meal', 'Read Nutrition Facts', 'Save label food', 'nutrition_label',
      'Manual entries, meal corrections and portion edits are unlimited',
    ];
    fs.writeFileSync(bundle, Buffer.from(markers.join('|')));
    assert.equal(verifyOwnerFieldMealRecognitionRuntimeBundle(bundle).clientBuildGate, 'none; service authentication and server policy are authoritative');
    fs.writeFileSync(bundle, Buffer.from(`${markers.join('|')}|AI recognition is not enabled in this Development build`));
    assert.throws(() => verifyOwnerFieldMealRecognitionRuntimeBundle(bundle), /disabled Development recognition experience/);
    fs.writeFileSync(bundle, Buffer.from('only Analyze meal photo'));
    assert.throws(() => verifyOwnerFieldMealRecognitionRuntimeBundle(bundle), /missing required member workflow markers/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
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

test('Development Release archive uses approved signer, authenticated V2 member acquisition, and Build 151 metadata', () => {
  const pin = parseApprovedDevelopmentSignerPin(pinText);
  assert.equal(pin.keyId, APPROVED_DEV_SIGNER_KEY_ID);
  const archiveArgs = ['-configuration', 'Release', '-scheme', 'mobileapp', '-destination', 'generic/platform=iOS', 'archive'];
  const settings = ownerFieldArchiveBuildSettings('xcodebuild', archiveArgs, pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit);
  assert.ok(settings.includes('SOULGOLF_CACHE_SIGNER_ENV=development-owner-field-test'));
  assert.ok(settings.includes('SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) SOULGOLF_OWNER_FIELD_TEST'));
  assert.ok(settings.some(value => value.startsWith('SOULGOLF_CACHE_SIGNER_PUBLIC_KEY_X963=')));
  assert.ok(settings.includes(`SOULGOLF_DEVELOPMENT_PROJECT_REF=${DEV_PROJECT_REF}`));
  assert.ok(settings.includes(`SOULGOLF_FIELD_OWNER_UUID=${valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID}`));
  assert.ok(settings.includes('GCC_PREPROCESSOR_DEFINITIONS=$(inherited) SOULGOLF_OWNER_FIELD_TEST=1'));
  assert.ok(settings.includes(`SOULGOLF_NATIVE_INTEGRATION_COMMIT=${sourceCommit}`));
  assert.ok(settings.includes(`NODE_BINARY=${process.execPath}`), 'Release bundling receives the Node runtime used by the archive wrapper');
  assert.ok(settings.includes('SOULGOLF_DERIVED_WATCH_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_LICENSED_SCORECARD_WATCH_V2_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_DIRECT_CACHE_WATCH_V3_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_PROFILE_RENEWAL_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED=NO'));
  assert.ok(settings.includes('SOULFUEL_MEAL_RECOGNITION_GATE=development-enabled'));
  assert.ok(settings.includes(`CURRENT_PROJECT_VERSION=${OWNER_FIELD_BUILD_NUMBER}`));
  assert.equal(OWNER_FIELD_BUILD_NUMBER, 151);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'mobileapp', '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /without forcing an SDK/);
  const mealEnabledEnv = prepareOwnerFieldTestEnvironment(envText);
  assert.equal(mealEnabledEnv.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED, 'true');
  const combinedEnabledEnv = prepareOwnerFieldTestEnvironment(envText, { SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3: 'enabled' });
  assert.equal(combinedEnabledEnv.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED, 'false');
  assert.equal(combinedEnabledEnv.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED, 'true');
  const mealEnabledSettings = ownerFieldArchiveBuildSettings('xcodebuild', archiveArgs, pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit, { memberCourseV2Enabled: true, mealRecognitionEnabled: true });
  assert.ok(mealEnabledSettings.includes('SOULFUEL_MEAL_RECOGNITION_GATE=development-enabled'));
  assert.ok(mealEnabledSettings.includes('SOULGOLF_DIRECT_CACHE_WATCH_V3_ENABLED=NO'), 'V2 paired delivery remains independent from the legacy V3 switch');
  assert.equal(settings.some(value => value.includes('DerivedWatchEnabled=YES')), false);
  assert.ok(mealEnabledSettings.includes('SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED=NO'));
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', archiveArgs, pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit, { memberCourseV2Enabled: false }), /require authenticated SoulGolf V2/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', archiveArgs, pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit, { mealRecognitionEnabled: false }), /require authenticated SoulGolf V2/);
  assert.equal(verifyDirectCacheWatchV3Gate(target => target === 'iPhone' ? 'NO' : 'NO', false), true);
  assert.throws(() => verifyDirectCacheWatchV3Gate(target => target === 'iPhone' ? 'NO' : 'YES', false), /archived Watch target/);
  assert.throws(() => verifyDirectCacheWatchV3Gate(() => 'YES', false), /archived iPhone target/);
});

test('owner-field Release native course acquisition uses Session 5 mobile route and is not compiled out of Release',()=>{
  const source=fs.readFileSync(new URL('../native/SoulGolfMemberCourses.swift',import.meta.url),'utf8');
  assert.match(source,/#if \(DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST\) && canImport\(UIKit\)/);
  assert.match(source,/mode=="status" \? "\/session5\/course-detail-status":"\/course-once"/);
  assert.match(source,/body:\["publicId":id,"requestId":"owner-course-"\+UUID\(\)\.uuidString\]/);
  assert.doesNotMatch(source,/"\/session5\/course-detail-once"/);
});

test('Build 140 V2 course selection does not require legacy first-time device enrollment',()=>{
  const env=prepareOwnerFieldTestEnvironment(envText);
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED,'false');
  assert.equal(env.EXPO_PUBLIC_SOULGOLF_PROFILE_RENEWAL_ENABLED,'false');
  const settings=ownerFieldArchiveBuildSettings('xcodebuild',['-configuration','Release','-scheme','mobileapp','-destination','generic/platform=iOS','archive'],pinText,valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID,sourceCommit);
  assert.ok(settings.includes('SOULGOLF_DEVICE_ENROLLMENT_V3_ENABLED=NO'));
  assert.ok(settings.includes('SOULGOLF_PROFILE_RENEWAL_ENABLED=NO'));
});

test('Build 92 first-time enrollment omits optional client identity but keeps strict server trust and stage-specific native errors',()=>{
  const native=fs.readFileSync(new URL('../native/SoulGolfDeviceEnrollmentV3.swift',import.meta.url),'utf8');
  const provisioning=fs.readFileSync(new URL('../native/SoulGolfGPSProvisioning.swift',import.meta.url),'utf8');
  const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
  assert.match(native,/case NSURLAuthenticationMethodClientCertificate:[\s\S]*completionHandler\(\.useCredential,nil\)/);
  assert.match(native,/case NSURLAuthenticationMethodServerTrust:[\s\S]*SecTrustEvaluateWithError\(trust,&trustError\)/);
  assert.match(native,/SecTrustEvaluateWithError\(trust,&trustError\),let leaf/);
  assert.match(native,/enrollment_tls_server_trust/);
  assert.match(native,/enrollment_challenge_transport/);
  assert.match(native,/enrollment_commit_transport/);
  assert.match(native,/SoulGolfEnrollmentNativeError\.wrap\(error,operation:currentOperation,httpStatus:responseHTTPStatus\)/);
  assert.match(provisioning,/enrollment_key_generation/);
  assert.match(provisioning,/enrollment_csr_creation/);
  assert.match(provisioning,/enrollment_certificate_import/);
  assert.match(provisioning,/enrollment_profile_persistence/);
  assert.match(bridge,/SoulGolfEnrollmentNativeError\.wrap\(enrollmentError,operation:"enrollment_native_preparation"\)/);
});

test('revoked-enrollment recovery is server-authorized, exact-identity-bound, resumable, and invisible in member UI',()=>{
  const provisioning=fs.readFileSync(new URL('../native/SoulGolfGPSProvisioning.swift',import.meta.url),'utf8');
  const module=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
  const screen=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
  const method=provisioning.slice(provisioning.indexOf('func resetServerRevokedDevelopmentEnrollment'),provisioning.indexOf('func resumePendingRevokedEnrollmentRecovery'));
  const cleanup=provisioning.slice(provisioning.indexOf('func resetRevokedDevelopmentEnrollment'),provisioning.indexOf('    func hasEnrollmentProfile'));
  const ensure=module.slice(module.indexOf('func deviceCacheEnsureEnrollmentProfile'),module.indexOf('func deviceCacheVerifyWatchV3Challenge'));
  const transport=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
  const migration=transport.slice(transport.indexOf('func migrateEndpointProfile'),transport.indexOf('private func profileStoreData'));
  assert.match(method,/#if !SOULGOLF_OWNER_FIELD_TEST \|\| targetEnvironment\(simulator\)/);
  for(const field of ['isIssuerRevocation(status:httpStatus,code:serverCode,project:project,member:member)','enrollmentRecoveryService','clientCertificateSHA256']) assert.ok(method.includes(field),`server reset validates ${field}`);
  for(const field of ['profile["enrollmentId"]','profile["installationScope"]','profile["publicKeyX963SHA256"]','profile["clientCertificateSHA256"]','kSecAttrTokenID','enrollmentV3PendingService']) assert.ok(cleanup.includes(field),`cleanup validates ${field}`);
  assert.doesNotMatch(cleanup,/deviceCache\.clear|SoulGolfPairedWatch\.clear|logout|courseCache/i);
  assert.match(cleanup,/profileStatus == errSecSuccess[\s\S]*?SecItemDelete\(profileDeleteQuery/,'profile deletion is last after scoped key/certificate cleanup');
  assert.match(ensure,/resumePendingRevokedEnrollmentRecovery[\s\S]*?enrollFresh\(\)/);
  assert.match(ensure,/failure\.httpStatus==410 && failure\.serverCode=="DEVICE_ENROLLMENT_REVOKED"/);
  assert.match(transport,/schemaVersion.*soulgolf\.gps\.endpoint-profile-renewal\.v1\.error\.v1[\s\S]*?DEVICE_ENROLLMENT_REVOKED[\s\S]*?providerRequests[\s\S]*?paidRequestsAuthorized/);
  assert.match(migration,/allowInvalidProfileForRevocationProbe:true/,'an invalid stored envelope can reach the authenticated issuer for exact revoked-row classification');
  assert.match(migration,/prepare_revocation_probe[\s\S]*?transport\.migrate\(signedProfile:/i,'the signed bytes are forwarded unchanged; local cleanup requires exact server revocation');
  assert.doesNotMatch(migration,/verify_existing_signed_profile[\s\S]*?transport\.migrate/,'local envelope signature failure cannot hide an exact revoked server row');
  assert.doesNotMatch(migration,/if profile\["origin"\].*?completion\(\.success\(\(\)\)\);return/s,'a cached stable origin cannot bypass the server status/revocation check');
  assert.doesNotMatch(module.slice(module.indexOf('func deviceCacheMigrateEnrollmentProfile'),module.indexOf('func deviceCacheEnsureEnrollmentProfile')),/SoulGolfFieldOwnerUUID|member==owner/,'normal authenticated Development customers use the same migration/recovery path');
  assert.match(transport,/exact peer identity is revoked/,'profile signature is not required before querying the authenticated issuer');
  assert.match(provisioning,/installation == "GPS-" \+ String\(publicKeySHA256\.prefix\(32\)\)/,'a resumable journal is bound to the exact prior installation/key tuple');
  assert.doesNotMatch(provisioning.slice(provisioning.indexOf('func resumePendingRevokedEnrollmentRecovery'),provisioning.indexOf('func resetRevokedDevelopmentEnrollment')),/SoulGolfGPSV2\.signed/,'recovery after interrupted cleanup is bound by the protected journal and exact identity hashes');
  assert.doesNotMatch(screen,/OwnerFieldEnrollmentReset|deviceCacheResetDevelopmentEnrollment|serverRevocationConfirmed/);
  assert.match(screen,/deviceCacheEnsureEnrollmentProfile/,'normal authenticated Resume enters recovery; no separate technical reset control');
});

test('normal Resume uses authenticated ensure-profile bridge and separates first-time enrollment from existing-profile renewal',()=>{
  const screen=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
  const provisioning=fs.readFileSync(new URL('../native/SoulGolfGPSProvisioning.swift',import.meta.url),'utf8');
  const module=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
  const enrollment=fs.readFileSync(new URL('../native/SoulGolfDeviceEnrollmentV3.swift',import.meta.url),'utf8');
  assert.match(screen,/deviceCacheEnsureEnrollmentProfile/);
  assert.match(screen,/\['verified','enrolled'\]/);
  assert.match(provisioning,/hasEnrollmentProfile\(member:member,project:project\)/);
  assert.match(module,/enrollFirstTime\(member:member,project:"rhkaerduobytsmezllpe",accessToken:token\)/);
  assert.match(module,/deviceCache\.migrateEndpointProfile\(member:member,token:token\)/);
  assert.match(enrollment,/static let path = "\/device\/enrollment-v3"/);
  assert.match(enrollment,/device-enrollment-v3\.challenge\.v1/);
  assert.match(enrollment,/device-enrollment-v3\.device-proof\.v1/);
  assert.match(enrollment,/certificateExpiresAt/);
  assert.match(enrollment,/let proofVerifier\s*=\s*SecKeyCopyPublicKey\(privateKey\)[\s\S]*?SecKeyVerifySignature\(proofVerifier/);
  assert.doesNotMatch(enrollment,/SecKeyVerifySignature\(privateKey/,'persisted proof recovery must verify with the matching public key');
  assert.match(enrollment,/certExpiry <= enrollmentExpiry/);
  assert.match(enrollment,/device-enrollment-v3\.pending\.v1/);
  const firstTime=provisioning.slice(provisioning.indexOf('func enrollFirstTime'),provisioning.indexOf('private func pendingOrNil'));
  assert.doesNotMatch(firstTime,/directV3|watchConnectivity|course-once|STRACKA/i,'enrollment must not depend on course or Watch state or make provider calls');
});

test('Owner-field build retains native V3 snapshot canonicalization without changing cache binding',()=>{
  const root=new URL('..',import.meta.url);
  const pathTo=(value)=>new URL(value,root).pathname;
  const result=verifyOwnerFieldNativeCourseIdBinding(pathTo('native/SoulGolfDirectCacheWatchV3.swift'),pathTo('ios/mobileapp.xcodeproj/project.pbxproj'));
  assert.deepEqual(result,{typedCacheJSONMatched:true,V3WireIDsCanonicalStrings:true,explicitNineHolePairSupported:true,includedInIOSBuild:true});
});

test('Build 78 archive requires separated local validation and exact pairing, cache-unit, and pair-selection corrections',()=>{
  const root=new URL('..',import.meta.url);
  const pathTo=(value)=>new URL(value,root).pathname;
  const result=verifyOwnerFieldV3SnapshotCorrections(
    pathTo('native/SoulGolfV3PairingReadiness.swift'),
    pathTo('native/SoulGolfStonyYardReview.swift'),
    pathTo('native/SoulGolfPairedWatch.swift'),
    pathTo('native/SoulGolfDeviceCacheAccess.swift'),
    pathTo('native/SoulGolfDirectCacheWatchV3.swift'),
    pathTo('ios/mobileapp/SoulGolfTransientModule.swift'),
    pathTo('ios/mobileapp.xcodeproj/project.pbxproj'),
    'GOLF_WATCH_V3_SNAPSHOT_SOURCE_UNIT_EVIDENCE GOLF_WATCH_V3_PAIRING_PROOF_STALE GOLF_WATCH_V3_PAIRING_WATCH_UNREACHABLE',
  );
  assert.equal(result.precisePairingReadinessCategories,true);
  assert.equal(result.localSnapshotIndependentOfPairing,true);
  assert.equal(result.deliveryPairingReadinessRequired,true);
  assert.equal(result.deliveryPairingProofRetry,true);
  assert.equal(result.snapshotDiagnosticHasNoPairingRetry,true);
  assert.equal(result.ownerReviewedCacheUnitEvidence,'OWNER-STONY-TEE-YARDS-20261119-2028');
  assert.equal(result.originalNormalizedCacheBytesUnchanged,true);
  assert.throws(()=>verifyOwnerFieldV3SnapshotCorrections(
    pathTo('native/SoulGolfV3PairingReadiness.swift'),
    pathTo('native/SoulGolfStonyYardReview.swift'),
    pathTo('native/SoulGolfPairedWatch.swift'),
    pathTo('native/SoulGolfDeviceCacheAccess.swift'),
    pathTo('native/SoulGolfDirectCacheWatchV3.swift'),
    pathTo('ios/mobileapp/SoulGolfTransientModule.swift'),
    pathTo('ios/mobileapp.xcodeproj/project.pbxproj'),
    'missing codes',
  ),/iPhone binary is missing/);
});

test('Owner-field archive postflight requires owner-only native snapshot rejection categories in Hermes and iPhone binary',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'soulgolf-snapshot-diagnostics-'));
  try{
    const bundle=path.join(dir,'main.jsbundle');
    fs.writeFileSync(bundle,[
      'nativeSnapshotFailureDiagnostic','snapshot_encrypted_cache_or_signed_access',
      'snapshot_cache_access_rejected','snapshot_cache_access_suspended','snapshot_cache_expired',
      'snapshot_trusted_clock','snapshot_source_evidence','snapshot_hole_identity','snapshot_course_facts',
      'snapshot_selection_requested_identity_invalid','snapshot_selection_tee_card_missing',
      'Owner V3 request diagnostics','Refresh Watch authorization diagnostics','Validate Course Snapshot',
      'Local encrypted-cache validation only.','not-present-in-cache','course_selection_started',
      'native_bridge_availability_checked','profile_state_check_started','enrollment_initiation_started',
      'native_tls_challenge','native_http_dispatch_started','native_http_response','native_transport_failed',
    ].join('\n'));
    const binary=[
      'GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_REJECTED','GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_SUSPENDED',
      'GOLF_WATCH_V3_SNAPSHOT_CACHE_EXPIRED','GOLF_WATCH_V3_SNAPSHOT_TRUSTED_CLOCK',
      'GOLF_WATCH_V3_SNAPSHOT_SOURCE_EVIDENCE','GOLF_WATCH_V3_SNAPSHOT_HOLE_IDENTITY',
      'GOLF_WATCH_V3_SNAPSHOT_COURSE_FACTS','GOLF_WATCH_V3_SNAPSHOT_ENCODING',
      'selection_requested_identity_invalid','selection_cache_selection_missing',
      'selection_cache_identity_mismatch','selection_cache_tee_pair_mismatch',
      'selection_tee_card_table_invalid','selection_tee_card_missing',
      'selection_tee_card_ambiguous','selection_tee_card_identity_mismatch',
      'selection_tee_card_hole_count_invalid','selection_tee_pair_incomplete',
      'selection_tee_pair_identity_mismatch','selection_tee_pair_card_invalid',
      'selection_tee_pair_hole_association_invalid','course_selection_started',
      'native_bridge_availability_checked','profile_state_check_started','enrollment_initiation_started',
      'native_tls_challenge','native_tls_verified','native_tls_rejected','native_http_dispatch_started',
      'native_http_response','native_http_rejected','native_transport_failed',
      'deviceCacheWatchV3ValidateSnapshot:','GOLF_WATCH_V3_SNAPSHOT_DEVELOPMENT_CONFIGURATION',
    ];
    const result=verifyNativeSnapshotDiagnosticArtifacts(bundle,binary);
    assert.equal(result.embedded,true);
    assert.equal(result.productionAndExternalTestFlight,'unavailable');
    assert.equal(result.snapshotOnlyValidation,true);
    assert.throws(()=>verifyNativeSnapshotDiagnosticArtifacts(bundle,binary.slice(1)),/native executable is missing/);
    fs.writeFileSync(bundle,'incomplete');
    assert.throws(()=>verifyNativeSnapshotDiagnosticArtifacts(bundle,binary),/Hermes bundle is missing/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
  const buildTool=fs.readFileSync(new URL('../tools/owner-field-test-build-env.mjs',import.meta.url),'utf8');
  assert.match(buildTool,/maxBuffer:\s*16\s*\*\s*1024\s*\*\s*1024/,'native executable string verification handles the complete signed binary');
});

test('archive postflight rejects licensed Watch transfer enabled in either app target', () => {
  assert.equal(verifyLicensedWatchTransferDisabled(target => target === 'iPhone' ? 'NO' : 'false'), true);
  assert.throws(() => verifyLicensedWatchTransferDisabled(target => target === 'iPhone' ? 'true' : 'NO'), /unexpectedly enables licensed Watch transfer in the iPhone target/);
  assert.throws(() => verifyLicensedWatchTransferDisabled(target => target === 'Watch' ? 'YES' : 'NO'), /unexpectedly enables licensed Watch transfer in the Watch target/);
});

test('archive postflight requires automatic phone delivery and Watch ACK/expiry logic in compiled artifacts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulgolf-auto-delivery-'));
  try {
    const bundle = path.join(dir, 'main.jsbundle');
    fs.writeFileSync(bundle, [
      'soulgolf.scorecard-watch.authorization.v3',
      'soulgolf.direct-cache-watch-v3.owner-development-enabled',
      'Course access could not be confirmed.',
      'Course is ready on your Watch.',
      'Watch could not receive the course after a few attempts.',
      'coordinator_resume_requested',
    ].join('\n'));
    const watch = 'soulgolf.watch.scorecard.v3.ack Authorized course access expired; temporary course facts cleared.';
    assert.equal(verifyAutomaticWatchDeliveryArtifacts(bundle, watch).watchMarkers.length, 2);
    assert.throws(() => verifyAutomaticWatchDeliveryArtifacts(bundle, 'ack absent'), /V3 metadata ACK/);
    fs.writeFileSync(bundle, 'no automatic watch status');
    assert.throws(() => verifyAutomaticWatchDeliveryArtifacts(bundle, watch), /automatic Watch authorization/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('owner-field postflight requires phone round recovery and synthetic-only Watch continuity artifacts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulgolf-watch-continuity-'));
  try {
    const bundle = path.join(dir, 'main.jsbundle');
    fs.writeFileSync(bundle, ['round_state_restore_started','round_state_restored','round_intent_armed','phone_not_foregrounded','coordinator_resume_requested','eligible_member_course_round_selected'].join('\n'));
    const watch = ['com.soulanova.golf.watch.synthetic-scorecard.v1','soulgolf.synthetic-scorecard-continuity.v1','syntheticScorecardVaultID','Authorized course access expired; temporary course facts cleared.'].join(' ');
    const result = verifyWatchRoundRecoveryAndContinuityArtifacts(bundle, watch);
    assert.equal(result.phoneMarkers.length, 6);
    fs.writeFileSync(bundle, ['round_state_restore_started','round_state_restored','round_intent_armed','phone_not_foregrounded','coordinator_resume_requested'].join('\n'));
    assert.throws(() => verifyWatchRoundRecoveryAndContinuityArtifacts(bundle, watch), /eligible_member_course_round_selected/);
    assert.equal(result.watchMarkers.length, 4);
    fs.writeFileSync(bundle, ['round_state_restore_started','round_state_restored','round_intent_armed','phone_not_foregrounded','coordinator_resume_requested','eligible_member_course_round_selected'].join('\n'));
    assert.throws(() => verifyWatchRoundRecoveryAndContinuityArtifacts(bundle, 'licensed marker only'), /synthetic-only continuity/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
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
  assert.throws(() => verifyOwnerFieldSupabaseBundle(bundlePath, valid), /EXPO_PUBLIC_SOULGOLF_GATEWAY_ORIGIN/);
  fs.writeFileSync(bundlePath, `bundle:${DEV_SUPABASE_URL}:${key}:${DEV_GOLF_GATEWAY_ORIGIN}`);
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

test('archive postflight requires the owner Watch readiness diagnostic labels in the embedded Hermes bundle', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulanova-owner-readiness-'));
  const bundlePath = path.join(dir, 'main.jsbundle');
  fs.writeFileSync(bundlePath, 'Refresh Readiness · Course: · Tee: · Active / incomplete: · Pending score events: · Server revision valid: · READY · NOT READY');
  assert.equal(verifyOwnerFieldRoundReadinessDiagnosticBundle(bundlePath).embedded, true);
  fs.writeFileSync(bundlePath, 'Refresh Readiness · NOT READY');
  assert.throws(() => verifyOwnerFieldRoundReadinessDiagnosticBundle(bundlePath), /missing the owner-only round-readiness diagnostic UI/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Development signer settings reject wrong key, malformed public point, and non-archive or non-Release commands', () => {
  assert.throws(() => parseApprovedDevelopmentSignerPin(pinText.replace(APPROVED_DEV_SIGNER_KEY_ID, '0'.repeat(64))), /does not match/);
  assert.throws(() => parseApprovedDevelopmentSignerPin(pinText.replace('BC9rzVg+T0RYidzJ7HbXSa+dR/F1TVez8tAtPeHHedNj+za6qQ5/YJ7P68awsHc3KqvCVavWWXFH9SZRorJTwow=', 'AQ==')), /65-byte/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'mobileapp', 'build'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /only for an explicit mobileapp Xcode Release archive/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Debug', '-scheme', 'mobileapp', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /only for an explicit mobileapp Xcode Release archive/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', ['-configuration', 'Release', '-scheme', 'other-app', 'archive'], pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit), /only for an explicit mobileapp Xcode Release archive/);
  const archiveArgs = ['-configuration', 'Release', '-scheme', 'mobileapp', '-destination', 'generic/platform=iOS', 'archive'];
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', archiveArgs, pinText, 'not-a-uuid', sourceCommit), /verified Development owner UUID/);
  assert.throws(() => ownerFieldArchiveBuildSettings('xcodebuild', archiveArgs, pinText, valid.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID), /exact reviewed 40-character source commit/);
});

test('signed Development Maps postflight requires the exact key without exposing it', () => {
  const expected = 'AIza' + 'A'.repeat(35);
  const different = 'AIza' + 'B'.repeat(35);
  assert.doesNotThrow(() => verifyOwnerFieldGoogleMapsKey({SoulGolfGoogleMapsAPIKey: expected}, expected));
  for (const actual of [undefined, '', different, '$(SOULGOLF_GOOGLE_MAPS_IOS_KEY)']) {
    assert.throws(() => verifyOwnerFieldGoogleMapsKey({SoulGolfGoogleMapsAPIKey: actual}, expected),
      error => /does not contain the expected restricted Google Maps key/.test(error.message) &&
        !error.message.includes(expected) && !error.message.includes(different));
  }
});
