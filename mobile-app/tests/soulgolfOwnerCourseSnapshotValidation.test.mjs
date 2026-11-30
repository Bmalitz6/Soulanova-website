import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';

const source=enabled=>programVisualSource(390,844,file=>{
 const text=fs.readFileSync(path.join(path.resolve('.'),file),'utf8');
 if(file==='soulgolf/ownerFieldTest.ts')return text.replace('export const ownerFieldTestEnabled = isOwnerFieldTestBuild(','export const ownerFieldTestEnabled = '+(enabled?'true':'false')+' ? true : isOwnerFieldTestBuild(');
 return text;
});

test('snapshot-only diagnostic calls the local cache validator once and never invokes auth, renewal, authorization, provider, or Watch APIs',async()=>{
 const visual=source(true),{validateOwnerCourseSnapshot}=visual.load('soulgolf/ownerCourseSnapshotValidation.ts'),calls=[];
 const holes=Array.from({length:18},(_,i)=>({canonicalHoleNumber:i+1,rootCanonicalHoleNumber:i+1,rootHoleId:String(100+i),rootHoleIdJSONType:'integer',frontAssociationExpected:i<9,frontRowCountAtNumber:i<9?1:0,frontHoleIds:i<9?[String(100+i)]:[],frontHoleIdJSONTypes:i<9?['integer']:[],frontSourceHoleNumber:i<9?i+1:null,frontSourceAltHoleNumber:null,frontMatchesRoot:i<9,backAssociationExpected:i>=9,backRowCountAtNumber:i>=9?1:0,backHoleIds:i>=9?[String(100+i)]:[],backHoleIdJSONTypes:i>=9?['integer']:[],backSourceHoleNumber:i>=9?i+1:null,backSourceAltHoleNumber:null,backMatchesRoot:i>=9,mismatches:[]}));
 const cardRows=(side)=>Array.from({length:9},(_,i)=>({rowIndex:i,canonicalHoleNumber:side+i+1,holeId:String(100+side+i),holeIdJSONType:'integer',sourceHoleNumber:i+1,sourceAltHoleNumber:null}));
 const candidates=[{courseId:'stony-white-course',teeId:'12',rowCount:9}];
 const diagnostic={schemaVersion:'soulgolf.owner-cache-structure-diagnostic.v1',readOnly:true,reportAvailable:true,cryptographicCacheReadVerified:true,validated:true,nativeSnapshotValidationFailure:'none',normalizedCacheSHA256:'a'.repeat(64),signedPermissionSHA256:'b'.repeat(64),signedAcquisitionSHA256:'c'.repeat(64),signedAccessSHA256:'d'.repeat(64),publicCourseId:'2XS4FGGP',courseId:'stony-white-course',courseName:'Stony Ford Golf Course',selectedTeeIds:['12','13'],selectedTeeNames:['White','White'],holeCount:18,rootHoleCount:18,geometryHoleCount:0,geometryAvailability:'not-present-in-cache',rootCanonicalOrderAndUniqueIdsValid:true,frontCanonicalCoverageValid:true,backCanonicalCoverageValid:true,pairHoleIdsDisjoint:true,associationMatchesRootAtEveryHole:true,joinedHoleIdsUnique:true,roundTeeMatchesFront:true,currentTeeBelongsToPair:true,frontCardRowCount:9,backCardRowCount:9,frontCardRows:cardRows(0),backCardRows:cardRows(9),frontTeeCardCandidates:candidates,backTeeCardCandidates:[{courseId:'stony-white-course',teeId:'13',rowCount:9}],holes};
 const bridge={
  async deviceCacheWatchV3ValidateSnapshot(value){calls.push(['snapshot',value]);return diagnostic;},
  deviceCacheWatchV3Challenge(){calls.push(['challenge']);throw Error('must not issue challenge');},
  deviceCacheCreateWatchV3Proof(){calls.push(['proof']);throw Error('must not sign for authorization');},
  deviceCacheAuthorizeWatchV3(){calls.push(['authorize']);throw Error('must not authorize');},
  deviceCacheSendAuthorizedWatchV3(){calls.push(['watch-send']);throw Error('must not send to Watch');},
  renewProfileV3(){calls.push(['renew']);throw Error('must not renew');},
  request(){calls.push(['provider']);throw Error('must not request provider');},
 };
 const result=await validateOwnerCourseSnapshot({memberId:'member-a',courseId:'stony-white-course',teeId:'12'},bridge);
 assert.deepEqual(calls,[['snapshot',{memberId:'member-a',courseId:'stony-white-course',teeId:'12'}]]);
 assert.equal(result.reportAvailable,true);assert.equal(result.validated,true);assert.equal(result.holes?.length,18);assert.equal(result.holes?.[17].backHoleIds[0],'117');
 assert.equal(result.courseIdentity?.publicCourseId,'2XS4FGGP');assert.equal(result.normalizedCacheSHA256,'a'.repeat(64));
});

test('structural mismatches are retained as a complete report without converting a failed production predicate into success',async()=>{
 const visual=source(true),{validateOwnerCourseSnapshot}=visual.load('soulgolf/ownerCourseSnapshotValidation.ts');
 const fixture=()=>{const holes=Array.from({length:18},(_,i)=>({canonicalHoleNumber:i+1,rootCanonicalHoleNumber:i+1,rootHoleId:String(100+i),rootHoleIdJSONType:'integer',frontAssociationExpected:i<9,frontRowCountAtNumber:i<9?1:0,frontHoleIds:i<9?[String(100+i)]:[],frontHoleIdJSONTypes:i<9?['integer']:[],frontSourceHoleNumber:null,frontSourceAltHoleNumber:null,frontMatchesRoot:i<9,backAssociationExpected:i>=9,backRowCountAtNumber:i>=9?1:0,backHoleIds:i>=9?[String(100+i)]:[],backHoleIdJSONTypes:i>=9?['integer']:[],backSourceHoleNumber:null,backSourceAltHoleNumber:null,backMatchesRoot:i>=9,mismatches:i===9?['back_hole_id_does_not_match_root']:[]}));holes[9]={...holes[9],backHoleIds:['different-id']};const cardRows=(side)=>Array.from({length:9},(_,i)=>({rowIndex:i,canonicalHoleNumber:side+i+1,holeId:String(100+side+i),holeIdJSONType:'integer',sourceHoleNumber:i+1,sourceAltHoleNumber:null}));return{schemaVersion:'soulgolf.owner-cache-structure-diagnostic.v1',readOnly:true,reportAvailable:true,cryptographicCacheReadVerified:true,validated:false,nativeSnapshotValidationFailure:'selection_tee_pair_hole_association_invalid',publicCourseId:'2XS4FGGP',courseId:'stony-white-course',courseName:'Stony Ford Golf Course',selectedTeeIds:['12','13'],selectedTeeNames:['White','White'],holeCount:18,rootHoleCount:18,geometryHoleCount:0,geometryAvailability:'not-present-in-cache',frontCardRows:cardRows(0),backCardRows:cardRows(9),frontTeeCardCandidates:[{courseId:'stony-white-course',teeId:'12',rowCount:9}],backTeeCardCandidates:[{courseId:'stony-white-course',teeId:'13',rowCount:9}],holes};};
 const result=await validateOwnerCourseSnapshot({memberId:'member-a',courseId:'stony-white-course',teeId:'12'},{async deviceCacheWatchV3ValidateSnapshot(){return fixture();}});
 assert.equal(result.reportAvailable,true);assert.equal(result.validated,false);assert.equal(result.failureStage,'selection_tee_pair_hole_association_invalid');
 assert.equal(result.holes?.length,18);assert.deepEqual(result.holes?.[9].mismatches,['back_hole_id_does_not_match_root']);
});

test('diagnostic is unavailable outside the owner Development build and does not call the native cache',async()=>{
 const visual=source(false),{validateOwnerCourseSnapshot}=visual.load('soulgolf/ownerCourseSnapshotValidation.ts');let calls=0;
 const result=await validateOwnerCourseSnapshot({memberId:'member-a',courseId:'1',teeId:'2'},{async deviceCacheWatchV3ValidateSnapshot(){calls++;return{};}});
 assert.deepEqual(result,{validated:false,failureStage:'development-owner-build-required'});assert.equal(calls,0);
});

test('native snapshot failure category is retained without exposing error text or signed cache data',async()=>{
 const visual=source(true),{validateOwnerCourseSnapshot}=visual.load('soulgolf/ownerCourseSnapshotValidation.ts');
 const result=await validateOwnerCourseSnapshot({memberId:'member-a',courseId:'1',teeId:'2'},{async deviceCacheWatchV3ValidateSnapshot(){const error=new Error('private cache payload and key');error.code='GOLF_WATCH_V3_SNAPSHOT_SOURCE_EVIDENCE';throw error;}});
 assert.deepEqual(result,{validated:false,failureStage:'GOLF_WATCH_V3_SNAPSHOT_SOURCE_EVIDENCE'});assert.equal(JSON.stringify(result).includes('private'),false);
});

test('screen and native bridge are owner-field Development-only and snapshot method has no network or delivery path',()=>{
 const host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8'),bridge=fs.readFileSync('ios/mobileapp/SoulGolfTransientBridge.m','utf8'),module=fs.readFileSync('ios/mobileapp/SoulGolfTransientModule.swift','utf8'),access=fs.readFileSync('native/SoulGolfDeviceCacheAccess.swift','utf8'),schema=fs.readFileSync('native/SoulGolfDirectCacheWatchV3.swift','utf8');
 assert.match(host,/ownerFieldTestEnabled&&ownerLayoutsAllowed&&<OwnerCourseSnapshotDiagnostic/);
 assert.match(bridge,/#if defined\(SOULGOLF_OWNER_FIELD_TEST\)[\s\S]*deviceCacheWatchV3ValidateSnapshot/);
 const nativeMethod=module.slice(module.indexOf('func deviceCacheWatchV3ValidateSnapshot('),module.indexOf('func deviceCacheWatchV3Challenge('));
 assert.match(nativeMethod,/ownerFieldTestCacheEnabled/);assert.match(nativeMethod,/ownerLocalSnapshotValidationAllowed/);assert.match(nativeMethod,/directV3SnapshotValidation/);
 assert.doesNotMatch(nativeMethod,/SoulGolfDirectCacheWatchV3Enabled/,'local structural validation must not inherit the Watch-delivery switch');
 assert.doesNotMatch(nativeMethod,/accessToken|URLSession|transport\.post|directV3Challenge|directV3Send|deviceCacheAuthorizeWatchV3|deviceCacheSendAuthorizedWatchV3/);
 const validator=access.slice(access.indexOf('func directV3SnapshotValidation('),access.indexOf('func directV3Challenge('));
 assert.match(validator,/directV3RestoreCacheRead\(member:member,ownerDiagnosticReadOnly:true\)/);
 assert.doesNotMatch(validator,/readinessState|pairing|WCSession/);
 assert.doesNotMatch(validator,/transport|renewProfileV3|directV3Challenge|directV3Send|authorize|sendAuthorized/);
 assert.match(schema,/func snapshot\(read: SoulGolfDeviceCourseCache\.Read, courseId: String, teeId: String\)/);
 assert.match(schema,/selectedTeeIDs/);assert.match(schema,/geometryHoleCount/);
 assert.match(access,/SoulGolfLocalSnapshotGatePolicy\.permitsCacheRead\([\s\S]*ownerDiagnosticReadOnly\s*:\s*ownerDiagnosticReadOnly[\s\S]*directWatchV3Enabled:/);
 assert.match(access,/func directV3ValidateLocalSnapshot\([\s\S]*directV3RestoreCacheRead\(member:member,ownerDiagnosticReadOnly:true\)[\s\S]*SoulGolfDirectCacheWatchV3\.snapshot/);
});

test('Stony cache selection is independent of transient expectedCourse UI state while signed publicId and layout IDs remain enforced',()=>{
 const access=fs.readFileSync('native/SoulGolfDeviceCacheAccess.swift','utf8');
 const deliveryRead=access.slice(access.indexOf('private func directV3ReadCache('),access.indexOf('/// Pairing proof and reachability'));
 const restoredRead=access.slice(access.indexOf('private func directV3RestoreCacheRead('),access.indexOf('/// Pairing proof and reachability'));
 assert.doesNotMatch(deliveryRead,/expectedCourse\s*==\s*"2XS4FGGP"/,'delivery cache read must not require a prior UI open');
 assert.doesNotMatch(restoredRead,/expectedCourse\s*==\s*"2XS4FGGP"/,'local validation cache read must not require a prior UI open');
 assert.match(deliveryRead,/restoreAndValidate\(cache:cache[\s\S]*courseId:courseId,teeId:teeId/,'selected source identities remain checked after restore');
 assert.match(restoredRead,/restoreReadOnlyForOwnerDiagnostic\(cache:cache/,'read-only diagnostic uses the signed cache reader');
 const validator=fs.readFileSync('native/SoulGolfLocalCourseSnapshotValidator.swift','utf8');
 assert.match(validator,/restoreCloud\([\s\S]*publicId:\s*"2XS4FGGP"/,'cache partition remains pinned to Stony Ford provider identity');
 const snapshot=fs.readFileSync('native/SoulGolfDirectCacheWatchV3.swift','utf8');
 assert.match(snapshot,/canonicalText\(fromJSON: selectedCourse\) == courseId/,'selected layout course ID remains compared with signed cache selection');
 assert.match(snapshot,/canonicalText\(fromJSON: selectedTee\) == teeId/,'selected tee ID remains compared with signed cache selection');
});

test('active round validates its local snapshot before the separate Watch-delivery gate, without initiating authorization when closed',()=>{
 const host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');
 const prepare=host.slice(host.indexOf('const prepareDirectV3Round='),host.indexOf('const sendDirectV3Round='));
 assert.ok(prepare.indexOf('deviceCacheValidateAuthorizedSnapshot')>=0);
 assert.ok(prepare.indexOf('deviceCacheValidateAuthorizedSnapshot')<prepare.indexOf('EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED'));
 assert.ok(prepare.indexOf('EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED')<prepare.indexOf('prepareDirectCacheWatchV3('));
 const restore=host.slice(host.indexOf('const restoreWatchRoundIntent='),host.indexOf('useEffect(()=>{\n    if(diagnosticOnly)return;\n    const subscription'));
 assert.doesNotMatch(restore,/EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED/,'round restoration must permit local validation while Watch delivery is disabled');
 assert.match(restore,/watchRoundRetry\.setIntent\(/,'restored eligible member rounds enter the automatic preparation path');
});
