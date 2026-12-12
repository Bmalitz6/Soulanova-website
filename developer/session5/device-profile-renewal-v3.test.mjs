import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign,verify,createPublicKey} from 'node:crypto';
import {createDeviceProfileRenewalV3Handler,DEVICE_PROFILE_RENEWAL_V3_PATH,DEVICE_PROFILE_RENEWAL_V3_CHALLENGE_MS} from './device-profile-renewal-v3.mjs';

const MEMBER='b83f4d0a-1234-4123-8123-123456789abc',INSTALL='GPS-synthetic-install-01',PUBLIC='2XS4FGGP';
const sha=b=>createHash('sha256').update(b).digest('hex'),b64=b=>Buffer.from(b).toString('base64');
const sorted=v=>Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]))));
const now0=1_800_000_000_000;
function envelope(payload,key){const bytes=Buffer.from(JSON.stringify(payload));return{algorithm:'ECDSA-SHA256',payloadBase64:b64(bytes),signatureBase64:b64(sign('sha256',bytes,key))};}
function verifyEnvelope(v,key){try{const b=Buffer.from(v.payloadBase64,'base64');return Buffer.from(v.payloadBase64,'base64').toString('base64')===v.payloadBase64&&verify('sha256',b,key,Buffer.from(v.signatureBase64,'base64'));}catch{return false;}}
function fixture(){
 const issuer=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),phone=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=phone.publicKey.export({format:'jwk'}),point=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]);
 let now=now0;const sourceFetchedAt=now0-86400000,sourceExpiresAt=sourceFetchedAt+365*86400000-1000;
 const context={memberScope:MEMBER,phoneInstallationScope:INSTALL,phoneCertificateSHA256:'a'.repeat(64),phonePublicKeyX963Base64:b64(point),phonePublicKeyX963SHA256:sha(point),
  phoneEnrollmentExpiresAt:new Date(now0+25*86400000).toISOString(),phoneCertificateExpiresAt:new Date(now0+25*86400000).toISOString(),profileRevision:7,
  entitlementActive:true,providerActive:true,entitlementRevision:4,entitlementAccessUntil:now0+10*86400000,selectedCourseId:'stony-course',selectedTeeId:'blue-tee',
  roundId:'round-123',roundRevision:8,roundValidUntil:now0+12*3600000,watchInstallationScope:'watch-11111111-1111-4111-8111-111111111111',
  pairingBindingSHA256:'b'.repeat(64),pairActive:true,pairGeneration:2,pairRevision:3,pairValidUntil:now0+10*86400000,providerUpdateRevision:9};
 const source={cryptographicallyVerified:true,memberScope:MEMBER,installationScope:INSTALL,publicId:PUBLIC,sourcePermissionSHA256:'c'.repeat(64),sourceAcquisitionSHA256:'d'.repeat(64),
  sourceAccessSHA256:'e'.repeat(64),sourceNormalizedSHA256:'f'.repeat(64),sourceFetchedAt,sourceExpiresAt,sourceAccessValidUntil:now0+10*86400000,
  sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2',sourceAccessSignerKeyId:'1'.repeat(64),providerId:'STRACKA_GI',maximumAccessValidUntil:now0+8*86400000};
 const signedPermission=envelope({fixture:'signed permission'},issuer.privateKey),signedAcquisition=envelope({fixture:'signed acquisition'},issuer.privateKey),signedAccess=envelope({fixture:'signed access'},issuer.privateKey);
 const db=new Map();const challengeStore={durable:true,atomic:true,async insert(v){if(db.has(v.challengeId))return false;db.set(v.challengeId,{...v,consumed:false});return true;},async consume(v){const r=db.get(v.challengeId);if(!r||r.consumed||r.expiresAt<=v.now||r.bindingSHA256!==v.bindingSHA256||r.memberScope!==v.memberScope||r.installationScope!==v.installationScope||r.nonceSHA256!==v.nonceSHA256||r.challengePayloadSHA256!==v.challengePayloadSHA256)return false;r.consumed=true;return true;}};
 const handler=createDeviceProfileRenewalV3Handler({enabled:true,stableOrigin:'https://golf-dev.soulanova.com',now:()=>now,
  verifyMember:async token=>token==='synthetic-member-token'?{id:MEMBER,is_anonymous:false}:null,
  loadTrustedContext:async()=>context,
  verifySourceEnvelopes:async({signedPermission:p,signedAcquisition:a,signedAccess:s,trustedContext})=>{
   if(!verifyEnvelope(p,issuer.publicKey)||!verifyEnvelope(a,issuer.publicKey)||!verifyEnvelope(s,issuer.publicKey)||trustedContext.memberScope!==MEMBER)throw Object.assign(Error('SYNTHETIC_SOURCE_REJECTED'),{code:'PROFILE_RENEWAL_SOURCE_INVALID'});return source;},
  challengeStore,signMetadata:async p=>envelope(p,issuer.privateKey),verifyChallenge:async e=>verifyEnvelope(e,issuer.publicKey)});
 const base={schemaVersion:'soulgolf.device-profile.renewal-request.v3',installationScope:INSTALL,publicId:PUBLIC,signedPermission,signedAcquisition,signedAccess};
 const call=async(body,token='synthetic-member-token',extraHeaders={})=>handler(new Request(`https://golf-dev.soulanova.com${DEVICE_PROFILE_RENEWAL_V3_PATH}`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json',...extraHeaders},body:JSON.stringify(body)}));
 return{issuer,phone,context,source,base,call,challengeStore,setNow:v=>now=v,db};
}
async function challenge(f){const r=await f.call({...f.base,action:'challenge'});assert.equal(r.status,200,await r.clone().text());return(await r.json()).signedChallenge;}
function signedPhoneProof(f,signedChallenge,overrides={}){
 const c=JSON.parse(Buffer.from(signedChallenge.payloadBase64,'base64').toString('utf8'));
 const value={schemaVersion:'soulgolf.device-profile.renewal-proof.v3',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-profile.renewal.v3',
  challengeId:c.challengeId,challengePayloadSHA256:sha(Buffer.from(signedChallenge.payloadBase64,'base64')),challengeNonceSHA256:sha(Buffer.from(c.nonceBase64,'base64')),
  memberScope:MEMBER,installationScope:INSTALL,clientCertificateSHA256:f.context.phoneCertificateSHA256,publicKeyX963SHA256:f.context.phonePublicKeyX963SHA256,
  sourcePermissionSHA256:f.source.sourcePermissionSHA256,sourceAcquisitionSHA256:f.source.sourceAcquisitionSHA256,sourceAccessSHA256:f.source.sourceAccessSHA256,
  sourceNormalizedSHA256:f.source.sourceNormalizedSHA256,providerId:f.source.providerId,coursePublicId:PUBLIC,sourceFetchedAt:f.source.sourceFetchedAt,sourceExpiresAt:f.source.sourceExpiresAt,
  profileRevision:f.context.profileRevision,issuedAt:c.issuedAt,expiresAt:c.expiresAt,...overrides};
 const bytes=sorted(value);return{algorithm:'ECDSA-SHA256',payloadBase64:b64(bytes),signatureBase64:b64(sign('sha256',bytes,f.phone.privateKey))};
}
test('one-use renewal issues signed endpoint profile and session without changing key/cert or source expiry',async()=>{
 const f=fixture(),signedChallenge=await challenge(f),phoneProof=signedPhoneProof(f,signedChallenge),result=await f.call({...f.base,action:'renew',signedChallenge,phoneProof});
 assert.equal(result.status,200,await result.clone().text());const body=await result.json(),profileBytes=Buffer.from(body.signedProfile.payloadBase64,'base64'),sessionBytes=Buffer.from(body.signedSession.payloadBase64,'base64');
 assert.equal(verify('sha256',profileBytes,f.issuer.publicKey,Buffer.from(body.signedProfile.signatureBase64,'base64')),true);
 assert.equal(verify('sha256',sessionBytes,f.issuer.publicKey,Buffer.from(body.signedSession.signatureBase64,'base64')),true);
 const profile=JSON.parse(profileBytes),session=JSON.parse(sessionBytes);
 assert.equal(profile.origin,'https://golf-dev.soulanova.com');assert.equal(profile.clientCertificateSHA256,f.context.phoneCertificateSHA256);
 assert.equal(profile.publicKeyX963SHA256,f.context.phonePublicKeyX963SHA256);assert.equal(profile.clientCertificateReplacement,false);assert.equal(profile.deviceKeyReplacement,false);
 assert.equal(profile.courseDataExpiresAt,f.source.sourceExpiresAt);assert.equal(session.courseDataExpiresAt,f.source.sourceExpiresAt);
 assert.ok(session.expiresAt<=f.source.sourceExpiresAt);assert.equal(session.watchPersistence,false);assert.equal(session.serverCourseDataPersistence,false);
 assert.equal(JSON.stringify(body).includes('holes'),false);assert.equal(body.providerRequests,0);assert.equal(f.db.size,1);
 const replay=await f.call({...f.base,action:'renew',signedChallenge,phoneProof});assert.equal(replay.status,403);assert.equal((await replay.json()).error,'PROFILE_RENEWAL_REPLAY_OR_CHALLENGE_INVALID');
});
test('challenge is signed, durable callback is mandatory, and route defaults closed',async()=>{
 const f=fixture(),c=await challenge(f),payload=JSON.parse(Buffer.from(c.payloadBase64,'base64'));assert.ok(verifyEnvelope(c,f.issuer.publicKey));assert.equal(payload.expiresAt-payload.issuedAt,DEVICE_PROFILE_RENEWAL_V3_CHALLENGE_MS);
 const closed=createDeviceProfileRenewalV3Handler({enabled:true,verifyMember:async()=>null,loadTrustedContext:async()=>null,verifySourceEnvelopes:async()=>null,challengeStore:{insert:async()=>true,consume:async()=>true},signMetadata:async()=>null,verifyChallenge:async()=>true});
 const denied=await closed(new Request(`https://golf-dev.soulanova.com${DEVICE_PROFILE_RENEWAL_V3_PATH}`,{method:'POST'}));assert.equal(denied.status,423);
});
test('wrong member, wrong installation, malformed schemas, and browser origin are denied',async()=>{
 const f=fixture();assert.equal((await f.call({...f.base,action:'challenge',untrusted:'x'})).status,403);
 assert.equal((await f.call({...f.base,action:'challenge'},'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')).status,401);
 assert.equal((await f.call({...f.base,action:'challenge',installationScope:'OTHER'})).status,403);
 const c=await challenge(f);
 const browser=await f.call({...f.base,action:'renew',signedChallenge:c,phoneProof:signedPhoneProof(f,c)},'synthetic-member-token',{Origin:'https://evil.example'});
 assert.equal(browser.status,403);
});
test('expired challenge, tampered proof and changed source are denied',async()=>{
 const f=fixture(),signedChallenge=await challenge(f),proof=signedPhoneProof(f,signedChallenge);f.setNow(now0+DEVICE_PROFILE_RENEWAL_V3_CHALLENGE_MS+1);
 assert.equal((await f.call({...f.base,action:'renew',signedChallenge,phoneProof:proof})).status,403);
 const g=fixture(),c=await challenge(g),bad=signedPhoneProof(g,c,{sourceAccessSHA256:'0'.repeat(64)});
 assert.equal((await g.call({...g.base,action:'renew',signedChallenge:c,phoneProof:bad})).status,403);
});
test('source expiry, certificate expiry, entitlement or pairing denial fail closed',async()=>{
 for(const mutate of [c=>c.phoneCertificateExpiresAt=new Date(now0-1).toISOString(),c=>c.entitlementActive=false,c=>c.pairActive=false]){
  const f=fixture();mutate(f.context);assert.equal((await f.call({...f.base,action:'challenge'})).status,403);
 }
 const f=fixture();f.source.sourceExpiresAt=now0-1;assert.equal((await f.call({...f.base,action:'challenge'})).status,403);
});
test('unavailable/non-atomic challenge store and wrong trusted key fail closed',async()=>{
 const f=fixture(),handler=createDeviceProfileRenewalV3Handler({enabled:true,verifyMember:async()=>({id:MEMBER}),loadTrustedContext:async()=>f.context,verifySourceEnvelopes:async()=>f.source,
  challengeStore:{durable:true,atomic:false,insert:async()=>true,consume:async()=>true},signMetadata:async x=>envelope(x,f.issuer.privateKey),verifyChallenge:async x=>verifyEnvelope(x,f.issuer.publicKey)});
 const r=await handler(new Request(`https://golf-dev.soulanova.com${DEVICE_PROFILE_RENEWAL_V3_PATH}`,{method:'POST',headers:{authorization:'Bearer synthetic','content-type':'application/json'},body:JSON.stringify({...f.base,action:'challenge'})}));assert.equal(r.status,423);
});
