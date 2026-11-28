import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource(390,844).load('soulgolf/watchRoundIntent.ts');
const identity=(overrides={})=>({memberId:'member-a',roundId:'round-2XS4FGGP-1795000000-ab12',publicId:'2XS4FGGP',courseId:12345,teeId:7,serverReady:true,serverRevision:9,...overrides});

test('READY persisted rounds with numeric provider IDs arm using canonical native bridge strings',()=>{
 const result=load().createWatchRoundDeliveryIntent(identity(),'member-a');
 assert.equal(result.eligible,true);
 assert.deepEqual(result.intent,{memberId:'member-a',roundId:'round-2XS4FGGP-1795000000-ab12',roundRevision:9,courseId:'12345',teeId:'7'});
});

test('string course and tee IDs remain unchanged and safe integer IDs normalize deterministically',()=>{
 const result=load().createWatchRoundDeliveryIntent(identity({courseId:'stony-ford',teeId:'white'}),'member-a');
 assert.equal(result.eligible,true);
 assert.equal(result.intent.courseId,'stony-ford');
 assert.equal(result.intent.teeId,'white');
});

test('identity, readiness, malformed and unsafe provider IDs fail closed with a specific sanitized reason',()=>{
 const create=load().createWatchRoundDeliveryIntent;
 assert.deepEqual(create(null,'member-a'),{eligible:false,reason:'identity_missing'});
 assert.deepEqual(create(identity({memberId:'member-b'}),'member-a'),{eligible:false,reason:'member_mismatch'});
 assert.deepEqual(create(identity({publicId:'other'}),'member-a'),{eligible:false,reason:'course_not_supported'});
 assert.deepEqual(create(identity({serverReady:false}),'member-a'),{eligible:false,reason:'server_revision_unconfirmed'});
 assert.deepEqual(create(identity({courseId:Number.MAX_SAFE_INTEGER+1}),'member-a'),{eligible:false,reason:'course_id_invalid'});
 assert.deepEqual(create(identity({teeId:'white/unsafe'}),'member-a'),{eligible:false,reason:'tee_id_invalid'});
 assert.deepEqual(create(identity({serverRevision:-1}),'member-a'),{eligible:false,reason:'round_revision_invalid'});
});

test('host arms the coordinator from the normalized eligibility result and records only the safe reason',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/createWatchRoundDeliveryIntent\(identity,memberId\)/);
 assert.match(host,/recordWatchV3Diagnostic\(memberId,'round_intent_blocked',result\.reason\)/);
 assert.match(host,/watchRoundRetry\.setIntent\(result\.intent\)/);
 assert.doesNotMatch(host,/typeof identity\.courseId!==\s*'string'\|\|typeof identity\.teeId!==\s*'string'/);
 assert.match(host,/member_session_verification_failed/);
 assert.match(host,/member_session_read_failed/);
 assert.match(host,/nativeSnapshotFailureDiagnostic\(error\)/);
 assert.match(host,/challenge_stage_failed/);
});
