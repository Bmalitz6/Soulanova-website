import { createHash, randomBytes } from 'node:crypto';
import { signedMetadata, verifySignedMetadata } from './development-enrollment-v2.mjs';
import {
  SCORECARD_WATCH_V2_ROUND18_CHALLENGE,
  scorecardWatchV2AttributionSHA256,
  verifyDeviceLocalScorecardRound18Proof,
  signScorecardWatchV2Round18Permission,
} from './scorecard-watch-v2-round18.mjs';

export const SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE = '/session5/scorecard-watch-v2-round18-challenge';
export const SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE = '/session5/scorecard-watch-v2-round18-authorize';
const HASH = /^[a-f0-9]{64}$/;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const exact = (v, keys) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const fail = code => { throw Error(code); };

/** Separate whole-round protocol. No course data is persisted and this handler is disabled by default. */
export function createScorecardWatchV2Round18Issuer({ enabled = false, contextAdapters, resolveTrustedSource,
  sequenceStore, verifyDevice, signingKeyProvider, now = Date.now } = {}) {
  return async (req, res) => {
    let signingKey;
    const send = (status, body = { available: false, providerRequests: 0, paidRequestsAuthorized: 0 }) => {
      if (res.headersSent) return;
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store, max-age=0' });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method !== 'POST' || ![SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE, SCORECARD_WATCH_V2_ROUND18_AUTHORIZE_ROUTE].includes(req.url)) return send(404);
      if (!enabled) return send(423);
      const peer = req.socket?.getPeerCertificate?.()?.raw;
      if (req.socket?.encrypted !== true || req.socket.authorized !== true || req.headers.origin || !Buffer.isBuffer(peer)) return send(403);
      const bearer = req.headers.authorization;
      if (typeof bearer !== 'string' || !/^Bearer [^\s]+$/.test(bearer) || !contextAdapters?.verifyMember ||
          !contextAdapters?.loadTrustedChallengeContext || !contextAdapters?.createTrustedRound18ChallengeContext ||
          !contextAdapters?.validateVerifiedScorecardRound18 || typeof resolveTrustedSource !== 'function' ||
          typeof sequenceStore?.reserve !== 'function' || typeof sequenceStore?.finalize !== 'function' ||
          typeof sequenceStore?.consume !== 'function' || typeof verifyDevice !== 'function' || typeof signingKeyProvider !== 'function') {
        fail('WATCH_V2_ROUND18_RUNTIME_UNAVAILABLE');
      }
      let raw = '';
      for await (const chunk of req) { raw += chunk.toString('utf8'); if (Buffer.byteLength(raw) > 131072) return send(413); }
      const q = JSON.parse(raw), user = await contextAdapters.verifyMember(bearer.slice(7));
      if (!user?.id) fail('WATCH_V2_ROUND18_MEMBER_INVALID');
      const peerCertificateDER = new Uint8Array(peer), peerCertificateSHA256 = sha(peer);
      const challengeRoute = req.url === SCORECARD_WATCH_V2_ROUND18_CHALLENGE_ROUTE;
      const allowed = challengeRoute
        ? ['holesSnapshotSHA256', 'installationScope', 'publicId', 'signedAccess', 'signedAcquisition', 'signedPermission']
        : ['installationScope', 'phoneProof', 'publicId', 'signedAccess', 'signedAcquisition', 'signedChallenge', 'signedPermission'];
      if (!exact(q, allowed) || !HASH.test(challengeRoute ? q.holesSnapshotSHA256 : '0'.repeat(64)) ||
          typeof q.installationScope !== 'string' || typeof q.publicId !== 'string') fail('WATCH_V2_ROUND18_REQUEST_INVALID');

      const loadContext = () => contextAdapters.loadTrustedChallengeContext({ publicId: q.publicId, memberScope: user.id,
        installationScope: q.installationScope, peerCertificateSHA256, peerCertificateDER });
      const trusted = await loadContext();
      if (!trusted || trusted.memberScope !== user.id || trusted.publicId !== q.publicId ||
          trusted.phoneInstallationScope !== q.installationScope || trusted.phoneCertificateSHA256 !== peerCertificateSHA256 ||
          !await verifyDevice(trusted, now())) fail('WATCH_V2_ROUND18_TRUSTED_CONTEXT_REQUIRED');
      if (!Number.isSafeInteger(trusted.roundValidUntil) || trusted.roundValidUntil <= now()) fail('WATCH_V2_ROUND18_TRUSTED_ROUND_EXPIRY_MISSING');
      const source = await resolveTrustedSource({ publicId: q.publicId, memberScope: user.id, installationScope: q.installationScope,
        peerCertificateSHA256, peerCertificateDER, signedPermission: q.signedPermission,
        signedAcquisition: q.signedAcquisition, signedAccess: q.signedAccess, trustedContext: trusted });
      if (!source?.pinnedCA || !source.verifiedSnapshots || !source.verifiedSource) fail('WATCH_V2_ROUND18_SOURCE_UNAVAILABLE');
      const { permission, acquisition, access } = source.verifiedSnapshots;
      const attribution = permission?.attribution;
      if (!attribution || Object.keys(attribution).sort().join(',') !== 'disclosure,providerName') fail('WATCH_V2_ROUND18_ATTRIBUTION_MISSING');
      const attributionEnvelopeSHA256 = source.verifiedSource.attributionEnvelopeSHA256;
      const attributionSourceEvidenceSHA256 = source.verifiedSource.attributionSourceEvidenceSHA256;
      if (!HASH.test(attributionEnvelopeSHA256 || '') || attributionEnvelopeSHA256 !== source.verifiedSource.sourcePermissionSHA256 ||
          !HASH.test(attributionSourceEvidenceSHA256 || '') || attributionEnvelopeSHA256 !== permission.signedEnvelopeSHA256) {
        fail('WATCH_V2_ROUND18_ATTRIBUTION_PROVENANCE_INVALID');
      }
      const attributionSHA256 = scorecardWatchV2AttributionSHA256(attribution);
      const effectiveRoundValidUntil = source.verifiedSource.effectiveRoundValidUntil;
      if (!Number.isSafeInteger(effectiveRoundValidUntil) || effectiveRoundValidUntil <= now() ||
          !Number.isSafeInteger(source.verifiedSource.maximumAccessValidUntil) ||
          effectiveRoundValidUntil !== Math.min(trusted.roundValidUntil, source.verifiedSource.maximumAccessValidUntil)) {
        fail('WATCH_V2_EFFECTIVE_ROUND_DEADLINE_INVALID');
      }
      const current = async () => {
        const value = await loadContext();
        if (typeof contextAdapters.assertCurrentWatchV2Context === 'function') contextAdapters.assertCurrentWatchV2Context({ expected: trusted, current: value });
        else if (!value || value.bindingSHA256 !== trusted.bindingSHA256 || value.roundRevision !== trusted.roundRevision ||
            value.pairRevision !== trusted.pairRevision || value.entitlementRevision !== trusted.entitlementRevision ||
            value.providerUpdateRevision !== trusted.providerUpdateRevision) fail('WATCH_V2_ROUND18_CONTEXT_STALE');
        return value;
      };

      if (challengeRoute) {
        const t = now(), challengeId = randomBytes(18).toString('base64url'), nonceBase64 = randomBytes(32).toString('base64');
        const expiresAt = Math.min(t + 60_000, source.verifiedSource.sourceExpiresAt, source.verifiedSource.sourceAccessValidUntil,
          trusted.pairValidUntil, effectiveRoundValidUntil, trusted.entitlementAccessUntil, trusted.phoneEnrollmentExpiresAt, trusted.phoneCertificateExpiresAt);
        if (![t, expiresAt].every(Number.isSafeInteger) || expiresAt <= t) fail('WATCH_V2_ROUND18_CHALLENGE_EXPIRED');
        const reservation = {
          challengeId, nonceSHA256: sha(Buffer.from(nonceBase64, 'base64')), holesSnapshotSHA256: q.holesSnapshotSHA256,
          attributionSHA256, memberId: user.id, phoneInstallationScope: trusted.phoneInstallationScope,
          phoneCertificateSHA256: trusted.phoneCertificateSHA256, watchInstallationScope: trusted.watchInstallationScope,
          pairingBindingSHA256: trusted.pairingBindingSHA256, pairGeneration: trusted.pairGeneration, pairRevision: trusted.pairRevision,
          roundId: trusted.roundId, roundRevision: trusted.roundRevision, roundValidUntil: effectiveRoundValidUntil, publicId: q.publicId,
          courseId: trusted.selectedCourseId ?? trusted.courseId ?? trusted.challengePayload?.selectedCourseId ?? trusted.challengePayload?.courseId ?? q.publicId,
          teeId: trusted.selectedTeeId, sourcePermissionSHA256: source.verifiedSource.sourcePermissionSHA256,
          sourceAcquisitionSHA256: source.verifiedSource.sourceAcquisitionSHA256, sourceNormalizedSHA256: source.verifiedSource.sourceNormalizedSHA256,
          providerUpdateSequence: trusted.providerUpdateSequence, sourceFetchedAt: source.verifiedSource.sourceFetchedAt,
          sourceExpiresAt: source.verifiedSource.sourceExpiresAt, sourceAccessValidUntil: source.verifiedSource.sourceAccessValidUntil,
          entitlementRevision: trusted.entitlementRevision, entitlementAccessUntil: trusted.entitlementAccessUntil,
          providerUpdateRevision: trusted.providerUpdateRevision, issuedAt: t, expiresAt,
        };
        if (typeof reservation.courseId !== 'string' || typeof reservation.teeId !== 'string') fail('WATCH_V2_ROUND18_SELECTION_CONTEXT_MISSING');
        const sequence = await sequenceStore.reserve(reservation);
        if (!Number.isSafeInteger(sequence) || sequence < 1) fail('WATCH_V2_ROUND18_SEQUENCE_INVALID');
        const payload = { schemaVersion: SCORECARD_WATCH_V2_ROUND18_CHALLENGE, challengeId, nonceBase64,
          memberScope: user.id, phoneInstallationScope: trusted.phoneInstallationScope, phoneCertificateSHA256: trusted.phoneCertificateSHA256,
          watchInstallationScope: trusted.watchInstallationScope, pairingBindingSHA256: trusted.pairingBindingSHA256,
          pairGeneration: trusted.pairGeneration, pairRevision: trusted.pairRevision, roundId: trusted.roundId,
          roundRevision: trusted.roundRevision, sequence, pairValidUntil: trusted.pairValidUntil,
          roundValidUntil: effectiveRoundValidUntil, entitlementRevision: trusted.entitlementRevision,
          providerUpdateRevision: trusted.providerUpdateRevision, entitlementAccessUntil: trusted.entitlementAccessUntil,
          attributionEnvelopeSHA256, attributionSourceEvidenceSHA256,
          publicId: q.publicId, courseId: reservation.courseId, teeId: trusted.selectedTeeId,
          sourcePermissionSHA256: source.verifiedSource.sourcePermissionSHA256, sourceAcquisitionSHA256: source.verifiedSource.sourceAcquisitionSHA256,
          sourceNormalizedSHA256: source.verifiedSource.sourceNormalizedSHA256, sourceFetchedAt: source.verifiedSource.sourceFetchedAt,
          sourceExpiresAt: source.verifiedSource.sourceExpiresAt, sourceAccessValidUntil: source.verifiedSource.sourceAccessValidUntil,
          holesSnapshotSHA256: q.holesSnapshotSHA256, attributionSHA256, issuedAt: t, expiresAt };
        signingKey = await signingKeyProvider();
        const signedChallenge = signedMetadata(payload, signingKey), payloadBytes = Buffer.from(signedChallenge.payloadBase64, 'base64');
        const signatureBytes = Buffer.from(signedChallenge.signatureBase64, 'base64');
        if (!await sequenceStore.finalize({ challengeId, sequence, payloadSHA256: sha(payloadBytes), signatureSHA256: sha(signatureBytes) })) fail('WATCH_V2_ROUND18_CHALLENGE_FINALIZE_FAILED');
        await current();
        return send(200, { schemaVersion: 'soulgolf.scorecard-watch.v2-round18-challenge-response.v1', signedChallenge,
          providerRequests: 0, paidRequestsAuthorized: 0 });
      }

      const signedChallenge = q.signedChallenge;
      const challenge = verifySignedMetadata(signedChallenge, source.pinnedCA, 16384);
      if (challenge.schemaVersion !== SCORECARD_WATCH_V2_ROUND18_CHALLENGE || challenge.memberScope !== user.id ||
          challenge.phoneInstallationScope !== q.installationScope || challenge.publicId !== q.publicId ||
          challenge.courseId !== (trusted.selectedCourseId ?? q.publicId) ||
          challenge.phoneCertificateSHA256 !== peerCertificateSHA256 || challenge.sourcePermissionSHA256 !== source.verifiedSource.sourcePermissionSHA256 ||
          challenge.sourceAcquisitionSHA256 !== source.verifiedSource.sourceAcquisitionSHA256 ||
          challenge.sourceNormalizedSHA256 !== source.verifiedSource.sourceNormalizedSHA256 ||
          challenge.sourceExpiresAt !== source.verifiedSource.sourceExpiresAt || challenge.sourceAccessValidUntil !== source.verifiedSource.sourceAccessValidUntil ||
          challenge.pairGeneration !== trusted.pairGeneration || challenge.pairRevision !== trusted.pairRevision ||
          challenge.roundId !== trusted.roundId || challenge.roundRevision !== trusted.roundRevision || challenge.teeId !== trusted.selectedTeeId ||
          challenge.pairValidUntil !== trusted.pairValidUntil || challenge.roundValidUntil !== effectiveRoundValidUntil ||
          challenge.attributionEnvelopeSHA256 !== attributionEnvelopeSHA256 ||
          challenge.attributionSourceEvidenceSHA256 !== attributionSourceEvidenceSHA256 ||
          challenge.attributionSHA256 !== scorecardWatchV2AttributionSHA256(attribution) ||
          challenge.entitlementRevision !== trusted.entitlementRevision || challenge.providerUpdateRevision !== trusted.providerUpdateRevision ||
          challenge.entitlementAccessUntil !== trusted.entitlementAccessUntil ||
          challenge.watchInstallationScope !== trusted.watchInstallationScope || challenge.pairingBindingSHA256 !== trusted.pairingBindingSHA256 ||
          challenge.expiresAt <= now()) fail('WATCH_V2_ROUND18_CHALLENGE_CONTEXT_MISMATCH');
      await current();
      const challengeBytes = Buffer.from(signedChallenge.payloadBase64, 'base64'), challengePayloadSHA256 = sha(challengeBytes);
      const proofBytes = Buffer.from(q.phoneProof?.payloadBase64 ?? '', 'base64');
      if (!proofBytes.length || proofBytes.toString('base64') !== q.phoneProof.payloadBase64) fail('WATCH_V2_ROUND18_PHONE_PROOF_INVALID');
      const phoneProofSHA256 = sha(proofBytes);
      const consumeChallenge = async record => {
        if (!exact(record, ['challengeId', 'expiresAt', 'holesSnapshotSHA256', 'nonceSHA256', 'payloadSHA256', 'sequence']) ||
            record.challengeId !== challenge.challengeId || record.sequence !== challenge.sequence || record.payloadSHA256 !== challengePayloadSHA256 ||
            record.holesSnapshotSHA256 !== challenge.holesSnapshotSHA256 || record.expiresAt !== challenge.expiresAt || record.expiresAt <= now() ||
            record.nonceSHA256 !== sha(Buffer.from(challenge.nonceBase64, 'base64'))) return false;
        return await sequenceStore.consume({ challengeId: challenge.challengeId, sequence: challenge.sequence,
          payloadSHA256: challengePayloadSHA256, holesSnapshotSHA256: challenge.holesSnapshotSHA256, phoneProofSHA256 });
      };
      const verifiedContext = { ...trusted, ...source.verifiedSource, ...challenge,
        courseId: challenge.courseId, selectedCourseId: challenge.courseId, selectedTeeId: challenge.teeId,
        sourceAccessValidUntil: source.verifiedSource.sourceAccessValidUntil,
        pairingActive: true, revoked: false, entitlementActive: true, afterSequence: challenge.sequence - 1,
        attribution, attributionSHA256, consumeChallenge };
      // The proof verifier checks the pinned issuer challenge, enrolled phone certificate,
      // all context and 18-hole digest before the durable RPC can consume it.
      const verifiedScorecard = await verifyDeviceLocalScorecardRound18Proof({ proof: q.phoneProof,
        phoneCertificateDER: trusted.phoneCertificateDER, signedChallenge, pinnedCA: source.pinnedCA, context: verifiedContext, now: now() });
      const latest = await current();
      const roundContext = await contextAdapters.createTrustedRound18ChallengeContext({ trustedContext: { ...trusted,
        ...source.verifiedSource, ...challenge, roundValidUntil: effectiveRoundValidUntil, sequence: challenge.sequence, holesSnapshotSHA256: challenge.holesSnapshotSHA256,
        attributionSHA256, sourceAccessValidUntil: source.verifiedSource.sourceAccessValidUntil },
        permission, acquisition, access, verifiedScorecard });
      const validated = await contextAdapters.validateVerifiedScorecardRound18({ trustedContext: { ...roundContext,
        ...latest, ...roundContext, sequence: challenge.sequence, holesSnapshotSHA256: challenge.holesSnapshotSHA256,
        attributionSHA256, sourceAccessValidUntil: source.verifiedSource.sourceAccessValidUntil }, verifiedScorecard, attribution });
      if (validated.holesSnapshotSHA256 !== challenge.holesSnapshotSHA256 || validated.courseId !== q.publicId ||
          validated.tee.id !== trusted.selectedTeeId || validated.roundValidUntil !== effectiveRoundValidUntil) fail('WATCH_V2_ROUND18_VERIFIED_SELECTION_MISMATCH');
      await current();
      const issuedAt = now();
      const permissionInput = { challengeId: challenge.challengeId, challengePayloadSHA256,
        memberScope: user.id, phoneInstallationScope: trusted.phoneInstallationScope, phoneCertificateSHA256: peerCertificateSHA256,
        watchInstallationScope: trusted.watchInstallationScope, pairingBindingSHA256: trusted.pairingBindingSHA256,
        pairGeneration: trusted.pairGeneration, pairRevision: trusted.pairRevision, roundId: trusted.roundId,
        roundRevision: trusted.roundRevision, sequence: challenge.sequence,
        course: validated.course, tee: validated.tee, holes: validated.holes, attribution, assetReferences: [],
        sourcePermissionSHA256: source.verifiedSource.sourcePermissionSHA256,
        sourceAcquisitionSHA256: source.verifiedSource.sourceAcquisitionSHA256,
        sourceNormalizedSHA256: source.verifiedSource.sourceNormalizedSHA256,
        sourceFetchedAt: source.verifiedSource.sourceFetchedAt, sourceExpiresAt: source.verifiedSource.sourceExpiresAt,
        accessValidUntil: source.verifiedSource.sourceAccessValidUntil, pairValidUntil: trusted.pairValidUntil,
        roundValidUntil: effectiveRoundValidUntil, entitlementAccessUntil: trusted.entitlementAccessUntil,
        attributionEnvelopeSHA256, attributionSourceEvidenceSHA256,
        challengeExpiresAt: challenge.expiresAt, entitlementRevision: trusted.entitlementRevision,
        providerUpdateRevision: trusted.providerUpdateRevision, issuedAt };
      signingKey = await signingKeyProvider();
      const signedPermission = signScorecardWatchV2Round18Permission(permissionInput, signingKey, issuedAt);
      return send(200, { schemaVersion: 'soulgolf.scorecard-watch.v2-round18-issuer-response.v1', signedPermission,
        providerRequests: 0, paidRequestsAuthorized: 0 });
    } catch (error) {
      const reason = /^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message ?? '') ? error.message : 'WATCH_V2_ROUND18_DENIED';
      return send(403, { available: false, reason, providerRequests: 0, paidRequestsAuthorized: 0 });
    } finally { signingKey?.fill?.(0); }
  };
}
