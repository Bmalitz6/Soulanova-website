import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('SoulGolf Watch navigation and permitted round reception are included only in owner-field or Debug builds', () => {
  const view = read('watchos/SoulWalkWatchView.swift');
  const connectivity = read('watchos/SoulWalkWatchConnectivity.swift');
  const scoreView = read('watchos/SoulGolfVerifiedRoundScreen.swift');
  const ownerBuild = read('mobile-app/tools/owner-field-test-build-env.mjs');
  const phoneNative = read('mobile-app/ios/mobileapp/SoulGolfTransientModule.swift');
  const phoneHost = read('mobile-app/soulgolf/SoulGolfHostScreen.tsx');
  const sender = read('mobile-app/soulgolf/permittedWatchRound.ts');
  const exporter = read('mobile-app/soulgolf/OwnerDeviceMetadataExport.tsx');
  const appInfo = read('mobile-app/ios/mobileapp/Info.plist');

  assert.equal((view.match(/#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST/g) ?? []).length, 4,
    'Release landing, active-walk Golf entry, ready-screen mode selector, and owner diagnostics use the owner-field gate');
  assert.match(connectivity, /#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST\s+if \["golf-round-v1","golf-permitted-round-v1"\]/,
    'the existing validated permitted-round receiver is compiled into owner-field Release');
  assert.match(view, /SoulGolfVerifiedRoundScreen\(hole: hole, memberScope: memberScope/,
    'scoring continues to require the existing authenticated derived hole and member binding');
  assert.match(scoreView, /roundAvailable:true,hole:hole\.holeNumber,par:hole\.par[\s\S]*saveAndNext:save/,
    'the existing score form is bound to the verified course/hole and does not require par');
  assert.match(scoreView, /Text\("Verified green distances unavailable"\)/,
    'missing yardages remain unavailable while verified hole scoring is available');
  assert.match(connectivity, /SoulGolfDerivedWatchReceiver\.shared\.receive\(packetData:state\.bytes,session:session\)/,
    'course and selected-hole synchronization stays on the existing verified Watch transfer');
  assert.match(ownerBuild, /SWIFT_ACTIVE_COMPILATION_CONDITIONS=\$\(inherited\) SOULGOLF_OWNER_FIELD_TEST/,
    'the Release owner-field archive opts in through the explicit archive wrapper');
  assert.match(ownerBuild, /only for an explicit mobileapp Xcode Release archive/,
    'the flag cannot be injected by the normal non-archive wrapper path');
  assert.match(phoneNative, /@objc func deviceCacheWatchBinding[\s\S]{0,180}#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST/,
    'native device binding challenge method is compiled into owner-field Release only');
  assert.match(phoneNative, /@objc func deviceCacheSendWatch[\s\S]{0,180}#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST/,
    'native signed Watch sender is compiled into owner-field Release only');
  assert.match(phoneNative, /#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST\s+private func sendWatchPacket/,
    'verified packet transfer is compiled into owner-field Release only');
  assert.match(phoneNative, /Bundle\.main\.object\(forInfoDictionaryKey:"SoulGolfDerivedWatchEnabled"\) as\? String == "YES"/,
    'native delivery still requires the explicit owner-field Info.plist capability gate');
  assert.match(ownerBuild, /SOULGOLF_DERIVED_WATCH_ENABLED=NO/,
    'the archive explicitly leaves V2 Watch delivery closed until a compatible pinned contract exists');
  assert.match(ownerBuild, /SOULGOLF_NATIVE_INTEGRATION_COMMIT=\$\{nativeCommit\}/);
  assert.match(ownerBuild, /OWNER_FIELD_BUILD_NUMBER = [1-9]\d*/);
  assert.match(ownerBuild, /CURRENT_PROJECT_VERSION=\$\{OWNER_FIELD_BUILD_NUMBER\}/);
  assert.match(appInfo, /<key>SoulGolfDerivedWatchEnabled<\/key>\s*<string>\$\(SOULGOLF_DERIVED_WATCH_ENABLED\)<\/string>/);
  assert.match(appInfo, /<key>SoulGolfNativeIntegrationCommit<\/key>\s*<string>\$\(SOULGOLF_NATIVE_INTEGRATION_COMMIT\)<\/string>/);
  assert.match(phoneHost, /if\(!active\.serverReady\|\|!Number\.isSafeInteger\(active\.serverRevision\)\|\|!runtimeNow\?\.auth\.isCurrent\(\)\)/,
    'real Stony Ford delivery requires a persisted, account-synced member round and revision');
  assert.match(phoneHost, /if\(!ownerFieldTestEnabled\)[\s\S]*?deviceCacheValidateAuthorizedSnapshot[\s\S]*?cache_snapshot_verified[\s\S]*?if\(process\.env\.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED!=='true'\)/,
    'local encrypted-cache validation runs before the independent licensed Watch delivery gate');
  assert.match(phoneHost,/direct-cache-v3-disabled/,'disabled V3 delivery returns its existing fail-closed status');
  assert.match(phoneHost, /prepareDirectCacheWatchV3\(input,\{onStage:/,
    'the active Stony Ford round enters the signed V3 direct-cache coordinator without a Development preview receipt');
  assert.match(phoneHost, /sendPreparedDirectCacheWatchV3\(input,prepared,\{onStage:/,
    'delivery reuses the one prepared signed authorization');
  assert.match(phoneHost, /watchRoundRetry\.setIntent\(\{memberId,roundId:round\.id,roundRevision:Number\(round\.serverRevision\),courseId:String\(round\.courseId\),teeId:String\(round\.teeId\)\}\)/,
    'round readiness arms delivery from the encrypted server-ready round snapshot, normalizing IDs only at the V3 boundary');
  assert.match(phoneHost, /if\(!identity\|\|identity\.memberId!==memberId\|\|identity\.publicId==='2XS4FGGP'\)return/,
    'the legacy preview receipt path cannot launch a duplicate real-course transfer');
  const retry = read('mobile-app/soulgolf/watchRoundDeliveryRetry.ts');
  assert.match(retry, /hasCoursePayload: false/);
  assert.match(retry, /maxDeliveryAttempts/);
  assert.match(retry, /maxAuthorizationCycles/);
  assert.match(retry, /Waiting for your Watch to reconnect/);
  assert.match(sender, /ownerFieldTestEnabled/);
  assert.match(sender, /group\.publicId==='2XS4FGGP'\)return\{accepted:false,reason:'watch-cloud-protocol-unavailable'\}/, 'Stony Ford V2 is never downgraded into the legacy V1 Watch proof bundle');
  assert.match(phoneNative, /publicId != \"2XS4FGGP\"/);
  assert.match(sender, /round-\(2XS4FGGP\|2FYFPX7Z\)-\[0-9\]\{10,\}/,
    'signed course delivery accepts only the established persisted phone round ID shape');
  assert.match(view, /No authorized course received\. Select an available course on your iPhone\./,
    'the empty state explains that an authorized course is required');
  assert.match(phoneHost,/canOpenGolfDevelopment\(ownerContextRef\.current\?\.\(\),__DEV__\|\|ownerFieldTestEnabled,ownerFieldTestEnabled\|\|/,
    'owner-only Development navigation is visible in the signed owner-field Release without enabling Production');
  assert.match(phoneHost,/ownerFieldTestEnabled&&<OwnerDeviceMetadataExport client=\{supabase\} currentMember=\{currentMemberId\}\/>/,
    'the existing owner-only metadata exporter and paired Watch enrollment action are mounted on the visible Development screen');
  assert.match(exporter,/if\(__DEV__\|\|process\.env\.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST!=='true'\|\|Platform\.OS!=='ios'\)return null/,
    'export action remains hidden from ordinary Debug and Production builds');
});

test('normal round preparation renews the device profile before historical cache validation', () => {
  const phoneHost = read('mobile-app/soulgolf/SoulGolfHostScreen.tsx');
  const migration = phoneHost.indexOf('const renewEnrollmentProfile=useCallback');
  const cacheRead = phoneHost.indexOf('await native.deviceCacheValidateAuthorizedSnapshot(');
  assert.ok(migration >= 0 && cacheRead > migration, 'an invalid historical cache cannot block metadata-only profile renewal');
  assert.match(phoneHost, /deviceCacheMigrateEnrollmentProfile\(\{memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken:session\.access_token\}\)/);
  assert.match(phoneHost, /result\.providerRequests!==0\|\|result\.courseDataRead!==false/);
  assert.match(phoneHost, /await renewEnrollmentProfile\(\)[\s\S]*?await native\.deviceCacheValidateAuthorizedSnapshot/,
    'the common profile-only operation completes before local cache validation');
  assert.doesNotMatch(phoneHost, /ensureDevelopmentV3Profile\(/, 'the native V3 challenge path alone renews a course-bound V3 session when necessary');
  const access = read('mobile-app/native/SoulGolfDeviceCacheAccess.swift');
  const challenge = access.slice(access.indexOf('func directV3Challenge('), access.indexOf('private func directV3IssueChallenge'));
  assert.match(challenge, /if reusable\{issue\(\);return\}/);
  assert.match(challenge, /renewProfileV3\(/);
});
