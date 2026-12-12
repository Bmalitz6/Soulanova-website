import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate, createPrivateKey } from 'node:crypto';
import { prepareActiveEnrollmentRequestResolver } from './active-enrollment-request-resolver.mjs';
import { signedMetadata } from '../session5/development-enrollment-v2.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const member = '123e4567-e89b-42d3-a456-426614174000';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'soulgolf-active-enrollment-'));
  const caKeyPath = join(dir, 'ca.key'), caPath = join(dir, 'ca.pem');
  execFileSync('/usr/bin/openssl', ['ecparam','-name','prime256v1','-genkey','-noout','-out',caKeyPath], { stdio:'ignore' });
  execFileSync('/usr/bin/openssl', ['req','-new','-x509','-key',caKeyPath,'-out',caPath,'-days','1','-subj','/CN=SYNTHETIC-ACTIVE-ENROLLMENT-CA',
    '-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign'], { stdio:'ignore' });
  const keyPath=join(dir,'phone.key'), csrPath=join(dir,'phone.csr'), certPath=join(dir,'phone.crt'), extPath=join(dir,'phone.ext');
  execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',keyPath],{stdio:'ignore'});
  execFileSync('/usr/bin/openssl',['req','-new','-key',keyPath,'-out',csrPath,'-subj','/CN=SYNTHETIC-PHONE'],{stdio:'ignore'});
  await writeFile(extPath,'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,clientAuth\n');
  execFileSync('/usr/bin/openssl',['x509','-req','-in',csrPath,'-CA',caPath,'-CAkey',caKeyPath,'-set_serial','0x112233','-days','1','-sha256','-extfile',extPath,'-out',certPath],{stdio:'ignore'});
  const ca=new X509Certificate(await readFile(caPath)), cert=new X509Certificate(await readFile(certPath));
  const peer=cert.raw, spki=cert.publicKey.export({format:'der',type:'spki'}), point=spki.subarray(spki.length-65), now=Date.now();
  const certificateExpiresAt=Date.parse(cert.validTo), enrollmentExpiresAt=certificateExpiresAt, installationScope='SYNTHETIC-INSTALL';
  const profile={schemaVersion:'soulgolf.gps.enrollment.v2',profileRevision:1,enrollmentId:'DEV-'+ 'a'.repeat(64),origin:'https://golf-dev.soulanova.com',
    developmentProjectRef:'rhkaerduobytsmezllpe',issuedAt:now-1000,enrollmentExpiresAt,certificateExpiresAt,caDERBase64:ca.raw.toString('base64'),
    serverCertificateSHA256:'b'.repeat(64),tlsTrust:'system-pki-hostname-validated+signed-leaf-sha256',clientCertificateSHA256:sha(peer),
    memberScope:member,installationScope,publicKeyX963SHA256:sha(point)};
  const signedProfile=signedMetadata(profile,createPrivateKey(await readFile(caKeyPath)));
  const enrollmentRecord={memberScope:member,installationScope,profileEnrollmentId:profile.enrollmentId,profileRevision:1,
    clientCertificateSHA256:profile.clientCertificateSHA256,publicKeyX963SHA256:profile.publicKeyX963SHA256,
    enrollmentExpiresAt,certificateExpiresAt,profileServerCertificateSHA256:profile.serverCertificateSHA256,
    profileTlsTrust:profile.tlsTrust,revokedAt:null,state:'active'};
  const entitlement={memberScope:member,active:true,providerStatus:'active',providerStatusActorVerified:true,accessUntil:now+50_000,
    entitlementRevision:2,providerUpdateRevision:3,providerStatusEvidence:{verified:true}};
  const credentialsPath=join(dir,'credentials.json');await writeFile(credentialsPath,JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',
    publishableKey:'sb_publishable_synthetic_1234567890',secretKey:'sb_secret_synthetic_1234567890'}));await chmod(credentialsPath,0o600);
  const resolved={signedProfile,clientCertificateDER:peer,enrollmentRecord,entitlement};
  const contextModule={createSoulGolfWatchV2ContextAdapters:()=>({verifyMember:async token=>token==='synthetic-token'?{id:member}:null,
    resolveActiveEnrollment:async input=>input.memberScope===member&&input.clientCertificateSHA256===sha(peer)?resolved:null,
    loadEntitlement:async()=>entitlement,loadCourseBinding:async()=>({memberScope:member,installationScope,publicId:'2XS4FGGP',expiresAt:now+40_000,providerUpdateSequence:4})})};
  const resolve=await prepareActiveEnrollmentRequestResolver({runtimeConfig:{credentialsFile:credentialsPath,contextAdapterModulePath:'/synthetic/context.mjs',pinnedCA:await readFile(caPath)},
    artifactRecovery:{read:async()=>null},readPrivate:path=>readFile(path),
    importImpl:async()=>contextModule,now:()=>now});
  const request={headers:{authorization:'Bearer synthetic-token'},socket:{encrypted:true,authorized:true,getPeerCertificate:()=>({raw:peer})}};
  return {dir,ca,peer,request,resolve,contextModule,resolved,profile,enrollmentRecord,entitlement,now,installationScope};
}

test('Session 4 active enrollment is accepted only with CA-signed profile, matching mTLS certificate, member and current entitlement',async()=>{
  const f=await fixture();try{const current=await f.resolve(f.request);assert.equal(current.memberScope,member);assert.equal(current.installationScope,f.installationScope);
    assert.equal(current.clientCertificateSHA256,sha(f.peer));assert.equal(current.validUntil,Math.min(f.now+60_000,current.certificateExpiresAt,f.now+50_000));
    assert.deepEqual(current.verifiedProfile,f.profile);
    assert.deepEqual(current.stableProfilePayload,Buffer.from(f.resolved.signedProfile.payloadBase64,'base64'));
    assert.equal(sha(current.stableProfilePayload),sha(Buffer.from(JSON.stringify(current.verifiedProfile))));
    assert.equal(await f.resolve({...f.request,headers:{authorization:'Bearer wrong-token'}}),null);
  }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('inactive entitlement, revoked enrollment, and substituted peer certificate fail closed',async()=>{
  const f=await fixture();try{
    f.resolved.entitlement.active=false;assert.equal(await f.resolve(f.request),null);f.resolved.entitlement.active=true;
    f.resolved.enrollmentRecord.revokedAt=new Date(f.now).toISOString();assert.equal(await f.resolve(f.request),null);f.resolved.enrollmentRecord.revokedAt=null;
    const other={...f.request,socket:{...f.request.socket,getPeerCertificate:()=>({raw:Buffer.from('OTHER-CERT')})}};assert.equal(await f.resolve(other),null);
  }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('cache status uses authoritative entitlement and per-course metadata sequences',async()=>{
  const f=await fixture();try{const current=await f.resolve(f.request),state=await f.resolve.loadCacheAccessState({enrollment:current,publicId:'2XS4FGGP'});
    assert.equal(state.sequence,2);assert.equal(state.providerUpdateSequence,4);assert.equal(state.memberActive,true);
    assert.equal(state.validUntil,Math.min(f.now+40_000,current.validUntil));
  }finally{await rm(f.dir,{recursive:true,force:true});}
});
