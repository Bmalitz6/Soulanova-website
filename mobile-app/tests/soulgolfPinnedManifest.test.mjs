import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const root=path.resolve('..');
const digest=file=>createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');

test('historical SoulGolf source pins remain intact and Development Golf Bag additions are explicit',()=>{
  const m=JSON.parse(fs.readFileSync(path.join(root,'docs/mobile-integration/SOULGOLF_MOUNT_MANIFEST_2026-11-13.json'),'utf8'));
  assert.equal(m.status,'PRIVATELY_MOUNTED_DEFAULT_OFF');
  assert.equal(m.canonicalSourceCommit,'b5bfe358f422f0246a0694554f8631ac18d1a1c0');
  assert.equal(m.programOrderCommit,'d14f07d99005a02ac32ae7c2ef30c61e8e507e70');

  const allowedDevelopmentChanges=new Set([
    'mobile-app/App.tsx',
    'mobile-app/soulgolf/SoulGolfHostScreen.tsx',
    'mobile-app/soulgolf/SoulGolfClubhouse.tsx',
    'mobile-app/soulgolf/restored/Dashboard.tsx',
    // Session 3 wires the owner-field acquisition bridge into the existing native gateway.
    'mobile-app/soulgolf/completeCourse/nativeGateway.ts',
    'mobile-app/soulgolf/courseCache/gateway.ts',
    // Member-facing recovery copy preserves the existing course authorization state machine.
    'mobile-app/soulgolf/memberCourses/flow.ts',
    'mobile-app/soulgolf/SoulGolfRoundOverview.tsx',
    'mobile-app/soulgolf/premiumRoundSummary.ts',
    'mobile-app/soulgolf/SoulGolfBetaEntry.tsx',
    'mobile-app/soulgolf/SoulGolfBetaNavigator.tsx',
    'mobile-app/soulgolf/navigation.ts',
    'mobile-app/soulgolf/canonical/SOURCE_MANIFEST.json',
    // Approved Session 1 camera/photo-library dependency; exact version and
    // Expo plugin/permission coverage are asserted by SoulFuel integration tests.
    'mobile-app/package.json',
    'mobile-app/package-lock.json',
    'mobile-app/canonical/src/components/Bag.tsx',
    'mobile-app/soulgolf/canonical/src/components/Bag.tsx',
    'mobile-app/tests/soulgolfPinnedManifest.test.mjs',
    'mobile-app/tests/soulgolfNavigatorUI.test.mjs',
    'mobile-app/tests/soulgolfPremiumNavigation.test.mjs',
    'mobile-app/tests/soulgolfResumeEntryPoints.test.mjs',
    'mobile-app/tests/soulgolfHomeRoundHistory.test.mjs',
    // Session 4 nationwide public directory and geometry-derived thumbnails are a
    // selective mobile integration; existing source/license bindings remain intact.
    'mobile-app/soulgolf/canonical/src/data/courseDirectory.ts',
    'mobile-app/soulgolf/fairwaymapper/directory.ts',
    'mobile-app/soulgolf/courseExplorer/courseExplorer.ts',
    'mobile-app/soulgolf/courseExplorer/SOURCE_MANIFEST.json',
    'mobile-app/soulgolf/courseExplorer/adapters.ts',
    'mobile-app/soulgolf/courseExplorer/components/CourseThumbnail.tsx',
    'mobile-app/soulgolf/courseExplorer/components/HoleThumbnail.tsx',
    'mobile-app/soulgolf/courseExplorer/domain/courseIllustration.ts',
    'mobile-app/soulgolf/courseExplorer/domain/golf.ts',
    'mobile-app/soulgolf/courseExplorer/domain/holeFraming.ts',
    'mobile-app/soulgolf/courseExplorer/domain/holeGeometry.ts',
    'mobile-app/soulgolf/courseExplorer/domain/holeIllustration.ts',
    'mobile-app/soulgolf/courseExplorer/domain/mapProjection.ts',
    'mobile-app/soulgolf/courseExplorer/domain/types.ts',
    'mobile-app/soulgolf/memberCourses/CourseThumbnail.tsx',
    'mobile-app/soulgolf/memberCourses/CourseSelectionView.tsx',
    'mobile-app/soulgolf/memberCourses/MemberCoursesScreen.tsx',
    'mobile-app/soulgolf/fairwaymapper/memberGeometry.ts',
    'mobile-app/soulgolf/satellite/FairwayMapperCourseOverviewThumbnail.tsx',
    'mobile-app/soulgolf/satellite/SatelliteCourseScreen.tsx',
    'mobile-app/soulgolf/satellite/CourseHoleList.tsx',
    // Session 3 Build 112 customer-flow integration: active-round resume/score persistence,
    // finalization, nearby discovery independent of booking dates, and shared Watch transport.
    'mobile-app/soulgolf/PhoneFieldScoring.tsx',
    'mobile-app/soulgolf/fieldRound.ts',
    'mobile-app/soulgolf/phoneRoundStorage.ts',
    'mobile-app/soulgolf/canonical/src/domain/teeTimes/types.ts',
    'mobile-app/soulgolf/canonical/src/data/teeTimes/discovery.ts',
    'mobile-app/soulgolf/canonical/src/data/teeTimes/directory.ts',
    'mobile-app/soulgolf/canonical/src/components/TeeTimesScreen.tsx',
    'mobile-app/tests/soulgolfFairwayMapper.test.mjs',
    'mobile-app/tests/soulgolfPhoneRoundStorage.test.mjs',
    'mobile-app/tests/individualHoleScoring.test.mjs',
    'mobile-app/tests/soulgolfWatchRoundRecovery.test.mjs',
    'mobile-app/tests/soulgolfSharedWatchTransport.test.mjs',
    'mobile-app/tests/teeTimesNearby.test.mjs',
    'mobile-app/tests/soulgolfCustomerAccess.test.mjs',
    'mobile-app/tests/soulgolfGeometryThumbnails.test.mjs',
    'mobile-app/tests/soulgolfNationwideCourseDirectory.test.mjs',
    'mobile-app/tests/support/programVisualSource.mjs',
    'mobile-app/tests/soulgolfPinnedManifest.test.mjs',
    'mobile-app/tests/soulgolfMountedHost.test.mjs',
    'mobile-app/tests/teeTimesRecovery.test.mjs',
    'mobile-app/tests/soulgolfOutlinesV1.test.mjs',
    'mobile-app/tests/deliveredExplore.test.mjs',
    'mobile-app/tests/support/golfMountedHost.mjs',
    'mobile-app/soulgolf/touchTarget/memberBagCloud.ts',
    'mobile-app/soulgolf/touchTarget/persistentMemberBag.ts',
    'mobile-app/soulgolf/permittedWatchRound.ts',
    'mobile-app/soulgolf/watchFeedback.ts',
    'mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift',
    'mobile-app/ios/mobileapp/SoulGolfTransientModule.swift',
    // Session 3 native bridge declarations for the owner-field replacement transaction.
    'mobile-app/ios/mobileapp/SoulGolfTransientBridge.m',
    'mobile-app/native/SoulGolfDeviceCacheAccess.swift',
    // Session 3 encrypted candidate staging and atomic activation are owner-field additions.
    'mobile-app/native/SoulGolfDeviceCourseCache.swift',
    'mobile-app/native/SoulGolfLocalCourseSnapshotValidator.swift',
    // Build 80 enables the reviewed Development Release bridge and uses the current /course-once contract.
    'mobile-app/native/SoulGolfMemberCourses.swift',
    'mobile-app/tools/owner-field-test-build-env.mjs',
    'mobile-app/tests/soulgolfWatchFieldNavigation.test.mjs',
    // Session 3 regression coverage for member-safe course failures and snapshot isolation.
    'mobile-app/tests/soulgolfMemberCourseFlow.test.mjs',
    'mobile-app/tests/soulgolfHoleSupplementContract.test.mjs',
    'mobile-app/tests/soulgolfCompleteCourse.test.mjs',
    'mobile-app/tests/ownerFieldTestBuildEnv.test.mjs',
    'mobile-app/tests/soulgolfCacheIntegration.test.mjs',
    'mobile-app/tests/soulgolfLocalSnapshotValidatorNative.test.mjs',
    'mobile-app/tests/soulgolfOwnerCourseSnapshotValidation.test.mjs',
    'mobile-app/tests/soulgolfV3SnapshotGates.test.mjs',
    'mobile-app/tests/soulgolfOutlinesV1.test.mjs',
    'mobile-app/tests/native-cache/main.swift',
    'mobile-app/tests/native-cache/run.py',
    'mobile-app/tests/native-v3-snapshot-gates/main.swift',
    'mobile-app/tests/realGeometryVerification.test.mjs',
    'watchos/SoulWalkWatchView.swift',
    'watchos/SoulWalkWatchConnectivity.swift',
    // Session 3 additive, default-off V2 round18 receiver and its signed schema verifier.
    'watchos/WorkoutTimeline.swift',
    'watchos/SoulGolfWatchInstallation.swift',
  ]);
  for(const item of [...m.packageFiles,...m.testArtifacts]){
    if(allowedDevelopmentChanges.has(item.path)) continue;
    const current=digest(item.path);
    if(current!==item.sha256){
      const committed=execFileSync('git',['show',`HEAD:${item.path}`],{encoding:'utf8'});
      assert.equal(current,createHash('sha256').update(committed).digest('hex'),`${item.path} may differ from its historical pin only through a committed baseline`);
    }
  }

  const host=fs.readFileSync(path.join(root,'mobile-app/soulgolf/SoulGolfHostScreen.tsx'),'utf8');
  assert.match(host,/createPersistentMemberBag\(memberId,currentMemberId,cloud,publishBag\)/);
  assert.match(host,/project!=='rhkaerduobytsmezllpe'/);
  assert.doesNotMatch(host,/createPersistentMemberBag\(memberId,currentMemberId,cloud,verify/,'bag retrieval relies on the authenticated RPC rather than a redundant remote auth preflight');
  assert.match(host,/bagPersistenceVerified=\{bagState\.confirmedSave\}/);

  const entry=fs.readFileSync(path.join(root,'mobile-app/soulgolf/SoulGolfBetaEntry.tsx'),'utf8');
  assert.match(entry,/bagPersistenceVerified \? 'Your clubs and measured carry distances are saved to your Soulanova account\.'/);
  assert.match(entry,/bagPersistenceVerified\?'STRACKA downloads and licensed caching are disabled\. Your verified Golf Bag is saved to your Soulanova account\.'/);

  const navigator=fs.readFileSync(path.join(root,'mobile-app/soulgolf/SoulGolfBetaNavigator.tsx'),'utf8');
  assert.match(navigator,/bagPersistenceVerified=false/);
  assert.match(navigator,/bagPersistenceVerified=\{bagPersistenceVerified\}/);

  const watchFile='mobile-app/soulgolf/permittedWatchRound.ts';
  const watchCurrent=fs.readFileSync(path.join(root,watchFile),'utf8');
  const watchAtHead=execFileSync('git',['show',`HEAD:${watchFile}`],{encoding:'utf8'});
  const watchAtApprovedBase=execFileSync('git',['show',`59667f65b79470f8a23f318d549a0ef5c3759abc:${watchFile}`],{encoding:'utf8'});
  const watchPin=[...m.packageFiles,...m.testArtifacts].find(item=>item.path===watchFile);
  assert.ok(watchPin);
  assert.equal(watchCurrent,watchAtHead,'working Watch source matches the exact committed owner-field candidate');
  assert.equal(createHash('sha256').update(watchAtApprovedBase).digest('hex'),watchPin.sha256,'the prior approved Watch baseline remains pinned');
  const watchWithoutSession5Addition=watchCurrent.replace(/^import \{ownerFieldTestEnabled\} from '\.\/ownerFieldTest';\n/m,'').replace(/^type DerivedWatchBridge=.*\n/m,'').replace(/export function permittedCourseRoundId[\s\S]*?(?=\/\/ Extract synchronously)/,'').replace(/\/\/ Real provider outlines use[\s\S]*?(?=\/\/ Read-only existing bridge diagnostics)/,'').replace("if(!(__DEV__||ownerFieldTestEnabled)||Platform.OS!=='ios')return{ready:false,reason:'development-only'};","if(!__DEV__||Platform.OS!=='ios')return{ready:false,reason:'development-only'};");
  assert.equal(watchWithoutSession5Addition,watchAtApprovedBase,'the current changes are limited to the reviewed Session 3 owner-field additions on the pinned baseline');
  assert.match(watchCurrent,/sendPermittedDerivedWatchHole/);
  assert.doesNotMatch(watchCurrent,/Club\[\]/,'the in-progress Watch extension has not yet integrated saved Golf Bag clubs');

  const nativeConnectivity=fs.readFileSync(path.join(root,'mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift'),'utf8');
  assert.match(nativeConnectivity,/onSoulGolfRoundEvent/);
  assert.match(nativeConnectivity,/readGolfRoundEvents/);
  assert.match(nativeConnectivity,/memberScope/,'Watch score readback remains member-bound');
  assert.match(fs.readFileSync(path.join(root,'mobile-app/soulgolf/premiumRoundSummary.ts'),'utf8'),/roundId\?:string/,'round identity is carried with the accepted active round');

  const sourceManifest='mobile-app/soulgolf/canonical/SOURCE_MANIFEST.json';
  const current=JSON.parse(fs.readFileSync(path.join(root,sourceManifest),'utf8'));
  const bag=current.files.find(file=>file.path==='src/components/Bag.tsx');
  assert.ok(bag,'canonical Bag provenance remains present');
  assert.equal(bag.sha256,'482bfd42d0f6925704786b3d3b9e692c0c4ccee1b175b36d9ccbb10158b6733d','upstream canonical Bag source pin is preserved');
  assert.equal(bag.integratedSha256,digest('mobile-app/soulgolf/canonical/src/components/Bag.tsx'),'authorized local Bag adaptation hash matches');
  assert.match(bag.adaptations[0].reason,/verified cloud readback/);

  const cacheAccessPath='mobile-app/native/SoulGolfDeviceCacheAccess.swift';
  const cacheAccessCurrent=fs.readFileSync(path.join(root,cacheAccessPath),'utf8');
  const cacheAccessAtHead=execFileSync('git',['show',`HEAD:${cacheAccessPath}`],{encoding:'utf8'});
  assert.match(cacheAccessCurrent,/Bundle\.main\.object\(forInfoDictionaryKey:"SoulGolfDerivedWatchEnabled"\) as\? String == "YES", publicId != "2XS4FGGP"/,'V2 Stony Ford remains excluded from the legacy V1 proof path');
  assert.match(cacheAccessCurrent,/let exactKeys=Set\(\["type","authorizationId","sequence","courseId","teeId","holesSnapshotSHA256","result","receivedAt"\]\)/,'V3 Watch ACKs use the metadata-only signed delivery receipt contract');
  assert.match(cacheAccessCurrent,/reply\["authorizationId"\] as\? String==authorizationId/,'V3 receipt must acknowledge this exact signed authorization');
  // Direct Watch delivery was extracted into the shared transport helper.
  // Pin behavior at the current call boundary instead of requiring the old
  // sendMessage implementation to remain in the cache-access file.
  assert.match(cacheAccessAtHead,/SoulGolfReachableWatchTransport\.send\(message,on:session\)/,
    'authorized V3 delivery must use the shared direct Watch transport');
  const watchTransport=fs.readFileSync(path.join(root,'mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift'),'utf8');
  const reachableTransport=watchTransport.match(/enum SoulGolfReachableWatchTransport\s*\{[\s\S]*?\n\}/)?.[0]??'';
  assert.match(reachableTransport,/session\.activationState\s*==\s*\.activated/,'Watch transport requires an activated session');
  assert.match(reachableTransport,/session\.isPaired/,'Watch transport requires the paired device');
  assert.match(reachableTransport,/session\.isWatchAppInstalled/,'Watch transport requires the companion app');
  assert.match(reachableTransport,/session\.isReachable/,'real Watch delivery remains reachability-gated');
  assert.match(reachableTransport,/session\.sendMessage\(payload,\s*replyHandler:/,'real Watch delivery uses the direct reply-acknowledged channel');
  assert.match(cacheAccessCurrent,/readinessState\(requireReachable:false\)/,'profile renewal does not depend on current Watch reachability');

  assert.equal(digest('mobile-app/package-lock.json'),m.dependencyPins.lockfileSha256);
  assert.equal(digest('mobile-app/package.json'),m.dependencyPins.packageJsonSha256);
  const lock=JSON.parse(fs.readFileSync(path.join(root,'mobile-app/package-lock.json'),'utf8'));
  for(const [name,version] of Object.entries(m.dependencyPins.exactVersions)) assert.equal(lock.packages['node_modules/'+name].version,version,name);
  assert.ok(m.requiredHostInterfaces.length>=10);
});
