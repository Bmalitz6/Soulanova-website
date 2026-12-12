import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('Build 102 includes the authenticated V2 paired-Watch receiver without legacy grant/profile gates', () => {
  const view = read('watchos/SoulWalkWatchView.swift');
  const connectivity = read('watchos/SoulWalkWatchConnectivity.swift');
  const scoreView = read('watchos/SoulGolfVerifiedRoundScreen.swift');
  const ownerBuild = read('mobile-app/tools/owner-field-test-build-env.mjs');
  const phoneNative = read('mobile-app/ios/mobileapp/SoulGolfTransientModule.swift');
  const phoneHost = read('mobile-app/soulgolf/SoulGolfHostScreen.tsx');
  assert.match(connectivity,/soulgolf\.member-course-watch\.v2/);
  assert.match(connectivity,/memberCourseV2Challenge/);
  assert.match(view, /SoulGolfVerifiedRoundScreen\(hole: hole, memberScope: memberScope/,
    'scoring remains bound to the authorized member course and hole');
  assert.match(scoreView, /roundAvailable:true,hole:hole\.holeNumber,par:hole\.par[\s\S]*saveAndNext:save/,
    'the existing score form is bound to the verified course/hole and does not require par');
  assert.match(scoreView, /Text\("Verified green distances unavailable"\)/,
    'missing yardages remain unavailable while verified hole scoring is available');
  assert.match(phoneHost,/prepareMemberCourseV2Watch=useCallback/);
  assert.match(phoneHost,/deliverMemberCourseV2Watch=useCallback/);
  assert.match(phoneHost,/native\.memberCourseV2SendWatch\(/);
  assert.match(ownerBuild, /SWIFT_ACTIVE_COMPILATION_CONDITIONS=\$\(inherited\) SOULGOLF_OWNER_FIELD_TEST/,
    'the Release owner-field archive opts in through the explicit archive wrapper');
  assert.match(ownerBuild, /only for an explicit mobileapp Xcode Release archive/,
    'the flag cannot be injected by the normal non-archive wrapper path');
  assert.match(phoneNative, /func memberCourseV2SendWatch/);
  assert.match(phoneNative,/paired-device-direct-volatile/);
  assert.match(phoneNative,/session\.isPaired,session\.isWatchAppInstalled,session\.isReachable/);
  assert.match(phoneNative,/soulgolf\.member-course-watch-v2-challenge/);
  assert.match(ownerBuild,/memberCourseV2Enabled = true/);
  assert.match(ownerBuild,/SOULGOLF_DIRECT_CACHE_WATCH_V3_ENABLED=NO/,
    'the obsolete V3 sender stays disabled without gating the independent V2 paired transport');
  assert.match(ownerBuild, /SOULGOLF_NATIVE_INTEGRATION_COMMIT=\$\{nativeCommit\}/);
  assert.match(ownerBuild, /OWNER_FIELD_BUILD_NUMBER = [1-9]\d*/);
  assert.match(ownerBuild, /CURRENT_PROJECT_VERSION=\$\{OWNER_FIELD_BUILD_NUMBER\}/);
  assert.match(phoneHost,/createMemberCourseV2Gateway|MemberCourseV2Bridge/);
  assert.match(connectivity,/authorizedCourseExpiresAt|courseExpiresAt/);
  assert.match(connectivity,/clearMemberCourseV2/);
  assert.match(phoneHost,/canOpenGolfDevelopment\(ownerContextRef\.current\?\.\(\),__DEV__\|\|ownerFieldTestEnabled,ownerFieldTestEnabled\|\|/,
    'owner-only Development navigation is visible in the signed owner-field Release without enabling Production');
  assert.match(phoneHost,/memberCourseV2Open/);
  assert.match(phoneHost,/memberCourseV2Acquire/);
  assert.match(phoneHost,/memberCourseV2Store/);
});

test('normal V2 course selection and Watch delivery do not depend on legacy device-profile renewal', () => {
  const gateway = read('mobile-app/soulgolf/completeCourse/nativeGateway.ts');
  const memberV2 = read('mobile-app/soulgolf/completeCourse/memberV2Gateway.ts');
  const host = read('mobile-app/soulgolf/SoulGolfHostScreen.tsx');
  assert.match(gateway,/createMemberCourseV2Gateway\(bridge as unknown as MemberCourseV2Bridge,host,readFix\)/);
  assert.match(memberV2,/memberCourseV2Open/);
  assert.match(memberV2,/memberCourseV2Acquire/);
  assert.match(memberV2,/memberCourseV2Store/);
  assert.doesNotMatch(memberV2,/deviceCacheEnsureEnrollmentProfile|renewEnrollmentProfile|ensureDevelopmentV3Profile/);
  const v2Watch=host.slice(host.indexOf('const prepareMemberCourseV2Watch='),host.indexOf('const resumeWatchRoundDelivery='));
  assert.match(v2Watch,/memberCourseV2SendWatch/);
  assert.doesNotMatch(v2Watch,/renewEnrollmentProfile|deviceCacheEnsureEnrollmentProfile/);
});
