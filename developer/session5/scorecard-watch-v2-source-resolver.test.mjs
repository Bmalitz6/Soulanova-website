import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { signedMetadata } from './development-enrollment-v2.mjs';
import { signDeviceCachePermission } from './course-device-cache-authority.mjs';
import { createVerifiedScorecardWatchV2SourceResolver } from './scorecard-watch-v2-source-resolver.mjs';

const dir = await mkdtemp(join(tmpdir(), 'watch-v2-source-resolver-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const openssl = (...args) => execFileSync('/usr/bin/openssl', args, { cwd: dir, stdio: 'ignore' });
openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key');
openssl('req', '-new', '-x509', '-key', 'ca.key', '-out', 'ca.crt', '-days', '1', '-subj', '/CN=SYNTHETIC-CACHE-AUTHORITY');
const key = await readFile(join(dir, 'ca.key')), ca = await readFile(join(dir, 'ca.crt'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const noop = async () => null;
const now = Date.now(), publicId = '2XS4FGGP', memberScope = 'SYNTHETIC-MEMBER', installationScope = 'SYNTHETIC-PHONE';
const attribution = { providerName: 'Synthetic Provider Name', disclosure: 'Synthetic provider-approved disclosure.' };
const evidenceSHA256 = '9'.repeat(64), normalizedSHA256 = 'a'.repeat(64);

function buildFixture({ includeAttribution = true } = {}) {
  const input = { publicId, memberScope, installationScope, acquisitionPolicySHA256: 'b'.repeat(64),
    associationSourceSHA256: 'c'.repeat(64), nativeIntegrationCommit: 'd'.repeat(40), issuedAt: now - 5000,
    requestNotBefore: now - 5000, requestNotAfter: now + 60000 };
  if (includeAttribution) Object.assign(input, { attribution, attributionSourceEvidenceSHA256: evidenceSHA256 });
  const signedPermission = signDeviceCachePermission(input, key);
  const permissionEnvelopeSHA256 = hash(Buffer.from(signedPermission.payloadBase64, 'base64'));
  const fetchedAt = now - 1000, expiresAt = fetchedAt + 365 * 86400000;
  const signedAcquisition = signedMetadata({ schemaVersion: 'soulgolf.device-course-cache-acquisition.v1', publicId,
    permissionSHA256: permissionEnvelopeSHA256, normalizedSHA256, fetchedAt, expiresAt }, key);
  const signedAccess = signedMetadata({ schemaVersion: 'soulgolf.course-cache-access.v1', publicId, memberScope,
    installationScope, sequence: 4, providerUpdateSequence: 2, validUntil: now + 600000,
    subscriptionActive: true, accountActive: true, memberActive: true }, key);
  const trustedContext = { publicId, memberScope, phoneInstallationScope: installationScope, roundValidUntil: now + 500000,
    sourcePermissionSHA256: permissionEnvelopeSHA256, sourceNormalizedSHA256: normalizedSHA256,
    sourceFetchedAt: fetchedAt, sourceExpiresAt: expiresAt };
  const validateSourceSnapshots = async ({ permission, acquisition, access }) => {
    assert.deepEqual(permission.attribution, attribution);
    assert.equal(permission.attributionSourceEvidenceSHA256, evidenceSHA256);
    assert.equal(permission.signedEnvelopeSHA256, permissionEnvelopeSHA256);
    return { sourcePermissionSHA256: permissionEnvelopeSHA256, sourceAcquisitionSHA256: acquisition.signedEnvelopeSHA256,
      sourceNormalizedSHA256: normalizedSHA256, sourceFetchedAt: fetchedAt, sourceExpiresAt: expiresAt,
      sourceAccessValidUntil: access.validUntil, maximumAccessValidUntil: Math.min(access.validUntil, now + 300000) };
  };
  const resolver = createVerifiedScorecardWatchV2SourceResolver({ pinnedCA: ca, validateSourceSnapshots,
    contextAdapters: { loadTrustedChallengeContext: noop, validateVerifiedScorecardSelection: () => null }, now: () => now });
  return { resolver, signedPermission, signedAcquisition, signedAccess, trustedContext, permissionEnvelopeSHA256 };
}

test('resolver requires configured trusted metadata adapter', () => {
  assert.throws(() => createVerifiedScorecardWatchV2SourceResolver({ pinnedCA: ca,
    contextAdapters: { loadTrustedChallengeContext: noop, validateVerifiedScorecardSelection: () => null } }), /TRUSTED_SOURCE_ADAPTER_REQUIRED/);
});

test('verified signed attribution envelope is preserved and effective deadline is the trusted minimum', async () => {
  const f = buildFixture();
  const result = await f.resolver({ publicId, memberScope, installationScope, signedPermission: f.signedPermission,
    signedAcquisition: f.signedAcquisition, signedAccess: f.signedAccess, trustedContext: f.trustedContext });
  assert.equal(result.verifiedSource.attributionEnvelopeSHA256, f.permissionEnvelopeSHA256);
  assert.equal(result.verifiedSource.sourcePermissionSHA256, f.permissionEnvelopeSHA256);
  assert.equal(result.verifiedSource.attributionSourceEvidenceSHA256, evidenceSHA256);
  assert.equal(result.verifiedSource.maximumAccessValidUntil, now + 300000);
  assert.equal(result.verifiedSource.effectiveRoundValidUntil, now + 300000);
  assert.equal(result.verifiedSnapshots.permission.attribution.providerName, attribution.providerName);
});

test('legacy signed cache permission without attribution fails closed for Watch use', async () => {
  const f = buildFixture({ includeAttribution: false });
  await assert.rejects(f.resolver({ publicId, memberScope, installationScope, signedPermission: f.signedPermission,
    signedAcquisition: f.signedAcquisition, signedAccess: f.signedAccess, trustedContext: f.trustedContext }), /PROVIDER_ATTRIBUTION_SOURCE_MISSING/);
});

test('mismatched source envelope, source metadata, or stale effective deadline is rejected', async () => {
  const f = buildFixture();
  const wrongHashContext = { ...f.trustedContext, sourcePermissionSHA256: '0'.repeat(64) };
  await assert.rejects(f.resolver({ publicId, memberScope, installationScope, signedPermission: f.signedPermission,
    signedAcquisition: f.signedAcquisition, signedAccess: f.signedAccess, trustedContext: wrongHashContext }), /SOURCE_SNAPSHOT_MISMATCH/);
  await assert.rejects(f.resolver({ publicId, memberScope, installationScope: 'OTHER-PHONE', signedPermission: f.signedPermission,
    signedAcquisition: f.signedAcquisition, signedAccess: f.signedAccess, trustedContext: f.trustedContext }), /SOURCE_BINDING/);
  const expired = { ...f.trustedContext, roundValidUntil: now };
  await assert.rejects(f.resolver({ publicId, memberScope, installationScope, signedPermission: f.signedPermission,
    signedAcquisition: f.signedAcquisition, signedAccess: f.signedAccess, trustedContext: expired }), /SOURCE_DEADLINE_INVALID/);
});
