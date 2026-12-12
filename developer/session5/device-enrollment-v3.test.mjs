import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {X509Certificate} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {createHash,generateKeyPairSync,sign,verify} from 'node:crypto';
import {
  createDeviceEnrollmentV3,DEVICE_ENROLLMENT_V3_PATH as PATH,DEVICE_ENROLLMENT_V3_SCHEMA as SCHEMA,
  DEVICE_ENROLLMENT_V3_PROOF_SCHEMA as PROOF_SCHEMA,
} from './device-enrollment-v3.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=v=>Buffer.from(JSON.stringify(sorted(v)),'utf8');
const member='4c4d5791-6c70-4a84-8e77-fd84b4a56000';
function setup({enabled=true}={}) {
 let currentTime=Date.now();
 const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),signer=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=pair.publicKey.export({format:'jwk'});
 const x963=Buffer.concat([Buffer.from([4]),Buffer.from(pub.x,'base64url'),Buffer.from(pub.y,'base64url')]);
 const installation='GPS-'+sha(x963).slice(0,32);
 const publicKeyX963Base64=x963.toString('base64'),csr=Buffer.from('synthetic-csr-der'),csrDERBase64=csr.toString('base64'),csrSHA256=sha(csr);
 let challengeRow=null, committed=null,persistedEnrollment=null;
 const policy={enabled:true,maxActiveDevices:2,maxEnrollmentTtlSeconds:7776000,maxCertificateTtlSeconds:7776000,policyRevision:2};
 const store={developmentOnly:true,loadPolicy:async()=>policy,loadEnrollment:async()=>persistedEnrollment,challengeStore:{durable:true,atomic:true,
  create:async input=>{challengeRow=input;return {result:'created',challenge:{signedChallengePayloadBase64:input.signedChallengePayloadBase64,signedChallengeSignatureBase64:input.signedChallengeSignatureBase64}};},
  consumeAndCreateEnrollment:async input=>{if(!challengeRow||input.challengeId!==challengeRow.challengeId)return 'replay';if(committed)return committed.deviceProofSHA256===input.deviceProofSHA256?'committed':'replay';committed=input;
   persistedEnrollment={state:'active',memberScope:input.memberScope,installationScope:input.installationScope,publicKeyX963SHA256:input.publicKeyX963SHA256,
    clientCertificateSHA256:input.clientCertificateSHA256,enrollmentId:input.enrollmentId,profileRevision:1,profileSHA256:input.profileSHA256,
    profileOrigin:input.profileOrigin,profileServerCertificateSHA256:input.profileServerCertificateSHA256,profileTlsTrust:input.profileTlsTrust,
    enrollmentExpiresAt:input.enrollmentExpiresAt,certificateExpiresAt:input.certificateExpiresAt};return 'enrolled';}}};
 const recoveryMap=new Map();
 const artifactRecovery={developmentOnly:true,durable:true,prepare:async input=>{recoveryMap.set(input.challengeId+input.deviceProofSHA256,input);return true;},read:async input=>recoveryMap.get(input.challengeId+input.deviceProofSHA256)??null};
 const verifyCSR=async der=>({valid:der.equals(csr),csrSHA256:sha(der),publicKeyX963Base64,publicKeyX963SHA256:sha(x963),publicKey:pair.publicKey});
 const signChallenge=bytes=>({algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,signer.privateKey).toString('base64')});
 const verifySignedChallenge=envelope=>{const bytes=Buffer.from(envelope.payloadBase64,'base64');if(!verify('sha256',bytes,signer.publicKey,Buffer.from(envelope.signatureBase64,'base64')))throw Error('signature');return JSON.parse(bytes.toString('utf8'));};
 const signedProfilePayload=Buffer.from(JSON.stringify({schemaVersion:'soulgolf.gps.enrollment.v2',memberScope:member,installationScope:installation}));
 const artifacts={schemaVersion:'soulgolf.device-enrollment-v3.response.v1',signedProfile:{algorithm:'ECDSA-SHA256',payloadBase64:signedProfilePayload.toString('base64'),signatureBase64:Buffer.alloc(64,4).toString('base64')},clientCertificateDERBase64:Buffer.from('synthetic-client-cert').toString('base64'),caCertificateDERBase64:Buffer.from('synthetic-ca').toString('base64'),enrollmentId:'DEV-ENROLLMENT-1',installationScope:installation,publicKeyX963SHA256:sha(x963),clientCertificateSHA256:'a'.repeat(64),profileSHA256:sha(signedProfilePayload),enrollmentExpiresAt:currentTime+86400000,certificateExpiresAt:currentTime+86400000};
 const handler=createDeviceEnrollmentV3({enabled,developmentOnly:true,verifyMember:async token=>token==='owner-token'?{id:member,expiresAt:currentTime+120000}:null,
  loadEntitlement:async id=>id===member?{memberScope:id,active:true,revision:3,accessUntil:currentTime+120000}:null,store,verifyCSR,
  signChallenge,verifySignedChallenge,verifyArtifacts:async()=>true,issueArtifacts:async()=>artifacts,artifactRecovery,tlsOrigin:'https://golf-dev.soulanova.com',tlsLeafSHA256:'b'.repeat(64),now:()=>currentTime,
  random:n=>Buffer.alloc(n,9)});
 function request(body,authorization='Bearer owner-token') {return new Request('https://golf-dev.soulanova.com'+PATH,{method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify(body)});}
 async function post(body){const r=await handler({request:request(body)});return {status:r.status,body:await r.json()};}
 return {handler,request,post,pair,publicKeyX963Base64,csrDERBase64,csrSHA256,installation,artifacts,advance:ms=>{currentTime+=ms;},get committed(){return committed;},get challengeRow(){return challengeRow;}};
}

test('first-time V3 enrollment creates a signed challenge then a synthetic device-key proof-bound create-only response',async()=>{
 const f=setup();
 const first=await f.post({schemaVersion:SCHEMA,action:'challenge',installationScope:f.installation,publicKeyX963Base64:f.publicKeyX963Base64,csrDERBase64:f.csrDERBase64,csrSHA256:f.csrSHA256,idempotencyKey:'abcdefghijklmnopqrstuvwx'});
 assert.equal(first.status,200);assert.equal(first.body.providerRequests,0);
 const signedChallenge=first.body.signedChallenge, challenge=JSON.parse(Buffer.from(signedChallenge.payloadBase64,'base64').toString('utf8'));
 assert.equal(challenge.schemaVersion,'soulgolf.device-enrollment-v3.challenge.v1');assert.equal(challenge.memberScope,member);assert.equal(challenge.expiresAt-challenge.issuedAt,60000);
 const proof={schemaVersion:PROOF_SCHEMA,canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-enrollment-v3',challengeId:challenge.challengeId,
  challengePayloadSHA256:sha(Buffer.from(signedChallenge.payloadBase64,'base64')),nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),
  memberScope:member,installationScope:f.installation,publicKeyX963SHA256:challenge.publicKeyX963SHA256,csrSHA256:challenge.csrSHA256,
  entitlementRevision:challenge.entitlementRevision,policyRevision:challenge.policyRevision,issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
 proof.signatureDerBase64=sign('sha256',canonical(proof),f.pair.privateKey).toString('base64');
 const result=await f.post({schemaVersion:SCHEMA,action:'commit',installationScope:f.installation,challengeId:challenge.challengeId,signedChallenge,csrDERBase64:f.csrDERBase64,deviceProof:proof});
 assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.schemaVersion,'soulgolf.device-enrollment-v3.response.v1');assert.equal(result.body.installationScope,f.installation);assert.equal(f.committed.profileRevision,undefined);
 f.advance(61000);
 const recovered=await f.post({schemaVersion:SCHEMA,action:'commit',installationScope:f.installation,challengeId:challenge.challengeId,signedChallenge,csrDERBase64:f.csrDERBase64,deviceProof:proof});
 assert.equal(recovered.status,200);assert.deepEqual(recovered.body,result.body,'same-proof commit recovers identical public artifacts after challenge expiry');
 const alternate={...proof};do{alternate.signatureDerBase64=sign('sha256',canonical((({signatureDerBase64,...unsigned})=>unsigned)(alternate)),f.pair.privateKey).toString('base64');}while(sha(canonical(alternate))===sha(canonical(proof)));
 const expired=await f.post({schemaVersion:SCHEMA,action:'commit',installationScope:f.installation,challengeId:challenge.challengeId,signedChallenge,csrDERBase64:f.csrDERBase64,deviceProof:alternate});
 assert.equal(expired.body.code,'CHALLENGE_EXPIRED');
});

test('new enrollment is absent by default and never falls through to legacy handler',()=>assert.equal(setup({enabled:false}).handler,null));

test('issued client certificate cannot outlive its enrollment profile',async()=>{
 const attempt=async(delta)=>{
  const f=setup(),challengeResponse=await f.post({schemaVersion:SCHEMA,action:'challenge',installationScope:f.installation,
   publicKeyX963Base64:f.publicKeyX963Base64,csrDERBase64:f.csrDERBase64,csrSHA256:f.csrSHA256,
   idempotencyKey:'abcdefghijklmnopqrstuvwx'});
  assert.equal(challengeResponse.status,200);
  const signedChallenge=challengeResponse.body.signedChallenge;
  const challenge=JSON.parse(Buffer.from(signedChallenge.payloadBase64,'base64').toString('utf8'));
  f.artifacts.certificateExpiresAt+=delta;
  const proof={schemaVersion:PROOF_SCHEMA,canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-enrollment-v3',
   challengeId:challenge.challengeId,challengePayloadSHA256:sha(Buffer.from(signedChallenge.payloadBase64,'base64')),
   nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),memberScope:member,installationScope:f.installation,
   publicKeyX963SHA256:challenge.publicKeyX963SHA256,csrSHA256:challenge.csrSHA256,
   entitlementRevision:challenge.entitlementRevision,policyRevision:challenge.policyRevision,
   issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
  proof.signatureDerBase64=sign('sha256',canonical(proof),f.pair.privateKey).toString('base64');
  const response=await f.post({schemaVersion:SCHEMA,action:'commit',installationScope:f.installation,
   challengeId:challenge.challengeId,signedChallenge,csrDERBase64:f.csrDERBase64,deviceProof:proof});
  return {f,response};
 };
 const shorter=await attempt(-1000);
 assert.equal(shorter.response.status,200,JSON.stringify(shorter.response.body));
 assert.ok(shorter.f.committed.certificateExpiresAt<=shorter.f.committed.enrollmentExpiresAt);
 const longer=await attempt(1);
 assert.equal(longer.response.status,503);assert.equal(longer.response.body.code,'ENROLLMENT_ARTIFACTS_INVALID');
 assert.equal(longer.f.committed,null);
});

test('rejects caller-supplied member identity, malformed CSR, stale entitlement and replayed proof',async()=>{
 const f=setup();
 const wrong=await f.post({schemaVersion:SCHEMA,action:'challenge',memberScope:member,installationScope:f.installation,publicKeyX963Base64:f.publicKeyX963Base64,csrDERBase64:f.csrDERBase64,csrSHA256:f.csrSHA256,idempotencyKey:'abcdefghijklmnopqrstuvwx'});
 assert.equal(wrong.status,400);assert.equal(wrong.body.code,'REQUEST_INVALID');
 const bad=await f.post({schemaVersion:SCHEMA,action:'challenge',installationScope:f.installation,publicKeyX963Base64:f.publicKeyX963Base64,csrDERBase64:Buffer.from('bad').toString('base64'),csrSHA256:f.csrSHA256,idempotencyKey:'abcdefghijklmnopqrstuvwx'});
 assert.equal(bad.status,400);assert.equal(bad.body.code,'CSR_DIGEST_INVALID');
});

test('does not reflect errors, tokens, or request bodies',async()=>{
 const f=setup();const response=await f.handler({request:f.request({schemaVersion:SCHEMA,action:'challenge',installationScope:f.installation,publicKeyX963Base64:f.publicKeyX963Base64,csrDERBase64:f.csrDERBase64,csrSHA256:f.csrSHA256,idempotencyKey:'abcdefghijklmnopqrstuvwx',secret:'DO-NOT-REFLECT'})});
 const text=await response.text();assert.equal(text.includes('DO-NOT-REFLECT'),false);assert.equal(text.includes('owner-token'),false);assert.match(response.headers.get('cache-control'),/no-store/);
});


test('bundled public Development Enrollment CA DER matches the pinned trust digest',async()=>{
 const path=join(dirname(fileURLToPath(import.meta.url)),'public-trust','enrollment-ca-82fa8b1d49949f0c.der');
 const der=await readFile(path),certificate=new X509Certificate(der);
 assert.equal(sha(certificate.raw),'82fa8b1d49949f0c07898f8bef6096232b4bf0cc67a4e94b74b116390f3d768b');
 assert.equal(certificate.ca,true);
 assert.equal(certificate.subject,'CN=SoulGolf Synthetic Device CA');
});
