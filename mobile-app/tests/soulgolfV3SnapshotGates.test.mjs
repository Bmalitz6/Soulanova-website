import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

test('native V3 snapshot checks distinguish temporary pairing readiness from invalid binding and verify exact Stony unit evidence',()=>{
 const root=path.resolve(new URL('..',import.meta.url).pathname),dir=mkdtempSync(path.join(tmpdir(),'soulgolf-v3-snapshot-gates-'));
 try{
  const binary=path.join(dir,'verify');
  execFileSync('/usr/bin/xcrun',['swiftc','native/SoulGolfV3PairingReadiness.swift','native/SoulGolfStonyYardReview.swift',
   'tests/native-v3-snapshot-gates/main.swift','-o',binary],{cwd:root,stdio:'pipe'});
  assert.match(execFileSync(binary,{encoding:'utf8'}),/PASS: 13 native pairing and source-unit snapshot gate cases/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('native diagnostics expose only allowlisted pairing readiness and source-unit evidence codes',()=>{
 const root=path.resolve(new URL('..',import.meta.url).pathname),diagnostics=readFileSync(path.join(root,'soulgolf/nativeSnapshotFailureDiagnostic.ts'),'utf8');
 for(const code of ['snapshot_pairing_session_inactive','snapshot_pairing_watch_unreachable','snapshot_pairing_proof_missing','snapshot_pairing_proof_stale','snapshot_source_unit_evidence'])assert.match(diagnostics,new RegExp(code));
 const access=readFileSync(path.join(root,'native/SoulGolfDeviceCacheAccess.swift'),'utf8');
 assert.match(access,/guard pair\.watchInstallation\.range/);
 assert.match(access,/case \.proofStale: throw DirectWatchSnapshotFailure\.pairingProofStale/);
 assert.match(access,/guard pair\.watchInstallation\.range/);
 const bridge=readFileSync(path.join(root,'ios/mobileapp/SoulGolfTransientModule.swift'),'utf8');
 const deliverySnapshot=bridge.slice(bridge.indexOf('func deviceCacheWatchV3Snapshot('),bridge.indexOf('func deviceCacheWatchV3ValidateSnapshot('));
 const snapshotDiagnostic=bridge.slice(bridge.indexOf('func deviceCacheWatchV3ValidateSnapshot('),bridge.indexOf('func deviceCacheWatchV3Challenge('));
 assert.match(deliverySnapshot,/failure\.transientPairingReadiness,attemptsRemaining>0/,'delivery preparation retains its bounded pairing-proof retry');
 assert.doesNotMatch(snapshotDiagnostic,/SoulGolfPairedWatch|WCSession|transientPairingReadiness|DispatchQueue\.main\.asyncAfter/);
 const snapshot=readFileSync(path.join(root,'native/SoulGolfDirectCacheWatchV3.swift'),'utf8');
 assert.match(snapshot,/SoulGolfStonyYardReview\.reviewedUnit\(/);
 assert.match(snapshot,/normalizedSHA256: read\.record\.normalizedSHA256/,'owner review never rewrites the signed source hash');
 const paired=readFileSync(path.join(root,'native/SoulGolfPairedWatch.swift'),'utf8');
 assert.match(paired,/SoulGolfV3PairingReadiness\.failure/);
 assert.match(paired,/static func readinessState\(/);
 assert.match(paired,/if case let \.ready\(pair\) = readinessState\(now: now\)/);
 const cacheReader=access.slice(access.indexOf('private func directV3ReadCache('),access.indexOf('private func directV3RestoreCacheRead('));
 const deliveryReader=access.slice(access.indexOf('private func directV3Read(member:'),access.indexOf('private static func identityCertificate'));
 assert.doesNotMatch(cacheReader,/SoulGolfPairedWatch|readinessState|WCSession/);
 assert.match(deliveryReader,/SoulGolfPairedWatch\.readinessState\(\)/);
});
