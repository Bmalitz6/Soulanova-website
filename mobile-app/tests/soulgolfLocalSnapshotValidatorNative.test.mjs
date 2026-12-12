import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';

test('production Swift local validator restores signed encrypted cache without Watch APIs and rejects bad evidence',()=>{
 const output=execFileSync('python3',['tests/native-cache/run.py'],{encoding:'utf8',timeout:240_000});
 assert.match(output,/PASS cache restart\/encryption\/member isolation/);
 assert.match(output,/PASS native direct-cache snapshot validator: disconnected, unreachable, powered-off, signed binding, expiry and schema checks/);
 assert.match(output,/PASS native Build 79 gate separation: local signed-cache validation runs with Watch V3 and acquisition disabled; Watch delivery remains closed/);
 const validator=fs.readFileSync('native/SoulGolfLocalCourseSnapshotValidator.swift','utf8');
 assert.doesNotMatch(validator,/WatchConnectivity|WCSession|readinessState|pairingProof|reachability/);
 assert.match(validator,/cache\.restoreCloud\(/);
 assert.match(validator,/SoulGolfDirectCacheWatchV3\.snapshot\(/);
});

test('diagnostic-only owner entry is isolated from automatic V2 acquisition and Watch delivery while normal member auth remains required',()=>{
 const app=fs.readFileSync('App.tsx','utf8'),host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');
 assert.match(app,/requestGolfOwnerEntry\(supabase,[\s\S]*setScreen\('golfDiagnostics'\)/);
 assert.match(app,/screen === 'golfDiagnostics'[\s\S]{0,500}diagnosticOnly\/>/);
 assert.match(host,/await link\.boundary\.verify\(\)/);
 assert.match(host,/const syncPhoneRound=useCallback\(async\(round:FieldRound,currentHole:number\)=>\{\s*if\(diagnosticOnly\)return\{ok:false as const,reason:'not-configured' as const\}/);
 assert.match(host,/const startPhoneRound=useCallback\(async\(round:FieldRound,currentHole:number\)=>\{\s*if\(diagnosticOnly\)return\{ok:false as const,reason:'not-configured' as const\}/);
 assert.match(host,/const loadPhoneRoundHistory=useCallback\(async\(\)=>\{\s*if\(diagnosticOnly\)return\{ok:false as const,reason:'not-configured' as const\}/);
 assert.match(host,/readMemberPhoneRounds\(storage,\{memberId,currentMember:currentMemberId,sessionCurrent:/);
 assert.match(host,/initialView: diagnosticOnly\?'development':'home'/);
 assert.match(host,/if\(diagnosticOnly\)return;[\s\S]*watchRoundRetry\.setHandlers/);
 assert.match(host,/const resumeWatchRoundDelivery=useCallback\(\(\)=>\{\s*void \(async\(\)=>\{\s*if\(diagnosticOnly\)return/,'diagnostic-only navigation does not start V2 Watch delivery');
 assert.match(host,/if\(diagnosticOnly\)return;[\s\S]*subscribeWatchWorkout/);
 assert.match(host,/if\(diagnosticOnly\)return;[\s\S]*setIntent\(result\.intent\)/);
 assert.match(host,/useEffect\(\(\)=>\{\s*if\(diagnosticOnly\)return;[\s\S]{0,100}const host=\{\.\.\.outlineHost/,'member course/provider discovery setup is not reached by diagnostics');
 assert.match(host,/if\(diagnosticOnly\)return\{ok:false as const,reason:'not-configured' as const\}/,'round sync, start and history callbacks fail closed in diagnostic mode');
 assert.match(host,/diagnosticOnly \? <>[\s\S]*OwnerCourseSnapshotDiagnostic[\s\S]*OwnerWatchV3RequestDiagnostic[\s\S]*: <>/);
 assert.match(host,/Development: \(\) => diagnosticOnly \?/);
 assert.doesNotMatch(host,/diagnosticOnly \? <>[\s\S]{0,500}OwnerWatchReadinessDiagnostic/);
 const entry=fs.readFileSync('soulgolf/ownerPreview.ts','utf8');
 const ownerEntry=entry.slice(entry.indexOf('export async function requestGolfOwnerEntry'),entry.indexOf('\n}',entry.indexOf('export async function requestGolfOwnerEntry'))+2);
 assert.match(ownerEntry,/await auth\.verify\(\)/,'normal online member verification remains required');
 assert.doesNotMatch(ownerEntry,/deviceCacheWatchV3Challenge|renewProfileV3|authorize|sendAuthorized|NativeModules/);
});

test('real delivery still requires strict pairing readiness; diagnostics use no WatchConnectivity readiness path',()=>{
 const access=fs.readFileSync('native/SoulGolfDeviceCacheAccess.swift','utf8'),gate=fs.readFileSync('native/SoulGolfV3PairingReadiness.swift','utf8');
 const local=access.slice(access.indexOf('private func directV3ReadCache('),access.indexOf('private func directV3RestoreCacheRead('));
 const profileAndPair=access.slice(access.indexOf('private func directV3Read(member:'),access.indexOf('private static func identityCertificate'));
 const delivery=access.slice(access.indexOf('func directV3Send('),access.indexOf('\n func commit('));
 const diagnostic=access.slice(access.indexOf('func directV3SnapshotValidation('),access.indexOf('func directV3Challenge('));
 assert.match(access,/private func load\(_ member: String, clearPairingOnMemberChange: Bool = true, allowInvalidProfileForRevocationProbe: Bool = false\)/);
 assert.match(local,/load\(member, clearPairingOnMemberChange: false\)/,'local snapshot validation must not clear or rewrite the existing Watch pairing proof');
 assert.doesNotMatch(local,/SoulGolfPairedWatch|readinessState|WCSession/);
 assert.doesNotMatch(diagnostic,/SoulGolfPairedWatch|readinessState|WCSession|URLSession|renewProfileV3|Challenge\(|Authorize\(|directV3Send/);
 assert.match(profileAndPair,/allowProfileRenewal \? SoulGolfPairedWatch\.readinessState\(requireReachable:false\) : SoulGolfPairedWatch\.readinessState\(\)/,
   'profile renewal may skip current reachability, while the normal delivery reader keeps its strict default');
 assert.match(delivery,/directV3Read\(member:member,courseId:courseId,teeId:teeId\)/,
   'actual packet delivery must use the strict default and cannot opt into the renewal-only pairing policy');
 assert.match(profileAndPair,/case \.watchUnreachable: throw DirectWatchSnapshotFailure\.pairingWatchUnreachable/);
 assert.match(profileAndPair,/case \.proofNotReceived: throw DirectWatchSnapshotFailure\.pairingProofMissing/);
 assert.match(gate,/guard reachable else \{ return \.watchUnreachable \}/);
 assert.match(gate,/guard paired else \{ return \.watchNotPaired \}/);
 const module=fs.readFileSync('ios/mobileapp/SoulGolfTransientModule.swift','utf8'),bridge=fs.readFileSync('ios/mobileapp/SoulGolfTransientBridge.m','utf8');
 assert.match(bridge,/#if defined\(SOULGOLF_OWNER_FIELD_TEST\)[\s\S]*deviceCacheValidateAuthorizedSnapshot/);
 assert.match(access,/SoulGolfLocalSnapshotGatePolicy\.permitsCacheRead\([\s\S]*ownerDiagnosticReadOnly\s*:\s*ownerDiagnosticReadOnly/);
 assert.match(access,/profileRenewalEnabled:\s*false[\s\S]*func directV3ValidateLocalSnapshot/,
   'owner snapshot diagnostic uses only its local-validation gate, not the profile-renewal flag');
 assert.match(access,/func directV3ValidateLocalSnapshot\([\s\S]*ownerDiagnosticReadOnly:true/);
 const memberPreflight=module.slice(module.indexOf('func deviceCacheValidateAuthorizedSnapshot('),module.indexOf('func deviceCacheWatchV3Challenge('));
 assert.match(memberPreflight,/ownerLocalSnapshotValidationAllowed\([\s\S]*directV3ValidateLocalSnapshot/);
 assert.doesNotMatch(memberPreflight,/SoulGolfDirectCacheWatchV3Enabled|URLSession|renewProfileV3|Challenge\(|Authorize\(|sendAuthorized/);
});
