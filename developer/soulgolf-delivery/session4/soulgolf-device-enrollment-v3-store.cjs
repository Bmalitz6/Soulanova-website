'use strict';

const { createHash } = require('node:crypto');

const DEV_PROJECT = 'rhkaerduobytsmezllpe';
const DEV_URL = `https://${DEV_PROJECT}.supabase.co`;
const POLICY_PATH = '/rest/v1/soulgolf_device_enrollment_v3_policy';
const ENROLLMENTS_PATH = '/rest/v1/soulgolf_device_cache_enrollments';
const CHALLENGES_PATH = '/rest/v1/soulgolf_device_enrollment_v3_challenges';
const ENROLL_PATH = '/rest/v1/rpc/consume_soulgolf_device_enrollment_v3';
const INSTALL = /^[-A-Za-z0-9_]{1,150}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/;
const ENROLLMENT = /^[-A-Za-z0-9_:.]{1,150}$/;
const ORIGIN = 'https://golf-dev.soulanova.com';
const TLS_TRUST = 'system-pki-hostname-validated+signed-leaf-sha256';
const DAY_MS = 86_400_000;
const MAX_TTL_SECONDS = 90 * 24 * 60 * 60;
const MAX_ACTIVE_DEVICES = 2;

function fail(code) { const e = new Error(code); e.code = code; throw e; }
function isDevelopmentServiceRoleJwt(value, now) {
  if (typeof value !== 'string') return false;
  const parts = value.split('.');
  if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return header?.alg === 'HS256' && header?.typ === 'JWT'
      && claims?.iss === 'supabase' && claims?.ref === DEV_PROJECT && claims?.role === 'service_role'
      && Number.isSafeInteger(claims.exp) && claims.exp * 1000 > now()
      && (claims.nbf === undefined || Number.isFinite(claims.nbf) && claims.nbf * 1000 <= now());
  } catch { return false; }
}
function requestDigest(input) {
  const stable = {
    memberScope: input.memberScope,
    installationScope: input.installationScope,
    publicKeyX963SHA256: input.publicKeyX963SHA256,
    csrSHA256: input.csrSHA256,
    entitlementRevision: input.entitlementRevision,
    policyRevision: input.policyRevision,
  };
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}
function challengeView(row) {
  return Object.freeze({
    challengeId: row.challenge_id,
    nonceSHA256: row.nonce_sha256,
    challengePayloadSHA256: row.challenge_payload_sha256,
    requestSHA256: row.request_sha256,
    idempotencyKeySHA256: row.idempotency_key_sha256,
    memberScope: row.member_id,
    installationScope: row.installation_scope,
    publicKeyX963SHA256: row.public_key_x963_sha256,
    csrSHA256: row.csr_sha256,
    entitlementRevision: row.entitlement_revision,
    policyRevision: row.policy_revision,
    issuedAt: Date.parse(row.issued_at),
    expiresAt: Date.parse(row.expires_at),
    signedChallengePayloadBase64: row.signed_challenge_payload_base64,
    signedChallengeSignatureBase64: row.signed_challenge_signature_base64,
  });
}

function createDeviceEnrollmentV3Store({ projectUrl, serviceRoleKey, serviceRoleJwt, fetcher = fetch, now = Date.now } = {}) {
  if (projectUrl !== DEV_URL || typeof serviceRoleKey !== 'string' || !/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(serviceRoleKey) ||
      typeof fetcher !== 'function' || typeof now !== 'function' ||
      !isDevelopmentServiceRoleJwt(serviceRoleJwt, now)) {
    fail('DEVICE_ENROLLMENT_STORE_DEVELOPMENT_CONFIG_REQUIRED');
  }

  async function request(path, { method = 'GET', body, prefer } = {}) {
    let response;
    try {
      response = await fetcher(`${DEV_URL}${path}`, {
        method,
        headers: {
          apikey: serviceRoleKey,
          authorization: `Bearer ${serviceRoleJwt}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(prefer ? { prefer } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: 'no-store',
        redirect: 'error',
      });
    } catch { fail('DEVICE_ENROLLMENT_STORE_UNAVAILABLE'); }
    if (!response?.ok) {
      fail(response?.status === 409 ? 'DEVICE_ENROLLMENT_STORE_CONFLICT' : 'DEVICE_ENROLLMENT_STORE_UNAVAILABLE');
    }
    if (method === 'POST' && prefer === 'return=minimal') return null;
    try { return await response.json(); } catch { fail('DEVICE_ENROLLMENT_STORE_RESPONSE_INVALID'); }
  }

  async function loadPolicy() {
    const query = new URLSearchParams({
      policy_key: 'eq.development',
      select: 'policy_key,enabled,max_active_devices,max_enrollment_ttl_seconds,max_certificate_ttl_seconds,policy_revision',
      limit: '2',
    });
    const rows = await request(`${POLICY_PATH}?${query}`);
    if (!Array.isArray(rows) || rows.length !== 1) return null;
    const p = rows[0];
    if (p.policy_key !== 'development' || typeof p.enabled !== 'boolean' ||
        !Number.isSafeInteger(p.policy_revision) || p.policy_revision < 1 ||
        !Number.isSafeInteger(p.max_active_devices) || p.max_active_devices !== MAX_ACTIVE_DEVICES ||
        p.max_enrollment_ttl_seconds !== MAX_TTL_SECONDS || p.max_certificate_ttl_seconds !== MAX_TTL_SECONDS) return null;
    return Object.freeze({
      enabled: p.enabled,
      maxActiveDevices: p.max_active_devices,
      maxEnrollmentTtlSeconds: p.max_enrollment_ttl_seconds,
      maxCertificateTtlSeconds: p.max_certificate_ttl_seconds,
      policyRevision: p.policy_revision,
    });
  }

  async function loadEnrollment(memberScope, installationScope) {
    if (typeof memberScope !== 'string' || !UUID.test(memberScope) ||
        typeof installationScope !== 'string' || !INSTALL.test(installationScope)) return null;
    const query = new URLSearchParams({
      member_id: `eq.${memberScope}`,
      installation_scope: `eq.${installationScope}`,
      select: 'member_id,installation_scope,public_key_x963_sha256,client_certificate_sha256,enrollment_expires_at,certificate_expires_at,revoked_at,profile_enrollment_id,profile_revision,profile_sha256,profile_origin,profile_server_certificate_sha256,profile_tls_trust',
      limit: '2',
    });
    const rows = await request(`${ENROLLMENTS_PATH}?${query}`);
    if (!Array.isArray(rows) || rows.length !== 1) return null;
    const row = rows[0];
    if (row.member_id !== memberScope || row.installation_scope !== installationScope ||
        !SHA256.test(row.public_key_x963_sha256) || !SHA256.test(row.client_certificate_sha256) ||
        !Number.isFinite(Date.parse(row.enrollment_expires_at)) ||
        !Number.isFinite(Date.parse(row.certificate_expires_at)) ||
        !Number.isSafeInteger(row.profile_revision) || row.profile_revision < 1 ||
        (row.profile_sha256 != null && !SHA256.test(row.profile_sha256)) ||
        (row.profile_enrollment_id != null && !ENROLLMENT.test(row.profile_enrollment_id))) return null;
    return Object.freeze({
      state: row.revoked_at == null && Date.parse(row.enrollment_expires_at) > now() &&
        Date.parse(row.certificate_expires_at) > now() ? 'active' : 'inactive',
      memberScope: row.member_id,
      installationScope: row.installation_scope,
      publicKeyX963SHA256: row.public_key_x963_sha256,
      clientCertificateSHA256: row.client_certificate_sha256,
      enrollmentExpiresAt: Date.parse(row.enrollment_expires_at),
      certificateExpiresAt: Date.parse(row.certificate_expires_at),
      revokedAt: row.revoked_at == null ? null : Date.parse(row.revoked_at),
      enrollmentId: row.profile_enrollment_id,
      profileRevision: row.profile_revision,
      profileSHA256: row.profile_sha256,
      profileOrigin: row.profile_origin,
      profileServerCertificateSHA256: row.profile_server_certificate_sha256,
      profileTlsTrust: row.profile_tls_trust,
    });
  }

  const challengeStore = Object.freeze({
    durable: true,
    atomic: true,
    async create(input) {
      if (!input || !/^[A-Za-z0-9_-]{24,120}$/.test(input.challengeId ?? '') ||
          !SHA256.test(input.nonceSHA256 ?? '') || !SHA256.test(input.challengePayloadSHA256 ?? '') ||
          !SHA256.test(input.idempotencyKeySHA256 ?? '') || !UUID.test(input.memberScope ?? '') ||
          !INSTALL.test(input.installationScope ?? '') || !SHA256.test(input.publicKeyX963SHA256 ?? '') ||
          !SHA256.test(input.csrSHA256 ?? '') || !Number.isSafeInteger(input.entitlementRevision) || input.entitlementRevision < 1 ||
          !Number.isSafeInteger(input.policyRevision) || input.policyRevision < 1 ||
          !Number.isSafeInteger(input.issuedAt) || !Number.isSafeInteger(input.expiresAt) ||
          input.issuedAt > now() || input.expiresAt <= now() || input.expiresAt <= input.issuedAt ||
          input.expiresAt - input.issuedAt > 60_000 ||
          typeof input.signedChallengePayloadBase64 !== 'string' || !input.signedChallengePayloadBase64 ||
          typeof input.signedChallengeSignatureBase64 !== 'string' || !input.signedChallengeSignatureBase64) return false;

      const row = {
        challenge_id: input.challengeId,
        schema_version: 'soulgolf.device-enrollment-v3.challenge.v1',
        nonce_sha256: input.nonceSHA256,
        challenge_payload_sha256: input.challengePayloadSHA256,
        request_sha256: requestDigest(input),
        idempotency_key_sha256: input.idempotencyKeySHA256,
        member_id: input.memberScope,
        installation_scope: input.installationScope,
        public_key_x963_sha256: input.publicKeyX963SHA256,
        csr_sha256: input.csrSHA256,
        entitlement_revision: input.entitlementRevision,
        policy_revision: input.policyRevision,
        issued_at: new Date(input.issuedAt).toISOString(),
        expires_at: new Date(input.expiresAt).toISOString(),
        signed_challenge_payload_base64: input.signedChallengePayloadBase64,
        signed_challenge_signature_base64: input.signedChallengeSignatureBase64,
      };
      try {
        await request(CHALLENGES_PATH, { method: 'POST', body: row, prefer: 'return=minimal' });
        return Object.freeze({ result: 'created', challenge: challengeView(row) });
      } catch (error) {
        if (error?.code !== 'DEVICE_ENROLLMENT_STORE_CONFLICT') throw error;
        const query = new URLSearchParams({
          member_id: `eq.${input.memberScope}`,
          installation_scope: `eq.${input.installationScope}`,
          idempotency_key_sha256: `eq.${input.idempotencyKeySHA256}`,
          select: 'challenge_id,nonce_sha256,challenge_payload_sha256,request_sha256,idempotency_key_sha256,member_id,installation_scope,public_key_x963_sha256,csr_sha256,entitlement_revision,policy_revision,issued_at,expires_at,signed_challenge_payload_base64,signed_challenge_signature_base64',
          limit: '2',
        });
        const existing = await request(`${CHALLENGES_PATH}?${query}`);
        if (!Array.isArray(existing) || existing.length !== 1) return false;
        const prior = existing[0];
        if (prior.request_sha256 !== row.request_sha256 || prior.public_key_x963_sha256 !== row.public_key_x963_sha256 ||
            prior.csr_sha256 !== row.csr_sha256 || prior.entitlement_revision !== row.entitlement_revision ||
            prior.policy_revision !== row.policy_revision || Date.parse(prior.expires_at) <= now()) return false;
        return Object.freeze({ result: 'reused', challenge: challengeView(prior) });
      }
    },
    async consumeAndCreateEnrollment(input) {
      if (!input || !/^[A-Za-z0-9_-]{24,120}$/.test(input.challengeId ?? '') ||
          !SHA256.test(input.nonceSHA256 ?? '') || !SHA256.test(input.challengePayloadSHA256 ?? '') ||
          !SHA256.test(input.deviceProofSHA256 ?? '') || !UUID.test(input.memberScope ?? '') ||
          !INSTALL.test(input.installationScope ?? '') ||
          typeof input.publicKeyX963Base64 !== 'string' || !/^B[A-Za-z0-9+/]{86}=$/.test(input.publicKeyX963Base64) ||
          !SHA256.test(input.publicKeyX963SHA256 ?? '') || !SHA256.test(input.csrSHA256 ?? '') ||
          !Number.isSafeInteger(input.entitlementRevision) || input.entitlementRevision < 1 ||
          !Number.isSafeInteger(input.policyRevision) || input.policyRevision < 1 ||
          !ENROLLMENT.test(input.enrollmentId ?? '') || !SHA256.test(input.clientCertificateSHA256 ?? '') ||
          !Number.isSafeInteger(input.enrollmentExpiresAt) || !Number.isSafeInteger(input.certificateExpiresAt) ||
          !SHA256.test(input.profileSHA256 ?? '') || input.profileOrigin !== ORIGIN ||
          !SHA256.test(input.profileServerCertificateSHA256 ?? '') || input.profileTlsTrust !== TLS_TRUST) return false;
      if (input.enrollmentExpiresAt <= now() || input.enrollmentExpiresAt > now() + MAX_TTL_SECONDS * 1000 ||
          input.certificateExpiresAt <= now() || input.certificateExpiresAt > now() + MAX_TTL_SECONDS * 1000 ||
          input.enrollmentExpiresAt > input.certificateExpiresAt) return false;
      const result = await request(ENROLL_PATH, { method: 'POST', body: {
        p_challenge_id: input.challengeId,
        p_nonce_sha256: input.nonceSHA256,
        p_challenge_payload_sha256: input.challengePayloadSHA256,
        p_device_proof_sha256: input.deviceProofSHA256,
        p_member_id: input.memberScope,
        p_installation_scope: input.installationScope,
        p_public_key_x963_base64: input.publicKeyX963Base64,
        p_public_key_x963_sha256: input.publicKeyX963SHA256,
        p_csr_sha256: input.csrSHA256,
        p_entitlement_revision: input.entitlementRevision,
        p_policy_revision: input.policyRevision,
        p_enrollment_id: input.enrollmentId,
        p_client_certificate_sha256: input.clientCertificateSHA256,
        p_enrollment_expires_at: new Date(input.enrollmentExpiresAt).toISOString(),
        p_certificate_expires_at: new Date(input.certificateExpiresAt).toISOString(),
        p_profile_sha256: input.profileSHA256,
        p_profile_origin: input.profileOrigin,
        p_profile_server_certificate_sha256: input.profileServerCertificateSHA256,
        p_profile_tls_trust: input.profileTlsTrust,
      } });
      return typeof result === 'string' ? result : false;
    },
  });

  return Object.freeze({ loadPolicy, loadEnrollment, challengeStore });
}

module.exports = { createDeviceEnrollmentV3Store, DEV_PROJECT, DEV_URL, MAX_ACTIVE_DEVICES, MAX_TTL_SECONDS };
