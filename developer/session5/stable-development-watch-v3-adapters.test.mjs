import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { mkdtemp,readFile,rm,writeFile,chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { createStableDevelopmentWatchV3Handlers,prepareStableDevelopmentWatchV3Handlers } from './stable-development-watch-v3-adapters.mjs';
import { DEVICE_PROFILE_RENEWAL_V3_PATH } from './device-profile-renewal-v3.mjs';
import { SOULGOLF_WATCH_DIRECT_V3 } from './soulgolf-watch-direct-v3-core.mjs';

const MEMBER='71b11ff0-98a1-4150-8635-af480f17a307', INSTALL='synthetic-phone', WATCH='watch-11111111-1111-4111-8111-111111111111';
const NOW=Date.parse('2026-11-25T16:00:00.000Z'), hash=b=>createHash('sha256').update(b).digest('hex');
const b64=b=>Buffer.from(b).toString('base64'), sorted=v=>Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]))));
function fixture({profileOnly=false}={}){
 const phone=generateKeyPairSync('ec',{namedCurve:'prime256v1'}), signer=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const point=phone.publicKey.export({format:'der',type:'spki'}).subarray(-65), fetched=NOW-1000, expires=fetched+365*86400000, lease=NOW+3600000;
 const context={memberScope:MEMBER,phoneInstallationScope:INSTALL,publicId:'2XS4FGGP',coursePayloadAvailable:false,
  phoneCertificateSHA256:'a'.repeat(64),phonePublicKeyX963Base64:b64(point),phonePublicKeyX963SHA256:hash(point),
  phoneEnrollmentExpiresAt:new Date(NOW+20*86400000).toISOString(),phoneCertificateExpiresAt:new Date(NOW+20*86400000).toISOString(),
  watchInstallationScope:WATCH,pairingBindingSHA256:'b'.repeat(64),pairGeneration:1,pairRevision:2,pairActive:true,pairValidUntil:lease,
  entitlementKey:'soulanova_all_access',entitlementActive:true,entitlementRevision:4,entitlementAccessUntil:lease,providerUpdateRevision:3,providerActive:true,
  roundId:'round-18-unique',roundRevision:7,roundActive:true,roundValidUntil:lease,selectedCourseId:'2XS4FGGP',selectedTeeId:'blue-tee',
  sourcePermissionSHA256:'c'.repeat(64),sourceNormalizedSHA256:'d'.repeat(64),sourceFetchedAt:fetched,sourceExpiresAt:expires,providerUpdateSequence:9,
  providerRequests:0,paidRequestsAuthorized:0};
 const source={cryptographicallyVerified:true,providerId:'STRACKA_GI',publicId:'2XS4FGGP',memberScope:MEMBER,installationScope:INSTALL,
  sourcePermissionSHA256:context.sourcePermissionSHA256,sourceAcquisitionSHA256:'e'.repeat(64),sourceAccessSHA256:'f'.repeat(64),sourceNormalizedSHA256:context.sourceNormalizedSHA256,
  sourceFetchedAt:fetched,sourceExpiresAt:expires,sourceAccessValidUntil:lease,sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2',
  sourceAccessSignerKeyId:'1'.repeat(64),providerUpdateSequence:9,maximumAccessValidUntil:lease};
 const db=new Map();let seq=0;
 const rpc={async atomicInsert(v){if(db.has(v.challengeId))return false;db.set(v.challengeId,{...v,consumed:false});return true;},async atomicConsume(v){const c=db.get(v.challengeId);if(!c||c.consumed||c.payloadSHA256!==v.payloadSHA256||c.bindingSHA256!==v.bindingSHA256)return false;c.consumed=true;return true;}};
 const contextAdapters={async verifyMember(token){return token==='synthetic-bearer'?{id:MEMBER,is_anonymous:false}:null;},async loadTrustedDirectV3Context(input){assert.deepEqual(input,{memberScope:MEMBER,installationScope:INSTALL,publicId:'2XS4FGGP'});return context;}};
 const signMetadata=async payload=>{const bytes=Buffer.from(JSON.stringify(payload));return{algorithm:'ECDSA-SHA256',payloadBase64:b64(bytes),signatureBase64:b64(sign('sha256',bytes,signer.privateKey))};};
 const verifyChallenge=async envelope=>{const bytes=Buffer.from(envelope.payloadBase64,'base64');if(!verify('sha256',bytes,signer.publicKey,Buffer.from(envelope.signatureBase64,'base64')))throw Error('bad signed metadata');return JSON.parse(bytes);};
 const verifySourceEnvelopes=async input=>{assert.equal(input.trustedContext.memberScope,MEMBER);assert.equal(input.trustedContext.profileRevision,1);assert.equal(input.signedPermission.algorithm,'ECDSA-SHA256');
  for(const key of ['sourcePermissionSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','providerUpdateSequence'])if(input.trustedContext[key]!==source[key])throw Object.assign(Error('synthetic source binding mismatch'),{code:'PROFILE_RENEWAL_SOURCE_INVALID'});
  return source;};
 const handlers=createStableDevelopmentWatchV3Handlers({enabled:false,ownerApproved:false,
  profileRenewalEnabled:false,profileRenewalOwnerApproved:false,profileRevision:1,contextAdapters,verifySourceEnvelopes,
  sequenceStore:{async reserve(){return ++seq;},async finalize(){return true;},async consume(){return true;}},renewalRPC:rpc,signMetadata,verifyChallenge,now:()=>NOW});
 const makeEnvelope=schemaVersion=>({algorithm:'ECDSA-SHA256',payloadBase64:b64(Buffer.from(JSON.stringify({schemaVersion}))),signatureBase64:b64(Buffer.from('synthetic-signature'))});
 const sourceEnvelopes={signedPermission:makeEnvelope('soulgolf.device-course-cache-permission.v1'),
  signedAcquisition:makeEnvelope('soulgolf.course-device-cache-acquisition.v1'),signedAccess:makeEnvelope('soulgolf.course-cache-access.v2')};
 const body={schemaVersion:'soulgolf.device-profile.renewal-request.v3',installationScope:INSTALL,publicId:'2XS4FGGP',...sourceEnvelopes};
 const callProfile=async payload=>{const req=Readable.from([Buffer.from(JSON.stringify(payload))]);req.method='POST';req.url=DEVICE_PROFILE_RENEWAL_V3_PATH;req.headers={authorization:'Bearer synthetic-bearer','content-type':'application/json'};req.socket={encrypted:true};
  const res={headersSent:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(value){this.body=Buffer.from(value).toString('utf8');this.writableEnded=true;}};
  await handlers.profileRenewalHandler(req,res);return{status:res.status,headers:res.headers,body:JSON.parse(res.body)};};
 const callV3=async payload=>{const req=Readable.from([Buffer.from(JSON.stringify(payload))]);req.method='POST';req.url='/session5/scorecard-watch-direct-v3';
  req.headers={authorization:'Bearer synthetic-bearer','content-type':'application/json'};req.socket={encrypted:true};
  const res={headersSent:false,writeHead(status,headers={}){this.status=status;this.headers=headers;this.headersSent=true;},end(value=''){this.body=Buffer.from(value);this.writableEnded=true;}};
  await handlers.scorecardWatchV3Handler(req,res);return new Response(res.body,{status:res.status,headers:res.headers});};
 return{phone,signer,context,source,body,handlers,callProfile,callV3,sourceEnvelopes,db};
}
function phoneProof(f,challenge){const c=JSON.parse(Buffer.from(challenge.payloadBase64,'base64').toString('utf8'));
 const p={schemaVersion:'soulgolf.device-profile.renewal-proof.v3',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-profile.renewal.v3',
  challengeId:c.challengeId,challengePayloadSHA256:hash(Buffer.from(challenge.payloadBase64,'base64')),challengeNonceSHA256:hash(Buffer.from(c.nonceBase64,'base64')),
  memberScope:MEMBER,installationScope:INSTALL,clientCertificateSHA256:f.context.phoneCertificateSHA256,publicKeyX963SHA256:f.context.phonePublicKeyX963SHA256,
  sourcePermissionSHA256:f.source.sourcePermissionSHA256,sourceAcquisitionSHA256:f.source.sourceAcquisitionSHA256,sourceAccessSHA256:f.source.sourceAccessSHA256,
  sourceNormalizedSHA256:f.source.sourceNormalizedSHA256,providerId:f.source.providerId,coursePublicId:'2XS4FGGP',sourceFetchedAt:f.source.sourceFetchedAt,
  sourceExpiresAt:f.source.sourceExpiresAt,profileRevision:1,issuedAt:c.issuedAt,expiresAt:c.expiresAt};const bytes=sorted(p);
 return{algorithm:'ECDSA-SHA256',payloadBase64:b64(bytes),signatureBase64:b64(sign('sha256',bytes,f.phone.privateKey))};}

test('service construction ignores legacy activation flags and requires trusted request adapters',async()=>{
 assert.throws(()=>createStableDevelopmentWatchV3Handlers({enabled:false,ownerApproved:false}),/WATCH_V3_TRUSTED_ADAPTERS_REQUIRED/);
 const f=fixture();assert.equal(typeof f.handlers.profileRenewalHandler,'function');
 assert.equal(f.handlers.profileRenewalEnabled,true);assert.equal(f.handlers.scorecardWatchV3Enabled,true);
 const req=Readable.from([Buffer.from('{}')]);req.method='POST';req.url='/session5/scorecard-watch-direct-v3';req.headers={};req.socket={encrypted:true};
 const res={headersSent:false,writeHead(status){this.status=status;this.headersSent=true;},end(value=''){this.body=String(value);}};
 await f.handlers.scorecardWatchV3Handler(req,res);assert.notEqual(res.status,423);
});

test('authenticated profile renewal is always available and is independent of course acquisition',async()=>{
 const f=fixture({profileOnly:true});
 assert.equal(f.handlers.profileRenewalEnabled,true);assert.equal(f.handlers.scorecardWatchV3Enabled,true);
 const challenge=await f.callProfile({...f.body,action:'challenge'});
 assert.equal(challenge.status,200,JSON.stringify(challenge.body));
 assert.equal(challenge.body.providerRequests,0);assert.equal(challenge.body.paidRequestsAuthorized,0);
 const c=JSON.parse(Buffer.from(challenge.body.signedChallenge.payloadBase64,'base64'));
 assert.equal(c.sourcePermissionSHA256,f.source.sourcePermissionSHA256);
 const renewed=await f.callProfile({...f.body,action:'renew',signedChallenge:challenge.body.signedChallenge,phoneProof:phoneProof(f,challenge.body.signedChallenge)});
 assert.equal(renewed.status,200,JSON.stringify(renewed.body));
 const renewedProfile=JSON.parse(Buffer.from(renewed.body.signedProfile.payloadBase64,'base64'));
 assert.equal(renewedProfile.deviceKeyReplacement,false);assert.equal(renewedProfile.clientCertificateReplacement,false);
 const unauth=await f.callV3({});assert.notEqual(unauth.status,423);
});

test('stable adapter composes trusted renewal, signed session, and existing V3 sequence route',async()=>{
 const f=fixture(),challengeResponse=await f.callProfile({...f.body,action:'challenge'});assert.equal(challengeResponse.status,200,JSON.stringify(challengeResponse.body));
 assert.equal(f.source.sourceExpiresAt,f.source.sourceFetchedAt+365*86400000);assert.equal(f.source.sourceAccessValidUntil,f.context.entitlementAccessUntil);
 assert.equal(f.source.maximumAccessValidUntil,f.source.sourceAccessValidUntil);assert.equal(f.source.sourcePermissionSHA256,f.context.sourcePermissionSHA256);
 assert.equal(f.source.sourceNormalizedSHA256,f.context.sourceNormalizedSHA256);assert.equal(f.source.sourceFetchedAt,f.context.sourceFetchedAt);
 assert.equal(f.source.sourceExpiresAt,f.context.sourceExpiresAt);assert.equal(f.source.providerUpdateSequence,f.context.providerUpdateSequence);
 const signedChallenge=challengeResponse.body.signedChallenge,renewalProof=phoneProof(f,signedChallenge);
 const renewed=await f.callProfile({...f.body,action:'renew',signedChallenge,phoneProof:renewalProof});assert.equal(renewed.status,200,JSON.stringify(renewed.body));
 const profile=JSON.parse(Buffer.from(renewed.body.signedProfile.payloadBase64,'base64'));
 const session=JSON.parse(Buffer.from(renewed.body.signedSession.payloadBase64,'base64'));
 assert.equal(profile.profileRevision,1);assert.equal(profile.clientCertificateReplacement,false);assert.equal(profile.deviceKeyReplacement,false);
 assert.equal(profile.clientCertificateSHA256,f.context.phoneCertificateSHA256);assert.equal(profile.publicKeyX963SHA256,f.context.phonePublicKeyX963SHA256);
 assert.equal(profile.courseDataExpiresAt,f.source.sourceExpiresAt);assert.equal(session.expiresAt,Math.min(f.source.sourceAccessValidUntil,f.source.sourceExpiresAt,f.context.pairValidUntil,f.context.roundValidUntil,f.context.entitlementAccessUntil));
 assert.equal(f.db.size,1);assert.equal(renewed.body.providerRequests,0);

 const req={schemaVersion:'soulgolf.scorecard-watch.authorization-request.v3',installationScope:INSTALL,publicId:'2XS4FGGP',...f.sourceEnvelopes,
  action:'challenge',courseId:'2XS4FGGP',teeId:'blue-tee',roundId:'round-18-unique',roundRevision:7,holesSnapshotSHA256:'9'.repeat(64)};
 const v3=await f.callV3(req);assert.equal(v3.status,200,await v3.clone().text());
 const result=await v3.json(),signed=JSON.parse(Buffer.from(result.signedChallenge.payloadBase64,'base64'));
 assert.equal(signed.sequence,1);assert.equal(signed.sourceExpiresAt,f.source.sourceExpiresAt);assert.equal(result.providerRequests,0);
 const v3Proof={schemaVersion:SOULGOLF_WATCH_DIRECT_V3.proofSchema,canonicalization:'sorted-keys-utf8-v1',purpose:SOULGOLF_WATCH_DIRECT_V3.authSchema,
  challengeId:signed.challengeId,challengeNonceSHA256:hash(Buffer.from(signed.nonceBase64,'base64')),challengePayloadSHA256:hash(Buffer.from(result.signedChallenge.payloadBase64,'base64')),
  memberScope:MEMBER,phoneInstallationScope:INSTALL,phoneCertificateSHA256:f.context.phoneCertificateSHA256,watchInstallationScope:WATCH,pairingBindingSHA256:f.context.pairingBindingSHA256,
  pairGeneration:1,pairRevision:2,roundId:'round-18-unique',roundRevision:7,sequence:signed.sequence,courseId:'2XS4FGGP',teeId:'blue-tee',holeCount:18,
  providerPublicId:'2XS4FGGP',holesSnapshotSHA256:'9'.repeat(64),sourcePermissionSHA256:f.source.sourcePermissionSHA256,sourceAcquisitionSHA256:f.source.sourceAcquisitionSHA256,
  sourceNormalizedSHA256:f.source.sourceNormalizedSHA256,sourceFetchedAt:f.source.sourceFetchedAt,sourceExpiresAt:f.source.sourceExpiresAt,
  sourceAccessValidUntil:f.source.sourceAccessValidUntil,sourceAccessSchemaVersion:f.source.sourceAccessSchemaVersion,sourceAccessSHA256:f.source.sourceAccessSHA256,
  sourceAccessSignerKeyId:f.source.sourceAccessSignerKeyId,providerId:f.source.providerId,entitlementRevision:4,providerUpdateRevision:3,
  pairValidUntil:f.context.pairValidUntil,roundValidUntil:f.context.roundValidUntil,entitlementAccessUntil:f.context.entitlementAccessUntil,
  issuedAt:signed.issuedAt,expiresAt:signed.expiresAt,watchPersistence:false,serverCourseDataPersistence:false,providerRequests:0,paidRequestsAuthorized:0};
 const proofBytes=sorted(v3Proof),signedV3Proof={algorithm:'ECDSA-SHA256',payloadBase64:b64(proofBytes),signatureBase64:b64(sign('sha256',proofBytes,f.phone.privateKey))};
 const authorization=await f.callV3({schemaVersion:req.schemaVersion,installationScope:INSTALL,publicId:'2XS4FGGP',...f.sourceEnvelopes,
  action:'authorize',signedChallenge:result.signedChallenge,phoneProof:signedV3Proof});assert.equal(authorization.status,200,await authorization.clone().text());
 const authBody=await authorization.json(),authPayload=JSON.parse(Buffer.from(authBody.signedAuthorization.payloadBase64,'base64'));
 assert.equal(verify('sha256',Buffer.from(authBody.signedAuthorization.payloadBase64,'base64'),f.signer.publicKey,Buffer.from(authBody.signedAuthorization.signatureBase64,'base64')),true);
 assert.equal(authPayload.dataTransferMode,'paired-phone-direct-volatile');assert.equal(authPayload.watchPersistence,false);assert.equal(authBody.providerRequests,0);
 const replay=await f.callProfile({...f.body,action:'renew',signedChallenge,phoneProof:renewalProof});assert.equal(replay.status,403);
});

test('stale or wrong trusted member/device/source is denied by the composed adapters',async()=>{
 const f=fixture();f.context.memberScope='00000000-0000-4000-8000-000000000000';
 const r=await f.callProfile({...f.body,action:'challenge'});assert.equal(r.status,403);
 const g=fixture();g.context.sourceExpiresAt=NOW-1;
 const denied=await g.callProfile({...g.body,action:'challenge'});assert.equal(denied.status,403);
});

test('protected runtime configuration assembles existing context, source pins, signing CA and atomic RPC without calls',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'stable-watch-runtime-adapters-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const run=args=>execFileSync('/usr/bin/openssl',args,{cwd:dir,stdio:'ignore'});
 run(['ecparam','-name','prime256v1','-genkey','-noout','-out','issuer.key']);
 run(['req','-new','-x509','-key','issuer.key','-out','issuer.crt','-days','1','-sha256','-subj','/CN=STABLE-WATCH-SYNTHETIC-CA','-addext','basicConstraints=critical,CA:TRUE']);
 const {publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),spki=publicKey.export({format:'der',type:'spki'});
 const credentialsFile=join(dir,'credentials.json'),sourceAccessPinsFile=join(dir,'source-pins.json'),contextAdapterModulePath=join(dir,'context.mjs'),sequenceRpcModulePath=join(dir,'sequence.mjs');
 const issuerCertificateFile=join(dir,'issuer.crt'),issuerPrivateKeyFile=join(dir,'issuer.key');
 await writeFile(credentialsFile,JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',publishableKey:'sb_publishable_synthetic_test',secretKey:'sb_secret_synthetic_runtime_key'}),{mode:0o600});
 await writeFile(sourceAccessPinsFile,JSON.stringify({schemaVersion:'soulgolf.course-cache-access-signer-pins.v1',environment:'development',keys:[{keyId:hash(spki),publicKeySPKIBase64:spki.toString('base64')}]}),{mode:0o600});
 await writeFile(contextAdapterModulePath,`export function createSoulGolfWatchV2ContextAdapters(){return {verifyMember:async()=>null,loadTrustedDirectV3Context:async()=>null}}\nexport function validateVerifiedWatchDirectV3Source(){return null}\nexport function verifyWatchDirectV3StartupAuthority(){return null}\n`);
 await writeFile(sequenceRpcModulePath,`export function createWatchDirectV3SequenceRpcCallbacks(){return {reserve:async()=>0,finalize:async()=>false,consume:async()=>false}}\n`);
 for(const path of [credentialsFile,sourceAccessPinsFile,contextAdapterModulePath,sequenceRpcModulePath,issuerCertificateFile,issuerPrivateKeyFile])await chmod(path,0o600);
 let networkCalls=0,telemetryReady=false;const wrappedRoutes=[];
 const telemetryFactory=()=>({ready:async()=>{telemetryReady=true;},wrapNode:(route,handler)=>{wrappedRoutes.push(route);return handler;}});
 const handlers=await prepareStableDevelopmentWatchV3Handlers({schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:false,ownerApproved:false,
  profileRenewalEnabled:false,profileRenewalOwnerApproved:false,
  profileRevision:1,telemetryDirectory:'/var/lib/soulgolf-dev/runtime/watch-v3-telemetry',credentialsFile,contextAdapterModulePath,sequenceRpcModulePath,sourceAccessPinsFile,issuerCertificateFile,issuerPrivateKeyFile},
  {telemetryFactory,fetchImpl:async()=>{networkCalls++;throw Error('No network in adapter assembly test');}});
 assert.equal(typeof handlers.profileRenewalHandler,'function');assert.equal(typeof handlers.scorecardWatchV3Handler,'function');
 assert.equal(handlers.runtime.stableOrigin,'https://golf-dev.soulanova.com');assert.equal(networkCalls,0);
 assert.equal(telemetryReady,true);assert.deepEqual(wrappedRoutes,['profile_renewal','watch_authorization']);
 await assert.rejects(()=>prepareStableDevelopmentWatchV3Handlers({schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:false,ownerApproved:false,
  profileRevision:1,credentialsFile,contextAdapterModulePath,sequenceRpcModulePath,sourceAccessPinsFile,issuerCertificateFile,issuerPrivateKeyFile},
  {telemetryFactory,fetchImpl:async()=>{throw Error('not reached');}}),/WATCH_V3_TELEMETRY_CONFIGURATION_REQUIRED/);
 await assert.rejects(()=>prepareStableDevelopmentWatchV3Handlers({schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:false,ownerApproved:false}),/WATCH_V3_TELEMETRY_CONFIGURATION_REQUIRED/);
 const renewalOnly=await prepareStableDevelopmentWatchV3Handlers({schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:false,ownerApproved:false,
  profileRenewalEnabled:false,profileRenewalOwnerApproved:false,profileRevision:1,telemetryDirectory:'/var/lib/soulgolf-dev/runtime/watch-v3-telemetry',credentialsFile,sequenceRpcModulePath,
  contextAdapterModulePath,sourceAccessPinsFile,issuerCertificateFile,issuerPrivateKeyFile},
  {telemetryFactory,fetchImpl:async()=>{networkCalls++;throw Error('No request allowed during runtime assembly');}});
 assert.equal(renewalOnly.runtime.profileRenewalEnabled,true);assert.equal(renewalOnly.runtime.scorecardWatchV3Enabled,true);
 const disabledWatchReq=Readable.from([Buffer.from('{}')]);disabledWatchReq.method='POST';disabledWatchReq.url='/session5/scorecard-watch-direct-v3';disabledWatchReq.headers={};disabledWatchReq.socket={encrypted:true};
 const disabledWatchRes={headersSent:false,writeHead(status){this.status=status;this.headersSent=true;},end(value=''){this.body=String(value);}};
 await renewalOnly.scorecardWatchV3Handler(disabledWatchReq,disabledWatchRes);assert.notEqual(disabledWatchRes.status,423);
});
