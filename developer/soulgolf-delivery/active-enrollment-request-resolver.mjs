// Request-scoped bridge to Session 4's trusted active-enrollment lookup.
// Identity comes only from Supabase Auth and the verified mTLS peer. No request
// body or client header may assert member, installation, certificate, or lease.
import { createHash, X509Certificate } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { verifySignedMetadata } from '../session5/development-enrollment-v2.mjs';

const DEV_URL = 'https://rhkaerduobytsmezllpe.supabase.co';
const ORIGIN = 'https://golf-dev.soulanova.com';
const sha = value => createHash('sha256').update(value).digest('hex');
const fp = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function verifyResolvedArtifacts(value, { caDER, peerDER, memberScope, now }) {
  try {
    const record = value?.enrollmentRecord;
    const entitlement = value?.entitlement;
    const cert = new X509Certificate(peerDER);
    const profile = verifySignedMetadata(value.signedProfile, caDER, 16_384);
    const profileKeys = ['schemaVersion','profileRevision','enrollmentId','origin','developmentProjectRef','issuedAt',
      'enrollmentExpiresAt','certificateExpiresAt','caDERBase64','serverCertificateSHA256','tlsTrust',
      'clientCertificateSHA256','memberScope','installationScope','publicKeyX963SHA256'].sort();
    if (JSON.stringify(Object.keys(profile).sort()) !== JSON.stringify(profileKeys) ||
        profile.schemaVersion !== 'soulgolf.gps.enrollment.v2' || profile.profileRevision !== record.profileRevision ||
        profile.enrollmentId !== record.profileEnrollmentId || profile.memberScope !== memberScope ||
        profile.memberScope !== record.memberScope || profile.installationScope !== record.installationScope ||
        profile.clientCertificateSHA256 !== sha(peerDER) || profile.clientCertificateSHA256 !== record.clientCertificateSHA256 ||
        profile.publicKeyX963SHA256 !== record.publicKeyX963SHA256 || profile.origin !== ORIGIN ||
        profile.developmentProjectRef !== 'rhkaerduobytsmezllpe' ||
        profile.serverCertificateSHA256 !== record.profileServerCertificateSHA256 ||
        profile.tlsTrust !== record.profileTlsTrust ||
        profile.enrollmentExpiresAt !== record.enrollmentExpiresAt ||
        profile.certificateExpiresAt !== record.certificateExpiresAt ||
        !Buffer.from(profile.caDERBase64, 'base64').equals(caDER) ||
        Buffer.from(profile.caDERBase64, 'base64').toString('base64') !== profile.caDERBase64 ||
        !Number.isSafeInteger(profile.issuedAt) || profile.issuedAt > now ||
        record.revokedAt !== null || record.state !== 'active' ||
        !Number.isSafeInteger(record.enrollmentExpiresAt) || record.enrollmentExpiresAt <= now ||
        !Number.isSafeInteger(record.certificateExpiresAt) || record.certificateExpiresAt <= now ||
        record.certificateExpiresAt > record.enrollmentExpiresAt ||
        !cert.verify(new X509Certificate(caDER).publicKey) ||
        Date.parse(cert.validFrom) > now || Date.parse(cert.validTo) <= now ||
        Date.parse(cert.validTo) !== record.certificateExpiresAt ||
        !cert.keyUsage?.includes('1.3.6.1.5.5.7.3.2') || cert.keyUsage.includes('1.3.6.1.5.5.7.3.1') ||
        !fp(record.publicKeyX963SHA256) ||
        entitlement?.memberScope !== memberScope || entitlement.active !== true || entitlement.providerStatus !== 'active' ||
        entitlement.providerStatusActorVerified !== true || !Number.isSafeInteger(entitlement.accessUntil) ||
        entitlement.accessUntil <= now || !entitlement.providerStatusEvidence?.verified) return null;
    const spki = cert.publicKey.export({ format: 'der', type: 'spki' });
    const point = spki.subarray(spki.length - 65);
    if (point.length !== 65 || point[0] !== 4 || sha(point) !== record.publicKeyX963SHA256) return null;
    // Keep the verified signed profile available to trusted server-side
    // request-scope policy construction. The course handler needs the exact
    // original signed payload when binding a fresh permission after first-time
    // enrollment; deriving a profile from client fields or enrollment columns
    // would not prove that the device accepted the signed issuer response.
    // This object is returned only to the in-process resolver caller and is
    // never serialized into HTTP responses or telemetry.
    const stableProfilePayload = Buffer.from(value.signedProfile.payloadBase64, 'base64');
    if (sha(stableProfilePayload) !== sha(Buffer.from(JSON.stringify(profile)))) return null;
    return Object.freeze({ memberScope, installationScope: record.installationScope,
      enrollmentId: record.profileEnrollmentId, profileRevision: record.profileRevision,
      clientCertificateSHA256: record.clientCertificateSHA256, publicKeyX963SHA256: record.publicKeyX963SHA256,
      enrollmentExpiresAt: record.enrollmentExpiresAt, certificateExpiresAt: record.certificateExpiresAt,
      entitlementRevision: entitlement.entitlementRevision, providerUpdateRevision: entitlement.providerUpdateRevision,
      entitlementUntil: entitlement.accessUntil,
      validUntil: Math.min(record.enrollmentExpiresAt, record.certificateExpiresAt, entitlement.accessUntil),
      verifiedProfile: Object.freeze(profile), stableProfilePayload,
      // Preserve the exact original signed profile envelope in process memory
      // so request-time course policy construction can independently verify
      // the issuer signature. Never serialize it to an HTTP response/log.
      signedProfile: Object.freeze({ ...value.signedProfile }) });
  } catch { return null; }
}

/** Build a fail-closed request resolver from the existing Session 4 adapter. */
export async function prepareActiveEnrollmentRequestResolver({ runtimeConfig, artifactRecovery,
  readPrivate, importImpl = specifier => import(specifier), fetchImpl = fetch, now = Date.now } = {}) {
  if (!runtimeConfig || !artifactRecovery || typeof artifactRecovery.read !== 'function' ||
      typeof readPrivate !== 'function') return null;
  const [credentialsBytes, caBytes] = await Promise.all([
    readPrivate(runtimeConfig.credentialsFile), Promise.resolve(runtimeConfig.pinnedCA),
  ]);
  let credentials;
  try { credentials = JSON.parse(credentialsBytes.toString('utf8')); } finally { credentialsBytes.fill?.(0); }
  const ca = new X509Certificate(caBytes);
  if (credentials.supabaseUrl !== DEV_URL || !/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(credentials.publishableKey || '') ||
      !/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(credentials.secretKey || '') || !ca.ca) throw Error('ACTIVE_ENROLLMENT_TRUST_CONFIG_INVALID');
  const module = await importImpl(pathToFileURL(resolve(runtimeConfig.contextAdapterModulePath)).href);
  if (typeof module.createSoulGolfWatchV2ContextAdapters !== 'function') throw Error('SESSION4_ENROLLMENT_RESOLVER_UNAVAILABLE');
  const context = module.createSoulGolfWatchV2ContextAdapters({ supabaseUrl: credentials.supabaseUrl,
    publishableKey: credentials.publishableKey, secretKey: credentials.secretKey, enrollmentArtifactRecovery: artifactRecovery, fetchImpl,
    now: () => now() });
  if (typeof context.verifyMember !== 'function' || typeof context.resolveActiveEnrollment !== 'function')
    throw Error('SESSION4_ENROLLMENT_RESOLVER_CONTRACT_INVALID');
  const resolveRequest = async req => {
    try {
      if (req?.socket?.encrypted !== true || req.socket.authorized !== true || req.headers?.origin) return null;
      const authorization = req.headers?.authorization;
      if (typeof authorization !== 'string' || authorization.length > 16_400 || !/^Bearer [^\s]+$/.test(authorization)) return null;
      const peerDER = req.socket.getPeerCertificate?.()?.raw;
      if (!Buffer.isBuffer(peerDER)) return null;
      const member = await context.verifyMember(authorization.slice(7));
      if (typeof member?.id !== 'string') return null;
      const resolved = await context.resolveActiveEnrollment({ memberScope: member.id, clientCertificateSHA256: sha(peerDER) });
      return resolved ? verifyResolvedArtifacts(resolved, { caDER: ca.raw, peerDER, memberScope: member.id, now: now() }) : null;
    } catch { return null; }
  };
  // Uses Session 4's member/course metadata and entitlement authorities to
  // mint the short-lived access statement. Sequence values are not inferred:
  // the entitlement revision and provider-update sequence come from their
  // respective authoritative records.
  resolveRequest.loadCacheAccessState = async ({ enrollment, publicId, checkedAt = now() } = {}) => {
    if (!enrollment || typeof enrollment.memberScope !== 'string' || typeof enrollment.installationScope !== 'string' ||
        typeof context.loadCourseBinding !== 'function' || typeof context.loadEntitlement !== 'function') return null;
    try {
      const [entitlement, course] = await Promise.all([
        context.loadEntitlement({ memberScope: enrollment.memberScope }),
        context.loadCourseBinding({ memberScope: enrollment.memberScope, installationScope: enrollment.installationScope, publicId }),
      ]);
      if (!entitlement?.active || entitlement.providerStatus !== 'active' || entitlement.providerStatusActorVerified !== true ||
          !course || course.memberScope !== enrollment.memberScope || course.installationScope !== enrollment.installationScope ||
          course.publicId !== publicId || !Number.isSafeInteger(course.providerUpdateSequence) ||
          !Number.isSafeInteger(entitlement.entitlementRevision) || !Number.isSafeInteger(entitlement.accessUntil) ||
          course.expiresAt <= checkedAt || entitlement.accessUntil <= checkedAt) return null;
      return Object.freeze({ schemaVersion: 'soulgolf.course-cache-account-state.v1', publicId,
        memberScope: enrollment.memberScope, installationScope: enrollment.installationScope,
        reviewedAt: checkedAt, validUntil: Math.min(course.expiresAt, enrollment.validUntil, entitlement.accessUntil),
        sequence: entitlement.entitlementRevision, providerUpdateSequence: course.providerUpdateSequence,
        subscriptionActive: true, accountActive: true, memberActive: true,
        evidenceRef: 'session4-trusted-member-entitlement+course-cache-binding' });
    } catch { return null; }
  };
  return resolveRequest;
}
