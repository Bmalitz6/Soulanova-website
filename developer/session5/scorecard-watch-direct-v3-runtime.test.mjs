import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {X509Certificate} from 'node:crypto';
import {Readable} from 'node:stream';
import {createScorecardWatchDirectV3NodeRoute,createV2WatchSourceEnvelopeVerifier,prepareScorecardWatchDirectV3Route,preflightScorecardWatchDirectV3Route} from './scorecard-watch-direct-v3-runtime.mjs';
import {createSoulGolfWatchDirectV3Issuer,SOULGOLF_WATCH_DIRECT_V3} from './soulgolf-watch-direct-v3-core.mjs';
import {signedMetadata,verifySignedMetadata} from './development-enrollment-v2.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const b64=b=>Buffer.from(b).toString('base64');
const sorted=v=>Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]))));
const MEMBER='10000000-0000-4000-8000-000000000001',INSTALL='test-phone',WATCH='watch-11111111-1111-4111-8111-111111111111';

async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'session5-watch-v3-runtime-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const run=args=>execFileSync('/usr/bin/openssl',args,{cwd:dir,stdio:'ignore'});
 run(['ecparam','-name','prime256v1','-genkey','-noout','-out','issuer.key']);
 run(['req','-new','-x509','-key','issuer.key','-out','issuer.crt','-days','1','-sha256','-subj','/CN=SESSION5-SYNTHETIC-ISSUER']);
 run(['ecparam','-name','prime256v1','-genkey','-noout','-out','phone.key']);
 run(['req','-new','-x509','-key','phone.key','-out','phone.crt','-days','1','-sha256','-subj','/CN=SESSION5-SYNTHETIC-PHONE']);
 run(['x509','-in','phone.crt','-outform','DER','-out','phone.der']);
 const caDER=new X509Certificate(await readFile(join(dir,'issuer.crt'))).raw,issuerKey=await readFile(join(dir,'issuer.key'));
 const phoneDER=await readFile(join(dir,'phone.der')),phoneKey=createPrivateKey(await readFile(join(dir,'phone.key')));
 const phoneCert=new X509Certificate(phoneDER),point=phoneCert.publicKey.export({format:'der',type:'spki'}).subarray(-65),now=Date.now();
 const fetched=now-1000,expires=fetched+365*24*60*60*1000,lease=now+6*60*60*1000,normalized='d'.repeat(64);
 const permission=signedMetadata({schemaVersion:'soulgolf.device-course-cache-permission.v1',sourceClass:'STRACKA_INTERNAL',publicId:'2XS4FGGP',
   memberScope:MEMBER,installationScope:INSTALL,acquisitionPolicySHA256:'a'.repeat(64),associationSourceSHA256:'b'.repeat(64),
   nativeIntegrationCommit:'c'.repeat(40),endpoint:'/courses/getCourseGroupDetail',issuedAt:fetched-2000,requestNotBefore:fetched-1000,
   requestNotAfter:fetched+600000,maximumRetentionMs:365*24*60*60*1000,ownerEvidenceRef:'OWNER-DEVICE-CACHE-SECTION1-20261119',
   termsURL:'https://golfintelligence.com/terms-of-use/',permittedRepresentation:'soulgolf.complete-course-normalized.v1',
   devicePersistence:true,serverPersistence:false,deviceBackup:false,noAITransfer:true,paidRequestsAuthorized:0},issuerKey);
 const permissionPayload=verifySignedMetadata(permission,caDER),permissionHash=sha(Buffer.from(permission.payloadBase64,'base64'));
 const acquisition=signedMetadata({schemaVersion:'soulgolf.course-device-cache-acquisition.v1',publicId:'2XS4FGGP',memberScope:MEMBER,
   installationScope:INSTALL,permissionSHA256:permissionHash,normalizedSHA256:normalized,fetchedAt:fetched,expiresAt:expires,providerUpdateSequence:2},issuerKey);
 const accessSPKI=new X509Certificate(caDER).publicKey.export({format:'der',type:'spki'}),accessKeyId=sha(accessSPKI);
 const access=signedMetadata({schemaVersion:'soulgolf.course-cache-access.v2',decision:'allow',purge:false,signerKeyId:accessKeyId,
   decisionSequence:4,publicId:'2XS4FGGP',memberScope:MEMBER,installationScope:INSTALL,
   devicePublicKeyX963SHA256:sha(point),clientCertificateSHA256:sha(phoneDER),sourcePermissionSHA256:permissionHash,
   sourceAcquisitionSHA256:sha(Buffer.from(acquisition.payloadBase64,'base64')),bindingRevision:5,
   normalizedSHA256:normalized,providerUpdateSequence:2,checkedAt:now-500,courseFetchedAt:fetched,courseExpiresAt:expires,
   providerStatusActive:true,providerStatusRevision:3,memberActive:true,accountActive:true,deviceActive:true,
   memberEntitlementRevision:4,validUntil:lease,renewal:'on-authenticated-foreground-or-online-refresh',providerRequests:0,
   serverCoursePayloadPersistence:false},issuerKey);
 const context={memberScope:MEMBER,phoneInstallationScope:INSTALL,publicId:'2XS4FGGP',coursePayloadAvailable:false,
   phoneCertificateSHA256:sha(phoneDER),phonePublicKeyX963Base64:b64(point),phonePublicKeyX963SHA256:sha(point),
   phoneEnrollmentExpiresAt:new Date(lease).toISOString(),phoneCertificateExpiresAt:phoneCert.validTo,
   watchInstallationScope:WATCH,pairingBindingSHA256:'f'.repeat(64),pairGeneration:1,pairRevision:2,pairActive:true,pairValidUntil:lease,
   entitlementKey:'soulanova_all_access',entitlementActive:true,entitlementRevision:4,entitlementAccessUntil:lease,
   providerUpdateRevision:3,providerActive:true,roundId:'stony-round-1',roundRevision:8,roundValidUntil:lease,roundActive:true,
   selectedCourseId:'stony-course',selectedTeeId:'blue-tee',sourcePermissionSHA256:permissionHash,sourceNormalizedSHA256:normalized,
   sourceFetchedAt:fetched,sourceExpiresAt:expires,providerUpdateSequence:2};
 let sourceContextValidationCalls=0;
 const sourceVerify=createV2WatchSourceEnvelopeVerifier({sourceCA:caDER,
   accessSignerPins:[{keyId:accessKeyId,publicKeySPKIBase64:accessSPKI.toString('base64')}],
   validateVerifiedSource:({trustedContext,verifiedSource,now:checkedAt})=>{
     sourceContextValidationCalls++;
     if(checkedAt!==now||verifiedSource.cryptographicallyVerified!==true||
        verifiedSource.memberScope!==trustedContext.memberScope||verifiedSource.publicId!==trustedContext.publicId||
        verifiedSource.installationScope!==trustedContext.phoneInstallationScope||
        verifiedSource.sourcePermissionSHA256!==trustedContext.sourcePermissionSHA256||
        verifiedSource.sourceNormalizedSHA256!==trustedContext.sourceNormalizedSHA256||
        verifiedSource.sourceFetchedAt!==trustedContext.sourceFetchedAt||
        verifiedSource.sourceExpiresAt!==trustedContext.sourceExpiresAt||
        verifiedSource.sourceAccessSchemaVersion!=='soulgolf.course-cache-access.v2') throw Error('SYNTHETIC_TRUST_CONTEXT_REJECTED');
     return verifiedSource;
   },now:()=>now});
 let seq=0,consumed=false;
 const route=createScorecardWatchDirectV3NodeRoute({enabled:true,now:()=>now,
   verifyMember:async token=>token==='synthetic-bearer'?{id:MEMBER,is_anonymous:false}:null,
   loadTrustedContext:async()=>context,verifySourceEnvelopes:sourceVerify,
   sequenceStore:{reserve:async()=>++seq,finalize:async()=>true,consume:async()=>{if(consumed)return false;consumed=true;return true;}},
   signMetadata:async payload=>signedMetadata(payload,issuerKey),verifyChallenge:async envelope=>verifySignedMetadata(envelope,caDER,8192),
   pinnedCA:caDER,verifyEnrollment:async()=>true});
 const call=async(body,{peerDER=phoneDER}={})=>{
   const req=Readable.from(body===null?[]:[Buffer.from(JSON.stringify(body))]);req.method='POST';req.url='/session5/scorecard-watch-direct-v3';
   req.headers={authorization:'Bearer synthetic-bearer','content-type':'application/json'};
   req.socket={encrypted:true,authorized:true,getPeerCertificate:()=>({raw:peerDER})};
   const res={headersSent:false,statusCode:0,headers:{},writeHead(status,headers={}){this.statusCode=status;this.headers=headers;this.headersSent=true;},end(value=''){this.body=Buffer.from(value).toString('utf8');this.writableEnded=true;}};
   await route(req,res);return res;
 };
 const base={schemaVersion:'soulgolf.scorecard-watch.authorization-request.v3',installationScope:INSTALL,publicId:'2XS4FGGP',
   signedPermission:permission,signedAcquisition:acquisition,signedAccess:access};
 return {caDER,issuerKey,phoneKey,phoneDER,point,context,permissionPayload,base,call,now,lease,reserved:()=>seq,
   sourceContextValidationCalls:()=>sourceContextValidationCalls};
}

test('Development V3 endpoint can be mounted independently of static owner flags and still requires verified mTLS',async()=>{
 let calls=0;const off=createScorecardWatchDirectV3NodeRoute({enabled:false,loadTrustedContext:async()=>{calls++;}});
 const req=Readable.from([]);req.method='POST';req.url='/session5/scorecard-watch-direct-v3';req.headers={};req.socket={encrypted:true,authorized:true};
 const res={headersSent:false,writeHead(n){this.statusCode=n;this.headersSent=true;},end(v){this.body=String(v);}};
 await off(req,res);assert.equal(res.statusCode,423);assert.equal(calls,0);
 await assert.rejects(prepareScorecardWatchDirectV3Route({},{}),/WATCH_V3_TRUST_CONFIG_REQUIRED/);
 assert.throws(()=>createV2WatchSourceEnvelopeVerifier({sourceCA:Buffer.from('synthetic'),accessSignerPins:[{}],now:Date.now}),/WATCH_V3_SOURCE_TRUST_CONFIG_REQUIRED/);
});

test('V3 offline preflight validates protected providers while leaving config and listener off',async t=>{
 const f=await fixture(t),dir=await mkdtemp(join(tmpdir(),'session5-v3-startup-preflight-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const spki=new X509Certificate(f.caDER).publicKey.export({format:'der',type:'spki'}),keyId=sha(spki);
 const credentialsPath=join(dir,'credentials.json'),pinsPath=join(dir,'pins.json'),contextPath=join(dir,'context.mjs'),rpcPath=join(dir,'rpc.mjs');
 await writeFile(credentialsPath,JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',publishableKey:'sb_publishable_synthetic',secretKey:'sb_secret_synthetic123456'}),{mode:0o600});
 await writeFile(pinsPath,JSON.stringify({schemaVersion:'soulgolf.course-cache-access-signer-pins.v1',environment:'development',keys:[{keyId,publicKeySPKIBase64:b64(spki)}]}),{mode:0o600});
 await chmod(credentialsPath,0o600);await chmod(pinsPath,0o600);
 await writeFile(contextPath,`export function createSoulGolfWatchV2ContextAdapters(){return {verifyMember:async()=>null,loadTrustedDirectV3Context:async()=>null}}\nexport function verifyWatchDirectV3StartupAuthority({memberScope}){if(!memberScope)throw Error('SYNTHETIC_SCOPE_REQUIRED');return {schemaVersion:'soulgolf.watch-direct-v3.startup-authority.v1',providerStatus:'active',providerUpdateRevision:4,entitlementRevision:12,accessUntil:9999999999999,checkedAt:1,source:'verified_development_database'}}\nexport function validateVerifiedWatchDirectV3Source(){throw Error('synthetic only')}\n`);
 await writeFile(rpcPath,`export function createWatchDirectV3SequenceRpcCallbacks(){return {reserve:async()=>0,finalize:async()=>false,consume:async()=>false}}\n`);
 let requests=0;const config={scorecardWatchDirectV3:{enabled:false,ownerApproved:false,contextAdapterModulePath:contextPath,sequenceRpcModulePath:rpcPath,
   adapterCredentialsPath:credentialsPath,sourceAccessPinsPath:pinsPath,issuerSigningKey:'development-enrollment-ca'}};
 const result=await preflightScorecardWatchDirectV3Route(config,{ca:{raw:f.caDER},tlsDirectory:dir,profile:{memberScope:'SYNTHETIC-MEMBER'}},{fetchImpl:async()=>{requests++;throw Error('network forbidden');},checkStartupAuthority:true});
 assert.equal(result.ready,true);assert.equal(result.serviceAvailable,true);assert.equal(result.listenerStarted,false);assert.equal(result.providerRequests,0);
 assert.equal(result.databaseAuthorityChecks,1);assert.equal(result.startupAuthority.providerStatus,'active');
 assert.match(result.providerStatusSource,/Session4 authenticated Development DB startup authority/);assert.equal(requests,0);
 assert.equal(config.scorecardWatchDirectV3.enabled,false);assert.equal(config.scorecardWatchDirectV3.ownerApproved,false);
 const mounted=await prepareScorecardWatchDirectV3Route(config,{ca:{raw:f.caDER},tlsDirectory:dir},{fetchImpl:async()=>{requests++;throw Error('request-time fixture only');}});
 assert.equal(typeof mounted,'function','trusted adapters mount the handler despite legacy false flags');
 const badPins=JSON.parse(await readFile(pinsPath,'utf8'));badPins.keys[0].keyId='0'.repeat(64);await writeFile(pinsPath,JSON.stringify(badPins));await chmod(pinsPath,0o600);
 await assert.rejects(preflightScorecardWatchDirectV3Route(config,{ca:{raw:f.caDER},tlsDirectory:dir,profile:{memberScope:'SYNTHETIC-MEMBER'}}),/WATCH_V3_SOURCE_TRUST_CONFIG_REQUIRED/);
});

test('V3 preflight rejects a context adapter without authenticated trusted V3 context',async t=>{
 const f=await fixture(t),dir=await mkdtemp(join(tmpdir(),'session5-v3-startup-deny-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const spki=new X509Certificate(f.caDER).publicKey.export({format:'der',type:'spki'}),keyId=sha(spki);
 const credentialsPath=join(dir,'credentials.json'),pinsPath=join(dir,'pins.json'),contextPath=join(dir,'context.mjs'),rpcPath=join(dir,'rpc.mjs');
 await writeFile(credentialsPath,JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',publishableKey:'sb_publishable_synthetic',secretKey:'sb_secret_synthetic123456'}),{mode:0o600});
 await writeFile(pinsPath,JSON.stringify({schemaVersion:'soulgolf.course-cache-access-signer-pins.v1',environment:'development',keys:[{keyId,publicKeySPKIBase64:b64(spki)}]}),{mode:0o600});
 await chmod(credentialsPath,0o600);await chmod(pinsPath,0o600);
 await writeFile(contextPath,`export function createSoulGolfWatchV2ContextAdapters(){return {verifyMember:async()=>null}}\nexport function verifyWatchDirectV3StartupAuthority(){throw Error('must fail before authority read')}\nexport function validateVerifiedWatchDirectV3Source(){return null}\n`);
 await writeFile(rpcPath,`export function createWatchDirectV3SequenceRpcCallbacks(){return {reserve:async()=>0,finalize:async()=>false,consume:async()=>false}}\n`);
 await assert.rejects(preflightScorecardWatchDirectV3Route({scorecardWatchDirectV3:{enabled:false,ownerApproved:false,contextAdapterModulePath:contextPath,
   sequenceRpcModulePath:rpcPath,adapterCredentialsPath:credentialsPath,sourceAccessPinsPath:pinsPath,issuerSigningKey:'development-enrollment-ca'}},
   {ca:{raw:f.caDER},tlsDirectory:dir}),/WATCH_V3_PROVIDER_STATUS_CONTEXT_REQUIRED/);
});

test('V3 startup authority rejection stops preflight before listener activation',async t=>{
 const f=await fixture(t),dir=await mkdtemp(join(tmpdir(),'session5-v3-startup-authority-deny-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const spki=new X509Certificate(f.caDER).publicKey.export({format:'der',type:'spki'}),keyId=sha(spki);
 const credentialsPath=join(dir,'credentials.json'),pinsPath=join(dir,'pins.json'),contextPath=join(dir,'context.mjs'),rpcPath=join(dir,'rpc.mjs');
 await writeFile(credentialsPath,JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',publishableKey:'sb_publishable_synthetic',secretKey:'sb_secret_synthetic123456'}),{mode:0o600});
 await writeFile(pinsPath,JSON.stringify({schemaVersion:'soulgolf.course-cache-access-signer-pins.v1',environment:'development',keys:[{keyId,publicKeySPKIBase64:b64(spki)}]}),{mode:0o600});
 await chmod(credentialsPath,0o600);await chmod(pinsPath,0o600);
 await writeFile(contextPath,`export function createSoulGolfWatchV2ContextAdapters(){return {verifyMember:async()=>null,loadTrustedDirectV3Context:async()=>null}}\nexport function verifyWatchDirectV3StartupAuthority(){throw Object.assign(Error('synthetic inactive status'),{code:'WATCH_V3_STARTUP_AUTHORITY_REJECTED'})}\nexport function validateVerifiedWatchDirectV3Source(){return null}\n`);
 await writeFile(rpcPath,`export function createWatchDirectV3SequenceRpcCallbacks(){return {reserve:async()=>0,finalize:async()=>false,consume:async()=>false}}\n`);
 await assert.rejects(preflightScorecardWatchDirectV3Route({scorecardWatchDirectV3:{enabled:false,ownerApproved:false,contextAdapterModulePath:contextPath,
   sequenceRpcModulePath:rpcPath,adapterCredentialsPath:credentialsPath,sourceAccessPinsPath:pinsPath,issuerSigningKey:'development-enrollment-ca'}},
   {ca:{raw:f.caDER},tlsDirectory:dir,profile:{memberScope:'SYNTHETIC-MEMBER'}},{checkStartupAuthority:true}),{code:'WATCH_V3_STARTUP_AUTHORITY_REJECTED'});
});

test('mTLS HTTP bridge completes synthetic challenge, phone proof and signed authorization without course rows',async t=>{
 const f=await fixture(t),challengeRequest={...f.base,action:'challenge',courseId:'stony-course',teeId:'blue-tee',roundId:'stony-round-1',roundRevision:8,holesSnapshotSHA256:'9'.repeat(64)};
 const wrongPeer=await f.call(challengeRequest,{peerDER:f.caDER});assert.equal(wrongPeer.statusCode,403);
 const c=await f.call(challengeRequest);assert.equal(c.statusCode,200,c.body);const challengeEnvelope=JSON.parse(c.body).signedChallenge;
 const challenge=verifySignedMetadata(challengeEnvelope,f.caDER,8192);assert.equal(challenge.expiresAt-challenge.issuedAt,60000);
 const p={schemaVersion:SOULGOLF_WATCH_DIRECT_V3.proofSchema,canonicalization:'sorted-keys-utf8-v1',purpose:SOULGOLF_WATCH_DIRECT_V3.authSchema,
   challengeId:challenge.challengeId,challengeNonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),
   challengePayloadSHA256:sha(Buffer.from(challengeEnvelope.payloadBase64,'base64')),memberScope:MEMBER,phoneInstallationScope:INSTALL,
   phoneCertificateSHA256:f.context.phoneCertificateSHA256,watchInstallationScope:WATCH,pairingBindingSHA256:f.context.pairingBindingSHA256,
   pairGeneration:1,pairRevision:2,roundId:'stony-round-1',roundRevision:8,sequence:challenge.sequence,
   providerPublicId:challenge.providerPublicId,courseId:'stony-course',teeId:'blue-tee',
   holeCount:18,holesSnapshotSHA256:challenge.holesSnapshotSHA256,sourcePermissionSHA256:f.context.sourcePermissionSHA256,
   sourceAcquisitionSHA256:sha(Buffer.from(f.base.signedAcquisition.payloadBase64,'base64')),sourceNormalizedSHA256:f.context.sourceNormalizedSHA256,
   sourceFetchedAt:f.context.sourceFetchedAt,sourceExpiresAt:f.context.sourceExpiresAt,sourceAccessValidUntil:f.lease,
   sourceAccessSchemaVersion:challenge.sourceAccessSchemaVersion,sourceAccessSHA256:challenge.sourceAccessSHA256,
   sourceAccessSignerKeyId:challenge.sourceAccessSignerKeyId,providerId:'STRACKA_GI',entitlementRevision:4,
   providerUpdateRevision:3,pairValidUntil:f.lease,roundValidUntil:f.lease,entitlementAccessUntil:f.lease,
   issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt,watchPersistence:false,serverCourseDataPersistence:false,providerRequests:0,paidRequestsAuthorized:0};
 const proofBytes=sorted(p),proof={algorithm:'ECDSA-SHA256',payloadBase64:b64(proofBytes),signatureBase64:b64(sign('sha256',proofBytes,f.phoneKey))};
 const response=await f.call({...f.base,action:'authorize',signedChallenge:challengeEnvelope,phoneProof:proof});assert.equal(response.statusCode,200,response.body);
 const body=JSON.parse(response.body),authorization=verifySignedMetadata(body.signedAuthorization,f.caDER,16384);
 assert.equal(authorization.expiresAt,f.lease);assert.ok(authorization.expiresAt>challenge.expiresAt);
 assert.equal(body.context.holesSnapshotSHA256,authorization.holesSnapshotSHA256);assert.equal(body.providerRequests,0);
 assert.equal(JSON.stringify(body).includes('scorecardDistance'),false);assert.equal(JSON.stringify(body).includes('"holes":'),false);
 const replay=await f.call({...f.base,action:'authorize',signedChallenge:challengeEnvelope,phoneProof:proof});assert.equal(replay.statusCode,403);
});

test('mounted V3 route accepts only verified original V2 access and denies invalid source evidence before sequence reservation',async t=>{
 const f=await fixture(t);
 const challengeRequest={...f.base,action:'challenge',courseId:'stony-course',teeId:'blue-tee',roundId:'stony-round-1',roundRevision:8,holesSnapshotSHA256:'9'.repeat(64)};

 // The same V2 envelope that is read from the iPhone cache must pass through
 // the mounted runtime's explicit compatibility verifier. No V1 coercion is
 // performed and source verification completes before any sequence reserve.
 const valid=await f.call(challengeRequest);
 assert.equal(valid.statusCode,200,valid.body);
 assert.ok(f.sourceContextValidationCalls()>0,'verified V2 output must pass through trusted-context validation');
 const reservationCount=f.reserved();

 const parsed=JSON.parse(f.base.signedAccess.payloadBase64 ? Buffer.from(f.base.signedAccess.payloadBase64,'base64').toString('utf8') : '{}');
 const v1Payload={...parsed,schemaVersion:'soulgolf.course-cache-access.v1'};
 const v1={...f.base.signedAccess,payloadBase64:Buffer.from(JSON.stringify(v1Payload)).toString('base64')};
 assert.equal((await f.call({...challengeRequest,signedAccess:v1})).statusCode,403);
 assert.equal(f.reserved(),reservationCount);

 const tampered={...f.base.signedAccess,signatureBase64:b64(Buffer.from('invalid-signature'))};
 assert.equal((await f.call({...challengeRequest,signedAccess:tampered})).statusCode,403);
 assert.equal(f.reserved(),reservationCount);

 const expiredPayload={...parsed,validUntil:f.now-1};
 const expired={algorithm:'ECDSA-SHA256',payloadBase64:b64(Buffer.from(JSON.stringify(expiredPayload))),
   signatureBase64:b64(sign('sha256',Buffer.from(JSON.stringify(expiredPayload)),f.issuerKey))};
 assert.equal((await f.call({...challengeRequest,signedAccess:expired})).statusCode,403);
 assert.equal(f.reserved(),reservationCount);

 const mismatchedPayload={...parsed,sourcePermissionSHA256:'0'.repeat(64)};
 const mismatched={algorithm:'ECDSA-SHA256',payloadBase64:b64(Buffer.from(JSON.stringify(mismatchedPayload))),
   signatureBase64:b64(sign('sha256',Buffer.from(JSON.stringify(mismatchedPayload)),f.issuerKey))};
 assert.equal((await f.call({...challengeRequest,signedAccess:mismatched})).statusCode,403);
 assert.equal(f.reserved(),reservationCount);
});
