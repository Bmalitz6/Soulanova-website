import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createDeviceCacheRecord, verifyDeviceCachePermission, DEVICE_CACHE_YEAR_MS } from './course-device-cache-authority.mjs';
import { issueFreshCourseCachePermission } from './issue-fresh-course-cache-permission.mjs';

const fixture = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'soulgolf-cache-issuer-'));
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const signingKey = Buffer.from(pair.privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const keyPath = join(dir, 'ca.key'), certPath = join(dir, 'ca.crt');
  await writeFile(keyPath, signingKey, { mode: 0o600 });
  execFileSync('/usr/bin/openssl', ['req', '-new', '-x509', '-key', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=SYNTHETIC-CACHE-ISSUER'], { stdio: 'ignore' });
  const caDER = new X509Certificate(await readFile(certPath)).raw;
  const now = 1_800_000_000_000;
  const coursePolicy = {
    schemaVersion: 'soulgolf.complete-course-policy.v1', publicId: '2XS4FGGP',
    endpoint: '/courses/getCourseGroupDetail', sourceClass: 'STRACKA_INTERNAL',
    binding: { memberScope: 'SYNTHETIC-MEMBER', installationScope: 'SYNTHETIC-PHONE' },
    enrollmentExpiresAt: now + 86_400_000, approvedAt: now - 1_000,
    expiresAt: now + 600_000, maximumRequests: 1, maximumCredits: 3,
    ownerSpendingApproval: { approved: true, maximumRequests: 1, maximumCredits: 3 },
    review: { nativeIntegrationCommit: 'a'.repeat(40), associationSourceSHA256: 'b'.repeat(64) },
    capabilities: { watchTransfer: false }, serverPersistence: false, devicePersistence: false,
  };
  return { dir, now, coursePolicy, signingKey, caDER, close:()=>rm(dir,{recursive:true,force:true}) };
};

test('first-course permission bootstraps a cache with no prior cache record and never grants Watch transfer', async () => {
  const f = await fixture();
  try {
  const policySHA256 = 'c'.repeat(64), trusted = { trustedAssociationSourceSHA256:f.coursePolicy.review.associationSourceSHA256, trustedNativeIntegrationCommit:f.coursePolicy.review.nativeIntegrationCommit }, { signedPermission, cachePolicy } = issueFreshCourseCachePermission({ ...f, ...trusted, enrollmentExpiresAt:f.coursePolicy.enrollmentExpiresAt, memberScope:f.coursePolicy.binding.memberScope, installationScope:f.coursePolicy.binding.installationScope, coursePolicySHA256: policySHA256 });
  const permission = verifyDeviceCachePermission(signedPermission, f.caDER);
  assert.equal(permission.memberScope, f.coursePolicy.binding.memberScope);
  assert.equal(permission.installationScope, f.coursePolicy.binding.installationScope);
  assert.equal(permission.acquisitionPolicySHA256, policySHA256);
  assert.equal(permission.watchTransfer, false);
  assert.equal(permission.serverPersistence, false);
  assert.equal(cachePolicy.requiresPriorCache, false);
  assert.equal(cachePolicy.maximumRetentionMs, DEVICE_CACHE_YEAR_MS);
  const record = createDeviceCacheRecord(permission, { fetchedAt: f.now + 10, normalizedSHA256: 'd'.repeat(64) });
  assert.equal(record.expiresAt, record.fetchedAt + DEVICE_CACHE_YEAR_MS);
  } finally { await f.close(); }
});

test('permission cannot exceed the signed acquisition or enrollment expiry and reads start after issuance', async () => {
  const f = await fixture();
  try {
  const { signedPermission } = issueFreshCourseCachePermission({ ...f, trustedAssociationSourceSHA256:f.coursePolicy.review.associationSourceSHA256, trustedNativeIntegrationCommit:f.coursePolicy.review.nativeIntegrationCommit, enrollmentExpiresAt:f.coursePolicy.enrollmentExpiresAt, memberScope:f.coursePolicy.binding.memberScope, installationScope:f.coursePolicy.binding.installationScope, coursePolicySHA256: 'c'.repeat(64) });
  const p = verifyDeviceCachePermission(signedPermission, f.caDER);
  assert.equal(p.requestNotBefore, p.issuedAt);
  assert.ok(p.requestNotAfter <= f.coursePolicy.expiresAt);
  assert.ok(p.requestNotAfter <= f.coursePolicy.enrollmentExpiresAt);
  } finally { await f.close(); }
});

test('missing or mismatched trusted request bindings and Watch-capable policies fail closed', async () => {
  const f = await fixture(), base = { ...f, enrollmentExpiresAt:f.coursePolicy.enrollmentExpiresAt, memberScope:f.coursePolicy.binding.memberScope, installationScope:f.coursePolicy.binding.installationScope, trustedAssociationSourceSHA256:f.coursePolicy.review.associationSourceSHA256, trustedNativeIntegrationCommit:f.coursePolicy.review.nativeIntegrationCommit, coursePolicySHA256: 'c'.repeat(64) };
  try {
  for (const mutate of [
    p => { p.binding.memberScope = 'OTHER'; },
    p => { p.review.associationSourceSHA256 = 'e'.repeat(64); },
    p => { p.capabilities.watchTransfer = true; },
    p => { p.maximumRequests = 2; },
    p => { p.maximumCredits = 4; },
    p => { p.enrollmentExpiresAt = f.now; },
  ]) {
    const coursePolicy = structuredClone(f.coursePolicy); mutate(coursePolicy);
    assert.throws(() => issueFreshCourseCachePermission({ ...base, memberScope:base.memberScope, installationScope:base.installationScope, coursePolicy }));
  }
  assert.throws(() => issueFreshCourseCachePermission({ ...base, memberScope:'OTHER-MEMBER' }));
  assert.throws(() => issueFreshCourseCachePermission({ ...base, signingKey: null }));
  } finally { await f.close(); }
});
