import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { signedMetadata } from './development-enrollment-v2.mjs';
import { verifyV2CourseSourceForWatchV3 } from './watch-v2-cache-access-v3-compat.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const NOW = 1795631000000;
const MEMBER = '10000000-0000-4000-8000-000000000001';
const INSTALL = 'synthetic-phone';

async function fixture(t, publicId = '2XS4FGGP') {
  const dir = await mkdtemp(join(tmpdir(), 'session5-v2-v3-cache-adapter-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  execFileSync('/usr/bin/openssl', ['ecparam','-name','prime256v1','-genkey','-noout','-out','ca.key'], { cwd:dir, stdio:'ignore' });
  execFileSync('/usr/bin/openssl', ['req','-new','-x509','-key','ca.key','-out','ca.crt','-days','1','-sha256','-subj','/CN=SESSION5-SYNTHETIC-SOURCE-CA'], { cwd:dir, stdio:'ignore' });
  const caDER = execFileSync('/usr/bin/openssl', ['x509','-in','ca.crt','-outform','DER'], { cwd:dir });
  const sourceKey = await readFile(join(dir,'ca.key'));
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve:'prime256v1' });
  const spki = publicKey.export({ format:'der', type:'spki' });
  const keyId = sha(spki);
  const fetchedAt = NOW - 60_000;
  const expiresAt = fetchedAt + 365 * 24 * 60 * 60 * 1000;
  const normalizedSHA256 = 'a'.repeat(64);
  const permission = signedMetadata({
    schemaVersion:'soulgolf.device-course-cache-permission.v1', sourceClass:'STRACKA_INTERNAL',
    publicId, memberScope:MEMBER, installationScope:INSTALL,
    acquisitionPolicySHA256:'b'.repeat(64), associationSourceSHA256:'c'.repeat(64),
    nativeIntegrationCommit:'d'.repeat(40), endpoint:'/courses/getCourseGroupDetail',
    issuedAt:fetchedAt-1000, requestNotBefore:fetchedAt-1000, requestNotAfter:fetchedAt+600_000,
    maximumRetentionMs:365*24*60*60*1000, ownerEvidenceRef:'OWNER-DEVICE-CACHE-SECTION1-20261119',
    termsURL:'https://golfintelligence.com/terms-of-use/', permittedRepresentation:'soulgolf.complete-course-normalized.v1',
    devicePersistence:true, serverPersistence:false, deviceBackup:false, noAITransfer:true, paidRequestsAuthorized:0,
    // Ryan confirmed visible attribution is not required; this signed source
    // permission intentionally contains no attribution fields.
  }, sourceKey);
  const permissionSHA256 = sha(Buffer.from(permission.payloadBase64,'base64'));
  const acquisition = signedMetadata({ schemaVersion:'soulgolf.course-device-cache-acquisition.v1',
    publicId, memberScope:MEMBER, installationScope:INSTALL,
    permissionSHA256, rawBodySHA256:'e'.repeat(64), normalizedSHA256, fetchedAt, expiresAt,
    providerUpdateSequence:7, normalizedPayloadBytes:1024 }, sourceKey);
  const acquisitionSHA256 = sha(Buffer.from(acquisition.payloadBase64,'base64'));
  const context = {
    publicId, memberScope:MEMBER, phoneInstallationScope:INSTALL,
    phoneCertificateSHA256:'f'.repeat(64), phonePublicKeyX963SHA256:'1'.repeat(64),
    sourcePermissionSHA256:permissionSHA256, sourceNormalizedSHA256:normalizedSHA256,
    sourceFetchedAt:fetchedAt, sourceExpiresAt:expiresAt, providerUpdateSequence:7,
    providerActive:true, entitlementRevision:9, entitlementAccessUntil:NOW+6*60*60*1000,
    providerUpdateRevision:4, pairValidUntil:NOW+5*60*60*1000, roundValidUntil:NOW+4*60*60*1000,
    phoneEnrollmentExpiresAt:new Date(NOW+3*60*60*1000).toISOString(),
    phoneCertificateExpiresAt:new Date(NOW+2*60*60*1000).toISOString(),
  };
  const decision = {
    schemaVersion:'soulgolf.course-cache-access.v2', decision:'allow', purge:false,
    signerKeyId:keyId, decisionSequence:23, publicId, memberScope:MEMBER,
    installationScope:INSTALL, devicePublicKeyX963SHA256:context.phonePublicKeyX963SHA256,
    clientCertificateSHA256:context.phoneCertificateSHA256, sourcePermissionSHA256:permissionSHA256,
    sourceAcquisitionSHA256:acquisitionSHA256, bindingRevision:5,
    normalizedSHA256, providerUpdateSequence:7, checkedAt:NOW-1000,
    courseFetchedAt:fetchedAt, courseExpiresAt:expiresAt, providerStatusActive:true,
    providerStatusRevision:4, memberActive:true, accountActive:true, deviceActive:true,
    memberEntitlementRevision:9, validUntil:NOW+60*60*1000,
    renewal:'on-authenticated-foreground-or-online-refresh', providerRequests:0,
    serverCoursePayloadPersistence:false,
  };
  const payload = Buffer.from(JSON.stringify(decision));
  const signedAccessV2 = { algorithm:'ECDSA-SHA256', payloadBase64:payload.toString('base64'),
    signatureBase64:sign('sha256',payload,privateKey).toString('base64') };
  const run = (permissionValue=permission, acquisitionValue=acquisition, accessValue=signedAccessV2,
    contextValue=context, pins=[{ keyId, publicKeySPKIBase64:spki.toString('base64') }]) =>
      verifyV2CourseSourceForWatchV3({ signedPermission:permissionValue, signedAcquisition:acquisitionValue,
        signedAccessV2:accessValue, sourceCA:caDER, accessSignerPins:pins, trustedContext:contextValue, now:NOW });
  return { run, decision, context, signedAccessV2, sourceKey, privateKey, permission, acquisition, keyId, spki };
}

test('verified V2 access migrates as explicitly V2 source evidence without attribution', async t => {
  const f=await fixture(t), result=f.run();
  assert.equal(result.cryptographicallyVerified,true);
  assert.equal(result.sourceAccessSchemaVersion,'soulgolf.course-cache-access.v2');
  assert.equal(result.sourceAccessSignerKeyId,f.keyId);
  assert.equal(result.sourceAccessSHA256,sha(Buffer.from(f.signedAccessV2.payloadBase64,'base64')));
  assert.equal(result.sourcePermissionSHA256,sha(Buffer.from(f.permission.payloadBase64,'base64')));
  assert.equal(result.sourceAcquisitionSHA256,sha(Buffer.from(f.acquisition.payloadBase64,'base64')));
  assert.equal('attributionSourceEvidenceSHA256' in result,false);
  assert.equal(result.maximumAccessValidUntil,f.decision.validUntil);
});

test('verifies a different dynamically selected course with the same signed and trusted identity', async t => {
  const publicId = 'COURSE-UNRELATED-91';
  const f = await fixture(t, publicId);
  assert.equal(f.run().publicId, publicId);
  assert.throws(() => f.run(f.permission, f.acquisition, f.signedAccessV2, { ...f.context, publicId: 'OTHER-COURSE-92' }), /CACHE_SOURCE_BINDING_MISMATCH/);
});

test('rejects a changed V2 signature and an unpinned signer', async t => {
  const f=await fixture(t);
  const changed={...f.signedAccessV2,signatureBase64:Buffer.from('not-a-signature').toString('base64')};
  assert.throws(()=>f.run(f.permission,f.acquisition,changed),/CACHE_V2_ACCESS_SIGNATURE_INVALID/);
  assert.throws(()=>f.run(f.permission,f.acquisition,f.signedAccessV2,f.context,[]),/CACHE_V2_TRUST_INPUT_REQUIRED/);
});

test('rejects source/member/device/cache mismatch without relabeling any envelope', async t => {
  const f=await fixture(t);
  assert.throws(()=>f.run(f.permission,f.acquisition,f.signedAccessV2,{...f.context,sourcePermissionSHA256:'0'.repeat(64)}),/CACHE_SOURCE_BINDING_MISMATCH/);
  const changedDecision={...f.decision,memberScope:'20000000-0000-4000-8000-000000000002'};
  const bytes=Buffer.from(JSON.stringify(changedDecision));
  const { privateKey }=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const forged={algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,privateKey).toString('base64')};
  assert.throws(()=>f.run(f.permission,f.acquisition,forged),/CACHE_V2_ACCESS_SIGNATURE_INVALID/);
});

test('rejects expired/inactive V2 decisions and stale entitlement/cache revisions', async t => {
  const f=await fixture(t);
  for (const patch of [
    {validUntil:NOW-1}, {providerStatusActive:false}, {memberActive:false}, {accountActive:false},
    {deviceActive:false}, {memberEntitlementRevision:8}, {providerUpdateSequence:6},
    {sourcePermissionSHA256:'0'.repeat(64)}, {serverCoursePayloadPersistence:true},
  ]) {
    const decision={...f.decision,...patch};
    const bytes=Buffer.from(JSON.stringify(decision));
    const signed={algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,f.privateKey).toString('base64')};
    assert.throws(()=>f.run(f.permission,f.acquisition,signed),/CACHE_V2_ACCESS_BINDING_MISMATCH/);
  }
});

test('requires the deployed v21 acquisition digest and positive cache binding revision', async t => {
  const f=await fixture(t);
  for (const [patch, expected] of [
    [{ sourceAcquisitionSHA256:'0'.repeat(64) }, /CACHE_V2_ACCESS_BINDING_MISMATCH/],
    [{ sourceAcquisitionSHA256:undefined }, /CACHE_V2_ACCESS_PAYLOAD_INVALID/],
    [{ bindingRevision:0 }, /CACHE_V2_ACCESS_BINDING_MISMATCH/],
    [{ bindingRevision:undefined }, /CACHE_V2_ACCESS_PAYLOAD_INVALID/],
  ]) {
    const decision={...f.decision,...patch};
    const payload=Buffer.from(JSON.stringify(decision));
    const signed={algorithm:'ECDSA-SHA256',payloadBase64:payload.toString('base64'),
      signatureBase64:sign('sha256',payload,f.privateKey).toString('base64')};
    assert.throws(()=>f.run(f.permission,f.acquisition,signed),expected);
  }
});
