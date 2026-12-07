import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {programVisualSource} from './support/programVisualSource.mjs';

const load=()=>programVisualSource().load('soulgolf/nativeSnapshotFailureDiagnostic.ts');

test('native snapshot failure diagnostics map only explicitly allowlisted native codes',()=>{
 const {nativeSnapshotFailureDiagnostic:map}=load();
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_COURSE_SELECTION',message:'private data'}),'snapshot_course_or_tee_selection');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_ENCRYPTED_CACHE_OR_ACCESS'}),'snapshot_encrypted_cache_or_signed_access');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_SOURCE_FACTS'}),'snapshot_source_permission_or_course_facts');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_SOURCE_EVIDENCE'}),'snapshot_source_evidence');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_COURSE_FACTS'}),'snapshot_course_facts');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_HOLE_IDENTITY'}),'snapshot_hole_identity');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_TRUST_ANCHOR'}),'snapshot_trust_anchor');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_SUSPENDED'}),'snapshot_cache_access_suspended');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_CACHE_EXPIRED'}),'snapshot_cache_expired');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_TRUSTED_CLOCK'}),'snapshot_trusted_clock');
 assert.equal(map({code:'GOLF_WATCH_V3_PAIRING_PROOF_STALE'}),'snapshot_pairing_proof_stale');
 assert.equal(map({code:'GOLF_WATCH_V3_PAIRING_WATCH_UNREACHABLE'}),'snapshot_pairing_watch_unreachable');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_SOURCE_UNIT_EVIDENCE'}),'snapshot_source_unit_evidence');
 assert.equal(map({code:'GOLF_WATCH_V3_SNAPSHOT_EXPIRY'}),'snapshot_expiry');
  const selectionMappings={
    GOLF_WATCH_V3_SELECTION_REQUESTED_IDENTITY_INVALID:'snapshot_selection_requested_identity_invalid',
    GOLF_WATCH_V3_SELECTION_CACHE_SELECTION_MISSING:'snapshot_selection_cache_selection_missing',
    GOLF_WATCH_V3_SELECTION_CACHE_SELECTION_IDENTITY_MISMATCH:'snapshot_selection_cache_identity_mismatch',
    GOLF_WATCH_V3_SELECTION_CACHE_SELECTION_TEE_PAIR_MISMATCH:'snapshot_selection_cache_tee_pair_mismatch',
    GOLF_WATCH_V3_SELECTION_TEE_CARD_TABLE_INVALID:'snapshot_selection_tee_card_table_invalid',
    GOLF_WATCH_V3_SELECTION_TEE_CARD_MISSING:'snapshot_selection_tee_card_missing',
    GOLF_WATCH_V3_SELECTION_TEE_CARD_AMBIGUOUS:'snapshot_selection_tee_card_ambiguous',
    GOLF_WATCH_V3_SELECTION_TEE_CARD_IDENTITY_MISMATCH:'snapshot_selection_tee_card_identity_mismatch',
    GOLF_WATCH_V3_SELECTION_TEE_CARD_HOLE_COUNT_INVALID:'snapshot_selection_tee_card_hole_count_invalid',
    GOLF_WATCH_V3_SELECTION_TEE_PAIR_INCOMPLETE:'snapshot_selection_tee_pair_incomplete',
    GOLF_WATCH_V3_SELECTION_TEE_PAIR_IDENTITY_MISMATCH:'snapshot_selection_tee_pair_identity_mismatch',
    GOLF_WATCH_V3_SELECTION_TEE_PAIR_CARD_INVALID:'snapshot_selection_tee_pair_card_invalid',
    GOLF_WATCH_V3_SELECTION_TEE_PAIR_HOLE_ASSOCIATION_INVALID:'snapshot_selection_tee_pair_hole_association_invalid',
  };
  for(const [code,expected] of Object.entries(selectionMappings))assert.equal(map({code}),expected,code);
 assert.equal(map({code:'SOME_UNEXPECTED_NATIVE_ERROR',message:'do not persist'}),'native_cache_snapshot_failed');
 assert.equal(map(new Error('do not persist')),'native_cache_snapshot_failed');
 assert.equal(map(null),'native_cache_snapshot_failed');
});

test('snapshot bridge preserves failure classification without exposing native descriptions',()=>{
 const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 const validation=fs.readFileSync(new URL('../soulgolf/ownerCourseSnapshotValidation.ts',import.meta.url),'utf8');
 const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
 const native=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 assert.match(validation,/nativeSnapshotFailureDiagnostic\(error\)/);
 assert.doesNotMatch(validation,/failureStage:\^GOLF_WATCH_V3_/,'bridge failures are mapped to the finite allowlist instead of exposing raw native error codes');
 assert.doesNotMatch(host,/recordWatchV3Diagnostic\([^\n]*localizedDescription/);
 assert.match(bridge,/catch let failure as SoulGolfDeviceCacheAccess\.DirectWatchSnapshotFailure/);
 assert.match(bridge,/failure\.diagnosticCode,"The existing Stony Ford course access could not be verified\."/);
 assert.match(native,/case \.signerPin: return "GOLF_WATCH_V3_SNAPSHOT_SIGNER_PIN"/);
 assert.match(native,/case \.phoneCertificate: return "GOLF_WATCH_V3_SNAPSHOT_PHONE_CERTIFICATE"/);
 assert.match(native,/case \.expired: throw DirectWatchSnapshotFailure\.cacheExpired/);
 assert.match(native,/case \.suspended: throw DirectWatchSnapshotFailure\.cacheAccessSuspended/);
 assert.match(native,/case \.clock: throw DirectWatchSnapshotFailure\.cacheClock/);
 assert.match(native,/case \.selection: return \.courseSelection/);
 const snapshot=fs.readFileSync(new URL('../native/SoulGolfDirectCacheWatchV3.swift',import.meta.url),'utf8');
 assert.match(snapshot,/else \{ throw Failure\.sourceEvidence \}/);
 assert.match(snapshot,/else \{ throw Failure\.expiry \}/);
 assert.match(snapshot,/else \{ throw Failure\.holeIdentity \}/);
 assert.match(snapshot,/else \{ throw Failure\.courseFacts \}/);
 assert.match(snapshot,/else \{ throw Failure\.schema \}/);
});

test('native V3 snapshot composes the existing explicit Stony Ford 9+9 tee pair and keeps failure reasons sanitized',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'soulgolf-v3-snapshot-pair-'));
 try{
  const root=path.resolve(new URL('..',import.meta.url).pathname),binary=path.join(dir,'snapshot-test');
  execFileSync('xcrun',['swiftc',
   path.join(root,'native/SoulGolfSourceID.swift'),
   path.join(root,'native/SoulGolfStonyYardReview.swift'),
   path.join(root,'native/SoulGolfDeviceCourseCache.swift'),
   path.join(root,'native/SoulGolfDirectCacheWatchV3.swift'),
   path.join(root,'tests/native-direct-cache-v3/main.swift'),'-o',binary],{cwd:root,timeout:240_000,stdio:'pipe'});
  assert.match(execFileSync(binary,[],{cwd:root,encoding:'utf8',timeout:20_000}),/PASS native direct-cache snapshot: paired 9\+9/);
  const source=fs.readFileSync(path.join(root,'native/SoulGolfDeviceCacheAccess.swift'),'utf8');
  assert.match(source,/case \.selectionDetail\(let detail\): return \.courseSelectionDetail\(detail\)/);
  const map=load().nativeSnapshotFailureDiagnostic;
  assert.equal(map({code:'GOLF_WATCH_V3_SELECTION_TEE_CARD_HOLE_COUNT_INVALID',message:'private IDs omitted'}),'snapshot_selection_tee_card_hole_count_invalid');
  assert.equal(map({code:'GOLF_WATCH_V3_SELECTION_TEE_PAIR_HOLE_ASSOCIATION_INVALID'}),'snapshot_selection_tee_pair_hole_association_invalid');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
