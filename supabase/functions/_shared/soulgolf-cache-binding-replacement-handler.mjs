// Default-off HTTP handler core. It has no database/provider client; the Edge
// Function must inject authenticated server-side adapters and the pinned
// source verifier. No client-provided identity or verification boolean is used.
import { createHash, randomBytes } from 'node:crypto';
import { verifyDeviceCacheReplacementEvidence, verifyDeviceCacheReplacementSources, verifyDeviceCacheRegistrationEvidence,
  verifyDeviceCacheRegistrationSources, isProviderPublicId, CACHE_BINDING_REPLACEMENT } from './soulgolf-cache-binding-replacement.mjs';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const INSTALL = /^[-A-Za-z0-9_]{1,150}$/;
const SHA = /^[a-f0-9]{64}$/;
const fail = code => Object.assign(new Error(code), { code });
const sha = v => createHash('sha256').update(v).digest('hex');
const exact = (v, keys) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type':'application/json', 'cache-control':'no-store', pragma:'no-cache' } });
const b64 = b => Buffer.from(b).toString('base64');
const candidateReadbackMatches = (readback, source) => !!readback && exact(readback,
  ['schemaVersion','fetchedAt','expiresAt','providerUpdateSequence','normalizedSHA256']) &&
  readback.schemaVersion === 'soulgolf.course-device-cache-record.v1' &&
  readback.fetchedAt === source.fetchedAt && readback.expiresAt === source.expiresAt &&
  readback.providerUpdateSequence === source.providerUpdateSequence && readback.normalizedSHA256 === source.normalizedSHA256;

/**
 * All callbacks are server-side adapters. The V1 source verification is done
 * here with the server-loaded approved CA/profile pin, never a request pin.
 */
export function createCacheBindingReplacementHandler({
  enabled = false, registrationEnabled = false, verifyBearerToken, loadTrustedContext, loadRegistrationContext,
  signChallenge, insertChallenge, loadChallenge, loadChallengeByIdempotency, consumeChallenge,
  insertRegistrationChallenge, loadRegistrationChallenge, loadRegistrationChallengeByIdempotency, consumeRegistrationChallenge,
  trustedSystemRoots, now = Date.now, random = randomBytes,
}) {
  return async request => {
    if (!enabled && !registrationEnabled) return json(404, { error:'NOT_FOUND' });
    if (request.method !== 'POST') return json(405, { error:'METHOD_NOT_ALLOWED' });
    if (request.headers.has('origin')) return json(403, { error:'NATIVE_CLIENT_REQUIRED' });
    const auth = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(request.headers.get('authorization') ?? '');
    if (!auth) return json(401, { error:'AUTH_REQUIRED' });
    let user;
    try { user = await verifyBearerToken(auth[1]); } catch { return json(401, { error:'AUTH_INVALID' }); }
    const memberId = user?.id;
    if (!UUID.test(memberId ?? '') || user?.is_anonymous === true) return json(401, { error:'AUTH_INVALID' });

    let body;
    try {
      const bytes = Buffer.from(await request.arrayBuffer());
      if (bytes.length > 65536) return json(413, { error:'REQUEST_TOO_LARGE' });
      body = JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(bytes));
    } catch { return json(400, { error:'INVALID_JSON' }); }
    const isRegistration = body?.action === 'binding-register-challenge' || body?.action === 'binding-register-commit';
    if (isRegistration ? !registrationEnabled : !enabled) return json(404, { error:'NOT_FOUND' });
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        body.schemaVersion !== (isRegistration ? 'soulgolf.device-course-cache-binding-register.v1' : 'soulgolf.device-course-cache-binding-update.v1') ||
        !isProviderPublicId(body.publicId) || !INSTALL.test(body.installationScope ?? '')) return json(400, { error:'INVALID_REQUEST' });

    try {
      const context = isRegistration
        ? await loadRegistrationContext?.({ memberId, installationScope:body.installationScope, publicId:body.publicId })
        : await loadTrustedContext({ memberId, installationScope:body.installationScope, publicId:body.publicId });
      if (!context || context.memberId !== memberId || context.enrollment?.member_id !== memberId ||
          context.enrollment?.installation_scope !== body.installationScope) throw fail('TRUSTED_CONTEXT_UNAVAILABLE');
      if (!isRegistration && (context.binding?.member_id !== memberId || context.binding?.installation_scope !== body.installationScope ||
          context.binding?.public_id !== body.publicId)) throw fail('TRUSTED_CONTEXT_UNAVAILABLE');

      if (body.action === 'binding-register-challenge') {
        if (!exact(body, ['action','schemaVersion','installationScope','publicId','idempotencyKey','signedPermission','signedAcquisition','candidateReadback']) ||
            typeof body.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{22,128}$/.test(body.idempotencyKey)) return json(400, { error:'INVALID_REQUEST' });
        const source=verifyDeviceCacheRegistrationSources({signedPermission:body.signedPermission,signedAcquisition:body.signedAcquisition,
          candidateReadback:body.candidateReadback,authenticatedMemberId:memberId,installationScope:body.installationScope,
          publicId:body.publicId,trustedEnrollment:context.enrollment,trustedSourcePin:context.sourcePin,
          trustedEntitlement:context.entitlement,currentBinding:null,now:now(),trustedSystemRoots});
        if (!candidateReadbackMatches(body.candidateReadback,source)) return json(422,{error:'CANDIDATE_READBACK_MISMATCH',providerRequests:0});
        const idempotencyKeySHA256=sha(body.idempotencyKey);
        const matches=row=>!!row && row.member_id===memberId && row.installation_scope===body.installationScope &&
          row.public_id===body.publicId && row.expected_binding_revision===0 && row.idempotency_key_sha256===idempotencyKeySHA256 &&
          row.source_permission_sha256===source.sourcePermissionSHA256 && row.source_acquisition_sha256===source.sourceAcquisitionSHA256 &&
          row.normalized_sha256===source.normalizedSHA256 && Date.parse(row.course_fetched_at)===source.fetchedAt &&
          Date.parse(row.course_expires_at)===source.expiresAt && row.provider_update_sequence===source.providerUpdateSequence &&
          row.entitlement_revision===source.entitlementRevision && row.provider_revision===source.providerRevision;
        const responseFor=row=>{
          if (!matches(row)) return json(409,{error:'IDEMPOTENCY_CONFLICT',providerRequests:0});
          if (row.consumed_at!=null) {
            const current=context.binding;
            if (!current || current.revoked_at!=null || current.binding_revision!==1 ||
                current.source_permission_sha256!==row.source_permission_sha256 || current.source_acquisition_sha256!==row.source_acquisition_sha256 ||
                current.normalized_sha256!==row.normalized_sha256 || current.provider_update_sequence!==row.provider_update_sequence ||
                Date.parse(current.course_fetched_at)!==Date.parse(row.course_fetched_at) || Date.parse(current.course_expires_at)!==Date.parse(row.course_expires_at))
              return json(409,{error:'BINDING_STALE',providerRequests:0});
            return json(200,{schemaVersion:'soulgolf.device-course-cache-binding-register.commit-response.v1',result:'registered',
              bindingRevision:1,sourcePermissionSHA256:row.source_permission_sha256,sourceAcquisitionSHA256:row.source_acquisition_sha256,
              normalizedSHA256:row.normalized_sha256,fetchedAt:Date.parse(row.course_fetched_at),expiresAt:Date.parse(row.course_expires_at),
              providerUpdateSequence:row.provider_update_sequence,providerRequests:0,coursePayloadReturned:false});
          }
          // A previously issued create-only challenge cannot be resumed if a
          // binding appeared in the meantime. Never let an unconsumed stale
          // challenge race a replacement/revocation path.
          if (context.binding != null) return json(409,{error:'BINDING_ALREADY_EXISTS',providerRequests:0});
          if (Date.parse(row.expires_at)<=now()) return json(410,{error:'CHALLENGE_EXPIRED',providerRequests:0});
          const signedChallenge={algorithm:'ECDSA-SHA256',payloadBase64:row.signed_challenge_payload_base64,signatureBase64:row.signed_challenge_signature_base64};
          if (typeof signedChallenge.payloadBase64!=='string' || typeof signedChallenge.signatureBase64!=='string' ||
              signedChallenge.payloadBase64.length>16384 || signedChallenge.signatureBase64.length>256) throw fail('REGISTRATION_RECEIPT_INVALID');
          return json(200,{schemaVersion:'soulgolf.device-course-cache-binding-register.challenge-response.v1',signedChallenge,providerRequests:0});
        };
        const existing=await loadRegistrationChallengeByIdempotency?.({memberId,installationScope:body.installationScope,publicId:body.publicId,idempotencyKeySHA256});
        if (existing) return responseFor(existing);
        if (context.binding != null) return json(409, { error:'BINDING_ALREADY_EXISTS', providerRequests:0 });
        const timestamp=now(),nonce=random(32),challengeId=b64(random(24)).replace(/[+/=]/g,'_');
        const payload={schemaVersion:CACHE_BINDING_REPLACEMENT.registrationChallengeSchema,challengeId,nonceBase64:b64(nonce),
          memberScope:memberId,installationScope:body.installationScope,clientCertificateSHA256:context.enrollment.client_certificate_sha256,
          publicId:body.publicId,expectedBindingRevision:0,idempotencyKeySHA256,entitlementRevision:source.entitlementRevision,
          providerRevision:source.providerRevision,sourcePermissionSHA256:source.sourcePermissionSHA256,
          sourceAcquisitionSHA256:source.sourceAcquisitionSHA256,normalizedSHA256:source.normalizedSHA256,
          fetchedAt:source.fetchedAt,expiresAt:source.expiresAt,providerUpdateSequence:source.providerUpdateSequence,
          issuedAt:timestamp,challengeExpiresAt:timestamp+CACHE_BINDING_REPLACEMENT.challengeMaxMs,
          fullCandidateReadbackRequired:true,coursePayloadPersistence:false,providerRequests:0};
        const signedChallenge=await signChallenge(payload),payloadBytes=Buffer.from(signedChallenge.payloadBase64,'base64');
        if (signedChallenge.algorithm!=='ECDSA-SHA256' || payloadBytes.toString('base64')!==signedChallenge.payloadBase64 ||
            !payloadBytes.equals(Buffer.from(JSON.stringify(payload)))) throw fail('CHALLENGE_SIGNING_INVALID');
        try {
          await insertRegistrationChallenge({schema_version:CACHE_BINDING_REPLACEMENT.registrationChallengeSchema,
            challenge_id:challengeId,nonce_sha256:sha(nonce),payload_sha256:sha(payloadBytes),member_id:memberId,
            installation_scope:body.installationScope,public_id:body.publicId,client_certificate_sha256:context.enrollment.client_certificate_sha256,
            expected_binding_revision:0,idempotency_key_sha256:idempotencyKeySHA256,entitlement_revision:source.entitlementRevision,
            provider_revision:source.providerRevision,source_permission_sha256:source.sourcePermissionSHA256,
            source_acquisition_sha256:source.sourceAcquisitionSHA256,normalized_sha256:source.normalizedSHA256,
            course_fetched_at:new Date(source.fetchedAt).toISOString(),course_expires_at:new Date(source.expiresAt).toISOString(),
            provider_update_sequence:source.providerUpdateSequence,issued_at:new Date(timestamp).toISOString(),
            expires_at:new Date(payload.challengeExpiresAt).toISOString(),consumed_at:null,
            signed_challenge_payload_base64:signedChallenge.payloadBase64,signed_challenge_signature_base64:signedChallenge.signatureBase64});
        } catch(error) {
          if (error?.code!=='CACHE_BINDING_REGISTER_IDEMPOTENCY_EXISTS') throw error;
          const raced=await loadRegistrationChallengeByIdempotency?.({memberId,installationScope:body.installationScope,publicId:body.publicId,idempotencyKeySHA256});
          if (raced) return responseFor(raced);
          throw fail('REGISTRATION_CHALLENGE_RECEIPT_UNAVAILABLE');
        }
        return json(200,{schemaVersion:'soulgolf.device-course-cache-binding-register.challenge-response.v1',signedChallenge,providerRequests:0});
      }

      if (body.action === 'binding-register-commit') {
        if (!exact(body,['action','schemaVersion','installationScope','publicId','challengeId','signedPermission','signedAcquisition','deviceProof']) ||
            typeof body.challengeId!=='string' || !/^[A-Za-z0-9_-]{24,120}$/.test(body.challengeId)) return json(400,{error:'INVALID_REQUEST'});
        const challenge=await loadRegistrationChallenge?.({challengeId:body.challengeId,memberId,installationScope:body.installationScope,publicId:body.publicId});
        const verified=verifyDeviceCacheRegistrationEvidence({signedPermission:body.signedPermission,signedAcquisition:body.signedAcquisition,
          deviceProof:body.deviceProof,trustedEnrollment:context.enrollment,trustedSourcePin:context.sourcePin,
          trustedEntitlement:context.entitlement,trustedChallenge:challenge,authenticatedMemberId:memberId,
          installationScope:body.installationScope,publicId:body.publicId,now:now(),trustedSystemRoots});
        const result=await consumeRegistrationChallenge(verified);
        if (!result || typeof result!=='object' || Array.isArray(result)) throw fail('REGISTRATION_RESPONSE_INVALID');
        if (result.result==='conflict') return json(409,{error:'BINDING_ALREADY_EXISTS',providerRequests:0});
        if (result.result==='replay') return json(409,{error:'CHALLENGE_REPLAY',providerRequests:0});
        if (result.result==='challenge_expired') return json(410,{error:'CHALLENGE_EXPIRED',providerRequests:0});
        const keys=['result','bindingRevision','sourcePermissionSHA256','sourceAcquisitionSHA256','normalizedSHA256','fetchedAt','expiresAt','providerUpdateSequence'];
        if (!exact(result,keys) || result.result!=='registered' || result.bindingRevision!==1 ||
            !SHA.test(result.sourcePermissionSHA256??'') || !SHA.test(result.sourceAcquisitionSHA256??'') ||
            !SHA.test(result.normalizedSHA256??'') || !Number.isSafeInteger(result.fetchedAt) ||
            !Number.isSafeInteger(result.expiresAt) || !Number.isSafeInteger(result.providerUpdateSequence)) throw fail('REGISTRATION_RESPONSE_INVALID');
        return json(200,{schemaVersion:'soulgolf.device-course-cache-binding-register.commit-response.v1',...result,
          providerRequests:0,coursePayloadReturned:false});
      }

      if (body.action === 'binding-update-challenge') {
        if (!exact(body, ['action','schemaVersion','installationScope','publicId','expectedBindingRevision','idempotencyKey',
          'signedPermission','signedAcquisition','signedAccess','candidateReadback']) || !Number.isSafeInteger(body.expectedBindingRevision) ||
          typeof body.idempotencyKey !== 'string' ||
          !/^[A-Za-z0-9_-]{22,128}$/.test(body.idempotencyKey)) return json(400, { error:'INVALID_REQUEST' });
        // Verify all signatures and V1 cross-bindings against server-loaded
        // enrollment state; caller-supplied flags are never accepted.
        const source = verifyDeviceCacheReplacementSources({
          signedPermission:body.signedPermission, signedAcquisition:body.signedAcquisition,
          signedAccess:body.signedAccess, authenticatedMemberId:memberId,
          candidateReadback:body.candidateReadback,
          installationScope:body.installationScope, publicId:body.publicId,
          trustedEnrollment:context.enrollment, trustedSourcePin:context.sourcePin,
          trustedEntitlement:context.entitlement, currentBinding:context.binding, now:now(),trustedSystemRoots,
        });
        if (!source || source.providerRequests !== 0 || source.memberId !== memberId || source.publicId !== body.publicId ||
            source.installationScope !== body.installationScope || !SHA.test(source.sourcePermissionSHA256 ?? '') ||
            !SHA.test(source.sourceAcquisitionSHA256 ?? '') || !SHA.test(source.sourceAccessSHA256 ?? '') ||
            !SHA.test(source.normalizedSHA256 ?? '') || !Number.isSafeInteger(source.fetchedAt) ||
            !Number.isSafeInteger(source.expiresAt) || !Number.isSafeInteger(source.providerUpdateSequence)) throw fail('SOURCE_EVIDENCE_INVALID');
        if (!candidateReadbackMatches(body.candidateReadback, source)) {
          return json(422, { error:'CANDIDATE_READBACK_MISMATCH', providerRequests:0 });
        }
        const idempotencyKeySHA256 = sha(body.idempotencyKey);
        const findExisting = async () => {
          if (typeof loadChallengeByIdempotency !== 'function') return null;
          return await loadChallengeByIdempotency({ memberId, installationScope:body.installationScope,
            publicId:body.publicId, idempotencyKeySHA256 });
        };
        const existingMatches = row => !!row && row.member_id === memberId &&
          row.installation_scope === body.installationScope && row.public_id === body.publicId &&
          row.expected_binding_revision === body.expectedBindingRevision &&
          row.idempotency_key_sha256 === idempotencyKeySHA256 &&
          row.source_permission_sha256 === source.sourcePermissionSHA256 &&
          row.source_acquisition_sha256 === source.sourceAcquisitionSHA256 &&
          row.source_access_sha256 === source.sourceAccessSHA256 && row.normalized_sha256 === source.normalizedSHA256 &&
          Date.parse(row.course_fetched_at) === source.fetchedAt && Date.parse(row.course_expires_at) === source.expiresAt &&
          row.provider_update_sequence === source.providerUpdateSequence &&
          row.entitlement_revision === source.entitlementRevision && row.provider_revision === source.providerRevision;
        const existingResult = row => {
          if (!existingMatches(row)) return json(409, { error:'IDEMPOTENCY_CONFLICT', providerRequests:0 });
          if (row.consumed_at != null) {
            const current = context.binding;
            if (current.revoked_at != null || current.binding_revision !== row.committed_binding_revision ||
                current.source_permission_sha256 !== row.source_permission_sha256 ||
                current.source_acquisition_sha256 !== row.source_acquisition_sha256 ||
                current.normalized_sha256 !== row.normalized_sha256 ||
                current.provider_update_sequence !== row.provider_update_sequence ||
                Date.parse(current.course_fetched_at) !== Date.parse(row.course_fetched_at) ||
                Date.parse(current.course_expires_at) !== Date.parse(row.course_expires_at)) {
              return json(409, { error:'BINDING_STALE', providerRequests:0 });
            }
            return json(200, { schemaVersion:'soulgolf.device-course-cache-binding-update.commit-response.v1',
              result:'committed', bindingRevision:row.committed_binding_revision,
              sourcePermissionSHA256:row.source_permission_sha256, sourceAcquisitionSHA256:row.source_acquisition_sha256,
              normalizedSHA256:row.normalized_sha256, fetchedAt:Date.parse(row.course_fetched_at),
              expiresAt:Date.parse(row.course_expires_at), providerUpdateSequence:row.provider_update_sequence,
              providerRequests:0, coursePayloadReturned:false });
          }
          if (Date.parse(row.expires_at) <= now()) return json(410, { error:'CHALLENGE_EXPIRED', providerRequests:0 });
          if (body.expectedBindingRevision !== context.binding.binding_revision) return json(409, { error:'BINDING_STALE', providerRequests:0 });
          const signedChallenge = { algorithm:'ECDSA-SHA256', payloadBase64:row.signed_challenge_payload_base64,
            signatureBase64:row.signed_challenge_signature_base64 };
          if (typeof signedChallenge.payloadBase64 !== 'string' || typeof signedChallenge.signatureBase64 !== 'string' ||
              signedChallenge.payloadBase64.length > 16384 || signedChallenge.signatureBase64.length > 256) {
            throw fail('CHALLENGE_IDEMPOTENCY_RECEIPT_INVALID');
          }
          return json(200, { schemaVersion:'soulgolf.device-course-cache-binding-update.challenge-response.v1',
            signedChallenge, providerRequests:0 });
        };
        const existing = await findExisting();
        if (existing) return existingResult(existing);
        if (body.expectedBindingRevision !== context.binding.binding_revision ||
            source.providerUpdateSequence <= context.binding.provider_update_sequence) {
          return json(409, { error:'BINDING_STALE', providerRequests:0 });
        }
        const timestamp = now(), nonce = random(32), challengeId = b64(random(24)).replace(/[+/=]/g, '_');
        const payload = {
          schemaVersion:CACHE_BINDING_REPLACEMENT.challengeSchema, challengeId,
          nonceBase64:b64(nonce), memberScope:memberId, installationScope:body.installationScope,
          clientCertificateSHA256:context.enrollment.client_certificate_sha256, publicId:body.publicId,
          expectedBindingRevision:context.binding.binding_revision, idempotencyKeySHA256,
          entitlementRevision:context.entitlement.revision, providerRevision:context.entitlement.providerRevision,
          sourcePermissionSHA256:source.sourcePermissionSHA256, sourceAcquisitionSHA256:source.sourceAcquisitionSHA256,
          sourceAccessSHA256:source.sourceAccessSHA256, normalizedSHA256:source.normalizedSHA256,
          fetchedAt:source.fetchedAt, expiresAt:source.expiresAt, providerUpdateSequence:source.providerUpdateSequence,
          issuedAt:timestamp, challengeExpiresAt:timestamp+CACHE_BINDING_REPLACEMENT.challengeMaxMs,
          fullCandidateReadbackRequired:true, coursePayloadPersistence:false, providerRequests:0,
        };
        const signedChallenge = await signChallenge(payload);
        const challengePayload = Buffer.from(signedChallenge.payloadBase64, 'base64');
        if (signedChallenge.algorithm !== 'ECDSA-SHA256' || challengePayload.toString('base64') !== signedChallenge.payloadBase64 ||
            !challengePayload.equals(Buffer.from(JSON.stringify(payload)))) throw fail('CHALLENGE_SIGNING_INVALID');
        try {
          await insertChallenge({
            schema_version:CACHE_BINDING_REPLACEMENT.challengeSchema,
            challenge_id:challengeId, nonce_sha256:sha(nonce), payload_sha256:sha(challengePayload),
            member_id:memberId, installation_scope:body.installationScope, public_id:body.publicId,
            client_certificate_sha256:context.enrollment.client_certificate_sha256,
            expected_binding_revision:context.binding.binding_revision, idempotency_key_sha256:idempotencyKeySHA256,
            entitlement_revision:context.entitlement.revision, provider_revision:context.entitlement.providerRevision,
            source_permission_sha256:source.sourcePermissionSHA256, source_acquisition_sha256:source.sourceAcquisitionSHA256,
            source_access_sha256:source.sourceAccessSHA256, normalized_sha256:source.normalizedSHA256,
            course_fetched_at:new Date(source.fetchedAt).toISOString(), course_expires_at:new Date(source.expiresAt).toISOString(),
            provider_update_sequence:source.providerUpdateSequence, issued_at:new Date(timestamp).toISOString(),
            expires_at:new Date(payload.challengeExpiresAt).toISOString(), consumed_at:null,
            signed_challenge_payload_base64:signedChallenge.payloadBase64,
            signed_challenge_signature_base64:signedChallenge.signatureBase64,
          });
        } catch (error) {
          // Concurrent identical first requests may race after the lookup.
          // Recover only from the unique idempotency constraint and compare all
          // candidate metadata before returning the original signed challenge.
          if (error?.code !== 'CACHE_BINDING_UPDATE_IDEMPOTENCY_EXISTS') throw error;
          const raced = await findExisting();
          if (raced) return existingResult(raced);
          throw fail('CHALLENGE_IDEMPOTENCY_RECEIPT_UNAVAILABLE');
        }
        return json(200, { schemaVersion:'soulgolf.device-course-cache-binding-update.challenge-response.v1', signedChallenge, providerRequests:0 });
      }

      if (body.action === 'binding-update-commit') {
        if (!exact(body, ['action','schemaVersion','installationScope','publicId','challengeId','signedPermission','signedAcquisition','signedAccess','deviceProof']) ||
            typeof body.challengeId !== 'string' || !/^[A-Za-z0-9_-]{24,120}$/.test(body.challengeId)) return json(400, { error:'INVALID_REQUEST' });
        const challenge = await loadChallenge({ challengeId:body.challengeId, memberId, installationScope:body.installationScope, publicId:body.publicId });
        const verified = verifyDeviceCacheReplacementEvidence({
          signedPermission:body.signedPermission, signedAcquisition:body.signedAcquisition, signedAccess:body.signedAccess,
          deviceProof:body.deviceProof, trustedEnrollment:context.enrollment, trustedSourcePin:context.sourcePin,
          trustedEntitlement:context.entitlement, trustedChallenge:challenge, currentBinding:context.binding, authenticatedMemberId:memberId,
          installationScope:body.installationScope, publicId:body.publicId, now:now(),trustedSystemRoots,
        });
        const result = await consumeChallenge(verified);
        const responseKeys = ['result','bindingRevision','sourcePermissionSHA256','sourceAcquisitionSHA256',
          'normalizedSHA256','fetchedAt','expiresAt','providerUpdateSequence'];
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw fail('COMMIT_RESPONSE_INVALID');
        if (result.result === 'stale') return json(409, { error:'BINDING_STALE', providerRequests:0 });
        if (result.result === 'replay') return json(409, { error:'CHALLENGE_REPLAY', providerRequests:0 });
        if (result.result === 'challenge_expired') return json(410, { error:'CHALLENGE_EXPIRED', providerRequests:0 });
        if (result.result === 'denied' || result.result === 'invalid_candidate') return json(403, { error:'CACHE_BINDING_UPDATE_DENIED', providerRequests:0 });
        if (!exact(result, responseKeys) || result.result !== 'committed' || !Number.isSafeInteger(result.bindingRevision) ||
            !SHA.test(result.sourcePermissionSHA256 ?? '') || !SHA.test(result.sourceAcquisitionSHA256 ?? '') ||
            !SHA.test(result.normalizedSHA256 ?? '') || !Number.isSafeInteger(result.fetchedAt) ||
            !Number.isSafeInteger(result.expiresAt) || !Number.isSafeInteger(result.providerUpdateSequence)) throw fail('COMMIT_RESPONSE_INVALID');
        return json(200, { schemaVersion:'soulgolf.device-course-cache-binding-update.commit-response.v1', ...result,
          providerRequests:0, coursePayloadReturned:false });
      }
      return json(400, { error:'INVALID_ACTION' });
    } catch (error) {
      if (error?.code === 'CACHE_BINDING_UPDATE_IDEMPOTENCY_CONFLICT') return json(409, { error:'IDEMPOTENCY_CONFLICT', providerRequests:0 });
      if (error?.code === 'CACHE_BINDING_UPDATE_STALE') return json(409, { error:'BINDING_STALE', providerRequests:0 });
      if (error?.code === 'CACHE_REPLACEMENT_CURRENT_BINDING_STALE' || error?.code === 'CACHE_REPLACEMENT_CHALLENGE_BINDING_INVALID') return json(409, { error:'BINDING_STALE', providerRequests:0 });
      if (error?.code === 'CACHE_BINDING_UPDATE_REPLAY') return json(409, { error:'CHALLENGE_REPLAY', providerRequests:0 });
      if (error?.code === 'CACHE_BINDING_UPDATE_CHALLENGE_EXPIRED') return json(410, { error:'CHALLENGE_EXPIRED', providerRequests:0 });
      return json(403, { error:'CACHE_BINDING_UPDATE_DENIED', providerRequests:0, coursePayloadReturned:false });
    }
  };
}
