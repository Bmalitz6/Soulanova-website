import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, sign } from 'node:crypto';
import test from 'node:test';
import {
  canonicalDetachedReviewJSON,
  DETACHED_REVIEW_SIGNATURE_DOMAIN,
  DEVELOPMENT_REVIEW_SIGNER_KEY_ID,
  verifyDetachedSourceReview,
} from './detached-source-review-v1.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const directory = mkdtempSync(join(tmpdir(), 'soulgolf-review-pin-test-'));
const keyPath = join(directory, 'fixture-key.pem');
const certPath = join(directory, 'fixture-cert.pem');
const derPath = join(directory, 'fixture-cert.der');

execFileSync('openssl', [
  'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
  '-keyout', keyPath, '-out', certPath, '-days', '2', '-subj', '/CN=Soulanova Synthetic Review Fixture',
  '-addext', 'basicConstraints=critical,CA:FALSE', '-addext', 'keyUsage=critical,digitalSignature',
]);
execFileSync('openssl', ['x509', '-in', certPath, '-outform', 'DER', '-out', derPath]);
const privateKey = readFileSync(keyPath);
const signerCertificateDER = readFileSync(derPath);
const pin = sha(signerCertificateDER);

test.after(() => rmSync(directory, { recursive: true, force: true }));

function payload() {
  return {
    schemaVersion: 'soulgolf.detached-source-review.v1',
    purpose: 'development-static-source-and-archive-review',
    reviewedAt: Date.now(),
    reviewStatus: 'PASS_STATIC_REVIEW_WITH_LIMITS',
    sourceTree: {
      sourceCommit: '459013d374f92dccd72ab45d2869fd1d7e682953',
      gitTree: '8fcab5dff303980a6c7d09f13307b845e35ed28e',
    },
    archive: {
      archiveTreeSHA256: '455e302518459a119425703f91e46ae50b3c2edf354e9f3969984aa19d7d73c7',
      featureManifestSHA256: '4ea2acbb8d7e3994e01d2f63061b4ff8ada1a762029bb5c1087f91ddf824a4df',
      hermesSHA256: '8ce382bc9b46cf85563114459926c8222c05fd288413ee643ae0fceeabfe2262',
      appBundleId: 'com.soulanova.wellness',
      appBuild: 84,
      watchBundleId: 'com.soulanova.wellness.watchkitapp',
      watchBuild: 84,
      teamIdentifier: '3TYC2X852W',
    },
    reviewedFiles: [
      { path: 'mobile-app/native/SoulGolfDeviceCacheAccess.swift', sha256: 'a'.repeat(64) },
      { path: 'watchos/WorkoutTimeline.swift', sha256: 'b'.repeat(64) },
    ],
    limitations: ['Static review only; no live route or provider action.'],
    nonAuthorizations: {
      acquisitionCapabilityIssued: false,
      providerSpendingAuthorized: false,
      providerRequestAuthorized: false,
      listenerStartAuthorized: false,
      watchTransferAuthorized: false,
      deploymentAuthorized: false,
      productionChangeAuthorized: false,
    },
  };
}

function signPayload(value) {
  const bytes = canonicalDetachedReviewJSON(value);
  return {
    schemaVersion: 'soulanova.development.native-review-signature.v1',
    algorithm: 'ECDSA-SHA256',
    signatureEncoding: 'ASN.1-DER',
    signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID,
    signerCertificateSHA256: pin,
    certificateDERBase64: signerCertificateDER.toString('base64'),
    payloadSHA256: sha(bytes),
    signatureBase64: sign('sha256', Buffer.concat([Buffer.from(DETACHED_REVIEW_SIGNATURE_DOMAIN), bytes]), { key: privateKey, dsaEncoding: 'der' }).toString('base64'),
  };
}

test('canonical JSON is independent of object insertion order and UTF-8 key order is stable', () => {
  const first = { z: 1, a: { b: true, A: null }, list: ['x', 3] };
  const second = { list: ['x', 3], a: { A: null, b: true }, z: 1 };
  assert.deepEqual(canonicalDetachedReviewJSON(first), canonicalDetachedReviewJSON(second));
  assert.equal(canonicalDetachedReviewJSON({ b: 1, A: 2 }).toString(), '{"A":2,"b":1}');
});

test('valid pinned Development certificate verifies a review and all non-authorizations are false', () => {
  const review = payload();
  const bytes = canonicalDetachedReviewJSON(review);
  const envelope = signPayload(review);
  const result = verifyDetachedSourceReview(bytes, envelope, { pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID });
  assert.equal(result.valid, true);
  assert.equal(result.payload.nonAuthorizations.watchTransferAuthorized, false);
  assert.equal(result.payload.nonAuthorizations.providerRequestAuthorized, false);
});

test('rejects a mismatched certificate pin and mismatched key ID', () => {
  const review = payload();
  const bytes = canonicalDetachedReviewJSON(review);
  const envelope = signPayload(review);
  assert.throws(() => verifyDetachedSourceReview(bytes, envelope, { pinnedCertificateSHA256: '0'.repeat(64), signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID }), /REVIEW_SIGNER_PIN_MISMATCH/);
  assert.throws(() => verifyDetachedSourceReview(bytes, { ...envelope, signerKeyId: 'wrong-key-id' }, { pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID }), /REVIEW_SIGNER_PIN_MISMATCH/);
});

test('rejects altered payload bytes and altered signature', () => {
  const review = payload();
  const bytes = canonicalDetachedReviewJSON(review);
  const envelope = signPayload(review);
  const altered = Buffer.from(bytes); altered[altered.length - 2] ^= 1;
  assert.throws(() => verifyDetachedSourceReview(altered, envelope, { pinnedCertificateSHA256: pin }));
  const signature = Buffer.from(envelope.signatureBase64, 'base64'); signature[signature.length - 1] ^= 1;
  assert.throws(() => verifyDetachedSourceReview(bytes, { ...envelope, signatureBase64: signature.toString('base64') }, { pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID }), /REVIEW_SIGNATURE_INVALID/);
});

test('rejects noncanonical bytes, duplicate keys, and authorization claims', () => {
  const review = payload();
  const envelope = signPayload(review);
  const canonical = canonicalDetachedReviewJSON(review);
  assert.throws(() => verifyDetachedSourceReview(Buffer.from(` ${canonical.toString()}`), envelope, { pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID }), /REVIEW_PAYLOAD_CANONICAL_OR_HASH_INVALID/);
  const duplicate = Buffer.from('{"schemaVersion":"x","schemaVersion":"y"}');
  assert.throws(() => verifyDetachedSourceReview(duplicate, envelope, { pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID }));
  const authorized = payload(); authorized.nonAuthorizations.watchTransferAuthorized = true;
  assert.throws(() => verifyDetachedSourceReview(canonicalDetachedReviewJSON(authorized), envelope, {
    pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID,
  }), /REVIEW_AUTHORIZATION_BOUNDARY_INVALID/);
});

test('rejects malformed artifact bindings and non-safe canonical numbers', () => {
  const bad = payload(); bad.archive.hermesSHA256 = 'not-a-hash';
  assert.throws(() => verifyDetachedSourceReview(canonicalDetachedReviewJSON(bad), signPayload(payload()), {
    pinnedCertificateSHA256: pin, signerKeyId: DEVELOPMENT_REVIEW_SIGNER_KEY_ID,
  }), /REVIEW_ARCHIVE_BINDING_INVALID/);
  assert.throws(() => canonicalDetachedReviewJSON({ value: 1.25 }), /REVIEW_CANONICAL_NUMBER_INVALID/);
});
