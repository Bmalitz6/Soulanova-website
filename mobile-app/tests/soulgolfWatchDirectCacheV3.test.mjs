import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash,sign} from 'node:crypto';
import {Buffer} from 'node:buffer';

const sha=value=>createHash('sha256').update(value).digest('hex');
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const now=Date.now();
const holes=Array.from({length:18},(_,i)=>({id:'fixture-hole-'+(i+1),number:i+1,par:[4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4][i],scorecardDistance:310+i*5,distanceUnit:'yd'}));
const snapshotHash=sha('soulgolf.scorecard-watch.v2.round18.snapshot.v1\n'+holes.map(h=>h.number+'\tS'+Buffer.byteLength(h.id)+':'+h.id+'\t'+h.par+'\t'+h.scorecardDistance*1000+'\t'+h.distanceUnit+'\n').join(''));

function makeIssuerCase(dir,{name='valid',mutateAuth={},mutateProof={},afterSequence=0,afterPairRevision=0,afterRoundRevision=0,seen=[],wrongProofKey=false,wrongCert=false,nowMS=now}={}){
 const caKey=readFileSync(path.join(dir,'ca.key'));
 const leafKey=readFileSync(path.join(dir,wrongProofKey?'other-phone.key':'phone.key')),leafDER=readFileSync(path.join(dir,wrongCert?'other-phone.der':'phone.der'));
 const certHash=sha(readFileSync(path.join(dir,'phone.der')));
 const deadlines={sourceExpiresAt:nowMS+600000,sourceAccessValidUntil:nowMS+500000,pairValidUntil:nowMS+400000,roundValidUntil:nowMS+300000,entitlementAccessUntil:nowMS+250000};
 const auth={schemaVersion:'soulgolf.scorecard-watch.authorization.v3',memberScope:'fixture-member',phoneInstallationScope:'fixture-phone-install',phoneCertificateSHA256:certHash,watchInstallationScope:'watch-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',pairingBindingSHA256:'b'.repeat(64),pairGeneration:1,pairRevision:2,roundId:'round-fixture',roundRevision:8,sequence:7,courseId:'fixture-course',teeId:'fixture-tee',holeCount:18,holesSnapshotSHA256:snapshotHash,sourcePermissionSHA256:'1'.repeat(64),sourceAcquisitionSHA256:'2'.repeat(64),sourceNormalizedSHA256:'3'.repeat(64),sourceFetchedAt:nowMS-60000,...deadlines,providerId:'STRACKA_GI',sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2',sourceAccessSHA256:'a'.repeat(64),sourceAccessSignerKeyId:'c'.repeat(64),entitlementRevision:4,providerUpdateRevision:0,issuedAt:nowMS-100,expiresAt:nowMS+250000,dataTransferMode:'paired-phone-direct-volatile',watchPersistence:false,serverCourseDataPersistence:false,providerRequests:0,paidRequestsAuthorized:0,...mutateAuth};
 const authBytes=Buffer.from(JSON.stringify(auth)),signedAuthorization={algorithm:'ECDSA-SHA256',payloadBase64:authBytes.toString('base64'),signatureBase64:sign('sha256',authBytes,caKey).toString('base64')};
 const nonce=Buffer.from('direct-v3-fixture-challenge-nonce').toString('base64');
 const proof={schemaVersion:'soulgolf.scorecard-watch.cache-proof.v3',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.scorecard-watch.authorization.v3',challengeId:'A'.repeat(24),challengeNonceSHA256:sha(Buffer.from(nonce,'base64')),challengePayloadSHA256:'d'.repeat(64),memberScope:auth.memberScope,phoneInstallationScope:auth.phoneInstallationScope,phoneCertificateSHA256:auth.phoneCertificateSHA256,watchInstallationScope:auth.watchInstallationScope,pairingBindingSHA256:auth.pairingBindingSHA256,pairGeneration:auth.pairGeneration,pairRevision:auth.pairRevision,roundId:auth.roundId,roundRevision:auth.roundRevision,sequence:auth.sequence,courseId:auth.courseId,teeId:auth.teeId,holeCount:18,holesSnapshotSHA256:auth.holesSnapshotSHA256,sourcePermissionSHA256:auth.sourcePermissionSHA256,sourceAcquisitionSHA256:auth.sourceAcquisitionSHA256,sourceNormalizedSHA256:auth.sourceNormalizedSHA256,sourceFetchedAt:auth.sourceFetchedAt,sourceExpiresAt:auth.sourceExpiresAt,sourceAccessValidUntil:auth.sourceAccessValidUntil,sourceAccessSchemaVersion:auth.sourceAccessSchemaVersion,sourceAccessSHA256:auth.sourceAccessSHA256,sourceAccessSignerKeyId:auth.sourceAccessSignerKeyId,providerId:auth.providerId,entitlementRevision:auth.entitlementRevision,providerUpdateRevision:auth.providerUpdateRevision,pairValidUntil:auth.pairValidUntil,roundValidUntil:auth.roundValidUntil,entitlementAccessUntil:auth.entitlementAccessUntil,issuedAt:nowMS-200,expiresAt:auth.expiresAt,watchPersistence:false,serverCourseDataPersistence:false,providerRequests:0,paidRequestsAuthorized:0,...mutateProof};
 const proofBytes=Buffer.from(JSON.stringify(canonical(proof))),phoneProof={algorithm:'ECDSA-SHA256',payloadBase64:proofBytes.toString('base64'),signatureBase64:sign('sha256',proofBytes,leafKey).toString('base64')};
 const message={type:'soulgolf.watch.scorecard.v3',action:'upsertAuthorizedRound18',signedAuthorization,phoneProof,phoneCertificateDERBase64:leafDER.toString('base64'),courseData:{courseId:auth.courseId,teeId:auth.teeId,holes,holesSnapshotSHA256:snapshotHash}};
 return{name,accept:name==='valid',message,expected:{now:nowMS,afterSequence,afterPairRevision,afterRoundRevision,ownerMember:'fixture-member',watchScope:auth.watchInstallationScope,pairingBindingSHA256:auth.pairingBindingSHA256,seen}};
}

test('native Watch V3 verifier accepts only an ephemeral, recipient-bound signed 18-hole packet',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'soulgolf-direct-v3-fixtures-'));
 try{
  execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,'ca.key')]);
  execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',path.join(dir,'ca.key'),'-subj','/CN=Fixture V3 CA','-days','2','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign','-out',path.join(dir,'ca.pem')]);
  execFileSync('/usr/bin/openssl',['x509','-in',path.join(dir,'ca.pem'),'-outform','DER','-out',path.join(dir,'ca.der')]);
  for(const suffix of ['phone','other-phone']){
   execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,suffix+'.key')]);
   execFileSync('/usr/bin/openssl',['req','-new','-key',path.join(dir,suffix+'.key'),'-subj','/CN='+suffix,'-out',path.join(dir,suffix+'.csr')]);
   const ext=path.join(dir,suffix+'.ext');
   writeFileSync(ext,'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n');
   execFileSync('/usr/bin/openssl',['x509','-req','-in',path.join(dir,suffix+'.csr'),'-CA',path.join(dir,'ca.pem'),'-CAkey',path.join(dir,'ca.key'),'-CAcreateserial','-days','2','-extfile',ext,'-out',path.join(dir,suffix+'.pem')]);
   execFileSync('/usr/bin/openssl',['x509','-in',path.join(dir,suffix+'.pem'),'-outform','DER','-out',path.join(dir,suffix+'.der')]);
  }
  const valid=makeIssuerCase(dir),authHash=sha(Buffer.from(valid.message.signedAuthorization.payloadBase64,'base64'));
  const cases=[valid,
   makeIssuerCase(dir,{name:'replay-sequence',afterSequence:7}),
   makeIssuerCase(dir,{name:'replay-signed-authorization',seen:[authHash]}),
   makeIssuerCase(dir,{name:'stale-pair-revision',afterPairRevision:3}),
   makeIssuerCase(dir,{name:'stale-round-revision',afterRoundRevision:9}),
   makeIssuerCase(dir,{name:'wrong-owner',mutateAuth:{memberScope:'other-member'}}),
   makeIssuerCase(dir,{name:'expired-source',mutateAuth:{sourceExpiresAt:now-1,expiresAt:now-1}}),
   makeIssuerCase(dir,{name:'tampered-facts',mutateAuth:{holesSnapshotSHA256:'9'.repeat(64)}}),
   makeIssuerCase(dir,{name:'bad-phone-signature',wrongProofKey:true}),
   makeIssuerCase(dir,{name:'wrong-phone-certificate',wrongCert:true}),
   makeIssuerCase(dir,{name:'proof-mismatch',mutateProof:{teeId:'another-tee'}})];
  const badIssuerSignature=makeIssuerCase(dir,{name:'tampered-issuer-signature'});
  const signatureBytes=Buffer.from(badIssuerSignature.message.signedAuthorization.signatureBase64,'base64');signatureBytes[0]^=1;
  badIssuerSignature.message.signedAuthorization.signatureBase64=signatureBytes.toString('base64');badIssuerSignature.accept=false;cases.push(badIssuerSignature);
  const fixture=path.join(dir,'cases.json'),binary=path.join(dir,'v3-watch-harness'),caDER=readFileSync(path.join(dir,'ca.der'));
  writeFileSync(fixture,JSON.stringify({caDERBase64:caDER.toString('base64'),caSHA256:sha(caDER),cases}),{mode:0o600});
  const repo=path.resolve(new URL('../..',import.meta.url).pathname);
  execFileSync('/usr/bin/swiftc',['watchos/WorkoutTimeline.swift','mobile-app/tests/native-scorecard-watch-direct-v3/main.swift','-o',binary],{cwd:repo,stdio:'pipe'});
  assert.match(execFileSync(binary,[fixture],{encoding:'utf8'}),/PASS: 12 V3 Watch verifier cases/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('V3 sender reads the encrypted cache, preserves signed V2 evidence and uses reachable-only direct send',()=>{
 const access=readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 assert.match(access,/restoreCloud\(publicId:\"2XS4FGGP\",pinnedSigners:pins/);
 const cache=readFileSync(new URL('../native/SoulGolfDeviceCourseCache.swift',import.meta.url),'utf8');
 assert.match(cache,/signedAccessDecision:\s*proof,\s*signedAccessSignerKeyId:\s*decision\.signerKeyId/);
 assert.match(access,/verifyTransportProof/);
 assert.match(access,/session\.activationState == \.activated,session\.isPaired,session\.isWatchAppInstalled,session\.isReachable/);
 assert.match(access,/session\.sendMessage\(message/);
 assert.doesNotMatch(access,/transferUserInfo|transferFile|updateApplicationContext/);
 const host=readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');
 assert.match(host,/runDirectCacheWatchV3/);
 assert.doesNotMatch(host,/sendPermittedDerivedWatchHole/);
 const build=readFileSync(new URL('../tools/owner-field-test-build-env.mjs',import.meta.url),'utf8');
 assert.match(build,/directCacheWatchV3 \? 'YES' : 'NO'/);
 assert.match(build,/directCacheWatchV3Enabled \? 'true' : 'false'/);
 assert.match(readFileSync(new URL('../soulgolf/directCacheWatchV3.ts',import.meta.url),'utf8'),/soulgolf\.direct-cache-watch-v3\.owner-development-enabled/);
});
