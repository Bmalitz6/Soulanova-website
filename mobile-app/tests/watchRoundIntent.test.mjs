import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource(390,844).load('soulgolf/watchRoundIntent.ts');
const identity=(overrides={})=>({memberId:'member-a',roundId:'round-2XS4FGGP-1795000000-ab12',publicId:'2XS4FGGP',courseId:12345,teeId:7,hole:1,serverReady:true,serverRevision:9,...overrides});

test('READY persisted rounds with numeric provider IDs arm using canonical native bridge strings',()=>{
 const result=load().createWatchRoundDeliveryIntent(identity(),'member-a');
 assert.equal(result.eligible,true);
 assert.deepEqual(result.intent,{memberId:'member-a',roundId:'round-2XS4FGGP-1795000000-ab12',publicId:'2XS4FGGP',roundRevision:9,courseId:'12345',teeId:'7',holeNumber:1});
});

test('string course and tee IDs remain unchanged and safe integer IDs normalize deterministically',()=>{
 const result=load().createWatchRoundDeliveryIntent(identity({courseId:'stony-ford',teeId:'white'}),'member-a');
 assert.equal(result.eligible,true);
 assert.equal(result.intent.courseId,'stony-ford');
 assert.equal(result.intent.teeId,'white');
});

test('member/cache identity and malformed selections fail closed without a backend Watch-grant gate',()=>{
 const create=load().createWatchRoundDeliveryIntent;
 assert.deepEqual(create(null,'member-a'),{eligible:false,reason:'identity_missing'});
 assert.deepEqual(create(identity({memberId:'member-b'}),'member-a'),{eligible:false,reason:'member_mismatch'});
 assert.deepEqual(create(identity({publicId:'bad/course'}),'member-a'),{eligible:false,reason:'course_not_supported'});
 assert.equal(create(identity({serverReady:false,serverRevision:undefined}),'member-a').eligible,true,'provider permission and the encrypted cache authorize transfer; account-round grant is not required');
 assert.deepEqual(create(identity({hole:19}),'member-a'),{eligible:false,reason:'round_revision_invalid'});
 assert.deepEqual(create(identity({courseId:Number.MAX_SAFE_INTEGER+1}),'member-a'),{eligible:false,reason:'course_id_invalid'});
 assert.deepEqual(create(identity({teeId:'white/unsafe'}),'member-a'),{eligible:false,reason:'tee_id_invalid'});
 assert.equal(create(identity({serverRevision:-1}),'member-a').intent.roundRevision,0,'local course delivery does not depend on a backend round revision');
});

test('legacy phone rounds without a string public course ID cannot arm Watch delivery',()=>{
 const create=load().createWatchRoundDeliveryIntent;
 for(const publicId of [undefined,null,12345]){
  assert.deepEqual(create(identity({publicId}),'member-a'),{eligible:false,reason:'course_not_supported'});
 }
});

test('host arms the coordinator from the normalized eligibility result and records only the safe reason',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/createWatchRoundDeliveryIntent\(identity,memberId\)/);
 assert.match(host,/recordWatchV3Diagnostic\(memberId,'round_intent_blocked',result\.reason\)/);
 assert.match(host,/watchRoundRetry\.setIntent\(result\.intent\)/);
 assert.doesNotMatch(host,/typeof identity\.courseId!==\s*'string'\|\|typeof identity\.teeId!==\s*'string'/);
 assert.match(host,/member_auth_verification_failed/);
 assert.match(host,/authenticated_runtime_not_current/);
});


test('paired-nine round intent retains stable front tee and verified back-tee identity',()=>{
 const create=load().createWatchRoundDeliveryIntent;
 const result=create(identity({teeId:497961,backTeeId:497962,hole:10}),'member-a');
 assert.equal(result.eligible,true);assert.equal(result.intent.teeId,'497961');assert.equal(result.intent.backTeeId,'497962');assert.equal(result.intent.holeNumber,10);
 assert.deepEqual(create(identity({teeId:497961,backTeeId:497961}),'member-a'),{eligible:false,reason:'tee_id_invalid'});
});

test('a course map can resume only the same pending active round and tee',()=>{
 const matches=load().watchCourseMapMatchesActiveRound;
 const context={publicId:'2XS4FGGP',teeOptions:[{courseId:12345,teeId:7,backTeeId:8}]};
 assert.equal(matches(context,identity({hole:10,backTeeId:8})),true);
 assert.equal(matches(context,identity({publicId:'OTHER'})),false);
 assert.equal(matches(context,identity({teeId:9,backTeeId:8})),false);
 assert.equal(matches(context,identity({backTeeId:9})),false);
 assert.equal(matches(context,null),false);
 const screen=fs.readFileSync(new URL('../soulgolf/memberCourses/MemberCoursesScreen.tsx',import.meta.url),'utf8');
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(screen,/state\.map,course=state\.selected/);assert.match(screen,/onStartRoundWatchDelivery\(context\)/);
 assert.match(screen,/watchRoundIdentity\?:Readonly/);assert.match(screen,/\[state\.map,state\.selected,watchRoundIdentity,onStartRoundWatchDelivery\]/,'restored round publication retries the map-ready handoff even when the map is unchanged');
 assert.match(host,/watchCourseMapMismatch\(mapContext,active\)/);
 assert.match(host,/if\(!mapContext\.explicitRetry&&!watchRoundRetry\.inspect\(\)\.hasIntent\)/,'map readiness cannot create a new Watch delivery intent');
 assert.match(host,/watchRoundRetry\.resume\(selected\.intent\)/);
 const diagnostics=fs.readFileSync(new URL('../soulgolf/watchV3RequestDiagnostics.ts',import.meta.url),'utf8');
 const native=fs.readFileSync(new URL('../native/SoulGolfDirectCacheWatchV3.swift',import.meta.url),'utf8');
 for(const stage of ['v2_map_ready_rejected','v2_map_ready_skipped','v2_map_ready_resume','course_discovery_started','course_discovery_returned','course_discovery_failed','course_acquisition_started','course_acquisition_returned','course_acquisition_failed']){assert.match(diagnostics,new RegExp(`'${stage}'`));assert.match(native,new RegExp(`"${stage}"`));}
});

test('map-ready diagnostics identify the first failed field without returning identity values',()=>{
 const {watchCourseMapMismatch}=load();
 const active={publicId:'PRIVATE',courseId:42,teeId:10,backTeeId:11};
 assert.equal(watchCourseMapMismatch({publicId:'OTHER',teeOptions:[]},active),'public_course_id_mismatch');
 assert.equal(watchCourseMapMismatch({publicId:'PRIVATE',teeOptions:[]},active),'map_tee_options_missing');
 assert.equal(watchCourseMapMismatch({publicId:'PRIVATE',teeOptions:[{courseId:42,teeId:10}]},active),'map_back_tee_id_mismatch');
 assert.equal(watchCourseMapMismatch({publicId:'PRIVATE',teeOptions:[{courseId:'42',teeId:'10',backTeeId:'11'}]},active),null);
});
