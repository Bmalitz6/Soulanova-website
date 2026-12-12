import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, generateKeyPairSync, sign, X509Certificate } from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const envelope = (value,key) => {
  const payload=Buffer.from(JSON.stringify(value));
  return {algorithm:'ECDSA-SHA256',payloadBase64:payload.toString('base64'),signatureBase64:sign('sha256',payload,key).toString('base64')};
};

export async function fixtureForCacheBindingRegistration({ publicId = '2XS4FGGP' } = {}) {
  const dir=await mkdtemp(join(tmpdir(),'soulgolf-cache-register-'));
  try {
    execFileSync('/usr/bin/openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes',
      '-keyout',join(dir,'ca.key'),'-out',join(dir,'ca.pem'),'-days','5','-subj','/CN=Soulanova Synthetic Register CA',
      '-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,digitalSignature']);
    const cert=new X509Certificate(await readFile(join(dir,'ca.pem'))),caDER=cert.raw,caKey=createPrivateKey(await readFile(join(dir,'ca.key')));
    const {privateKey:devicePrivateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    const point=Buffer.from(publicKey.export({format:'der',type:'spki'})).subarray(-65);
    const memberId='71b11ff0-98a1-4150-8635-af480f17a307',installationScope='OWNER-REGISTER-SYNTHETIC',now=Date.now();
    const profile={schemaVersion:'soulgolf.gps.enrollment.v2',enrollmentId:'DEV-REGISTER-SYNTHETIC',origin:'https://development.invalid:8449',
      developmentProjectRef:'rhkaerduobytsmezllpe',issuedAt:now-10000,enrollmentExpiresAt:now+86400000,caDERBase64:caDER.toString('base64'),
      serverCertificateSHA256:'1'.repeat(64),clientCertificateSHA256:'2'.repeat(64),memberScope:memberId,installationScope,
      publicKeyX963SHA256:sha(point),maximumSyntheticSessionMs:60000,allowedSourceClass:'SCHEMA_FIXTURE',
      revocation:{path:'/session5/development-enrollment-status',maxAgeMs:30000}};
    // The production verifier pins the exact enrollment schema; correct the
    // synthetic schema literal here to avoid any application fixture reuse.
    profile.schemaVersion='soulgolf.gps.enrollment.v2';
    const profileEnvelope=envelope(profile,caKey);
    const pin={member_id:memberId,installation_scope:installationScope,source_ca_certificate_der_base64:caDER.toString('base64'),
      source_ca_certificate_sha256:sha(caDER),source_ca_profile_payload_base64:profileEnvelope.payloadBase64,
      source_ca_profile_signature_base64:profileEnvelope.signatureBase64,source_ca_profile_sha256:sha(Buffer.from(profileEnvelope.payloadBase64,'base64')),
      source_ca_evidence_ref:'OWNER-APPROVED-SYNTHETIC-REGISTER-PIN',source_ca_approved_at:new Date(now-10000).toISOString(),
      source_ca_approved_by:memberId,revoked_at:null};
    const enrollment={member_id:memberId,installation_scope:installationScope,public_key_x963_base64:point.toString('base64'),
      public_key_x963_sha256:sha(point),client_certificate_sha256:profile.clientCertificateSHA256,
      enrollment_expires_at:new Date(now+86400000).toISOString(),certificate_expires_at:new Date(now+86400000).toISOString(),revoked_at:null};
    const fetchedAt=now-1000,expiresAt=fetchedAt+365*86400000;
    const permission={schemaVersion:'soulgolf.device-course-cache-permission.v1',publicId,memberScope:memberId,installationScope,
      acquisitionPolicySHA256:'3'.repeat(64),associationSourceSHA256:'4'.repeat(64),nativeIntegrationCommit:'a'.repeat(40),
      endpoint:'/courses/getCourseGroupDetail',sourceClass:'STRACKA_INTERNAL',issuedAt:fetchedAt-10000,requestNotBefore:fetchedAt-5000,
      requestNotAfter:fetchedAt+60000,maximumRetentionMs:365*86400000,ownerEvidenceRef:'OWNER-DEVICE-CACHE-SECTION1-20261119',
      termsURL:'https://golfintelligence.com/terms-of-use/',permittedRepresentation:'soulgolf.complete-course-normalized.v1',
      devicePersistence:true,serverPersistence:false,deviceBackup:false,noAITransfer:true,paidRequestsAuthorized:0};
    const signedPermission=envelope(permission,caKey),permissionSHA256=sha(Buffer.from(signedPermission.payloadBase64,'base64'));
    const acquisition={schemaVersion:'soulgolf.course-device-cache-acquisition.v1',publicId,memberScope:memberId,installationScope,
      acquisitionPolicySHA256:permission.acquisitionPolicySHA256,associationSourceSHA256:permission.associationSourceSHA256,
      fetchedAt,expiresAt,normalizedSHA256:'5'.repeat(64),providerUpdateSequence:12,representation:permission.permittedRepresentation,
      issuedAt:fetchedAt+1,permissionSHA256:permissionSHA256,rawBodySHA256:'6'.repeat(64),normalizedPayloadBytes:1234,
      nativeIntegrationCommit:permission.nativeIntegrationCommit};
    const signedAcquisition=envelope(acquisition,caKey),candidateReadback={schemaVersion:'soulgolf.course-device-cache-record.v1',
      fetchedAt,expiresAt,providerUpdateSequence:12,normalizedSHA256:acquisition.normalizedSHA256};
    const sourceInput={signedPermission,signedAcquisition,candidateReadback,trustedEnrollment:enrollment,trustedSourcePin:pin,
      trustedEntitlement:{memberId,active:true,providerActive:true,revision:5,accessUntil:now+3600000,providerRevision:2},
      authenticatedMemberId:memberId,installationScope,publicId,now};
    const verified=await import('../../supabase/functions/_shared/soulgolf-cache-binding-replacement.mjs');
    // fail in fixture creation immediately if schema strings drift from the verifier.
    verified.verifyDeviceCacheRegistrationSources(sourceInput);
    return {memberId,installationScope,publicId,now,enrollment,pin,devicePrivateKey,signedPermission,signedAcquisition,
      candidateReadback,sourceInput,sourcePermissionSHA256:permissionSHA256,
      sourceAcquisitionSHA256:sha(Buffer.from(signedAcquisition.payloadBase64,'base64'))};
  } finally { await rm(dir,{recursive:true,force:true}); }
}
