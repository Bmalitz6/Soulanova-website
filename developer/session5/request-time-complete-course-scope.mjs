// Build a course authorization from the verified profile returned by the
// request-scoped enrollment resolver. No enrollment, member, or course facts
// are taken from the HTTP body. This is intentionally phone-only:
// watchTransfer remains false in both the reviewed source policy and the
// separately signed request permission.
import { prepareCompleteCourseReview, verifyCompleteCourseReview, COMPLETE_PUBLIC_ID, COMPLETE_PROVIDER_PRICE } from './complete-course-policy.mjs';
import { verifySignedMetadata } from './development-enrollment-v2.mjs';
import { createHash } from 'node:crypto';
import { deriveReviewedCandidateMetadata } from './candidate-service-readiness.mjs';
import { verifyDevelopmentNativeReview } from './detached-source-review-v1.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');

/** Convert a pinned, signed Build review plus its exact feature-manifest bytes
 * into the small native-review object consumed by course policy. Detached
 * review nonAuthorizations are preserved: this proves candidate/source facts,
 * never spend or transfer authority. */
export function deriveRequestTimeNativeReview({reviewPayloadBytes, reviewSignature, featureManifestBytes,
  expectedCandidate, verifyReview = verifyDevelopmentNativeReview} = {}) {
  if (!Buffer.isBuffer(reviewPayloadBytes) || !Buffer.isBuffer(featureManifestBytes))
    throw Error('REQUEST_TIME_SIGNED_CANDIDATE_INPUTS_REQUIRED');
  const {candidate, review} = deriveReviewedCandidateMetadata({reviewPayload:reviewPayloadBytes,
    reviewSignature,featureManifestBytes,verifyReview});
  if (review.reviewStatus !== 'PASS_STATIC_REVIEW' && review.reviewStatus !== 'PASS_STATIC_REVIEW_WITH_LIMITS')
    throw Error('REQUEST_TIME_CANDIDATE_REVIEW_NOT_PASSED');
  let manifest;
  try { manifest = JSON.parse(featureManifestBytes.toString('utf8')); }
  catch { throw Error('REQUEST_TIME_FEATURE_MANIFEST_INVALID'); }
  const cameraEvidenceRef = manifest?.reviewedNativeMetadata?.cameraEvidenceRef;
  if (typeof cameraEvidenceRef !== 'string' || !/^[A-Za-z0-9_-]{8,150}$/.test(cameraEvidenceRef))
    throw Error('REQUEST_TIME_SIGNED_CAMERA_EVIDENCE_MISSING');
  if (expectedCandidate && ['buildNumber','sourceCommit','sourceTreeID','archiveSHA256','manifestSHA256',
      'nativeIntegrationCommit','associationSourceSHA256','membershipRule','nativeReviewSHA256']
      .some(key => expectedCandidate[key] !== candidate[key]))
    throw Error('REQUEST_TIME_CANDIDATE_MISMATCH');
  return Object.freeze({candidate,review,nativeReview:Object.freeze({
    nativeIntegrationCommit:candidate.nativeIntegrationCommit,
    associationSourceSHA256:candidate.associationSourceSHA256,
    cameraEvidenceRef,
    membershipRule:candidate.membershipRule,
    referenceCoordinatesAreNotTargets:true,
    holeImagesRequireExplicitAssociation:true,
    yardageUnit:'provider-unconfirmed',
  })});
}

export function prepareRequestTimeCompleteCourseScope({
  activeEnrollment, approval, nativeReview, signingKey, caDER, now = Date.now(),
} = {}) {
  if (!activeEnrollment || !Buffer.isBuffer(caDER) || !Buffer.isBuffer(signingKey) ||
      !activeEnrollment.verifiedProfile || !Buffer.isBuffer(activeEnrollment.stableProfilePayload)) {
    throw Error('REQUEST_TIME_ENROLLMENT_PROFILE_UNAVAILABLE');
  }
  const profile = activeEnrollment.verifiedProfile;
  const payload = activeEnrollment.stableProfilePayload;
  const verified = verifySignedMetadata(activeEnrollment.signedProfile, caDER, 16_384);
  if (sha(payload) !== sha(Buffer.from(JSON.stringify(profile))) ||
      JSON.stringify(verified) !== JSON.stringify(profile) ||
      profile.memberScope !== activeEnrollment.memberScope ||
      profile.installationScope !== activeEnrollment.installationScope ||
      profile.enrollmentId !== activeEnrollment.enrollmentId ||
      profile.clientCertificateSHA256 !== activeEnrollment.clientCertificateSHA256 ||
      profile.publicKeyX963SHA256 !== activeEnrollment.publicKeyX963SHA256 ||
      profile.enrollmentExpiresAt !== activeEnrollment.enrollmentExpiresAt ||
      profile.enrollmentExpiresAt <= now || activeEnrollment.validUntil <= now ||
      activeEnrollment.entitlementUntil <= now || !Number.isSafeInteger(activeEnrollment.entitlementRevision) ||
      !Number.isSafeInteger(activeEnrollment.providerUpdateRevision)) {
    throw Error('REQUEST_TIME_ENROLLMENT_BINDING_INVALID');
  }
  if (approval?.publicId !== COMPLETE_PUBLIC_ID || approval?.maximumRequests !== 1 ||
      approval?.maximumCredits !== 3 || approval?.ownerApproved !== true ||
      approval?.watchTransfer !== false || approval?.serverPersistence !== false ||
      approval?.devicePersistence !== false || approval?.pricing?.accountPriceCredits !== COMPLETE_PROVIDER_PRICE.accountPriceCredits) {
    throw Error('REQUEST_TIME_ACQUISITION_SCOPE_INVALID');
  }
  // The protected Development authorization is standing owner authority for
  // normal cache-miss acquisitions. Derive a fresh, bounded, member-bound
  // course scope for this request; do not require an owner approval file to be
  // replaced for every member or acquisition. The signed request permission
  // remains single-use and the delivery ledger enforces deduplication/rate
  // limits independently.
  const expiresAt = Math.min(now + 30 * 24 * 60 * 60_000,
    profile.enrollmentExpiresAt, activeEnrollment.validUntil, activeEnrollment.entitlementUntil,
    approval.expiresAt);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now)
    throw Error('REQUEST_TIME_STANDING_AUTHORIZATION_EXPIRED');
  const requestApproval = Object.freeze({ ...approval, approvedAt: now, expiresAt,
    displayUntil: expiresAt, licenseUntil: expiresAt, hostUntil: expiresAt });
  const packet = prepareCompleteCourseReview({ profile, stableProfilePayload: payload,
    caPrivateKey: signingKey, approval: requestApproval, nativeReview, now });
  const review = verifyCompleteCourseReview(packet, { profile, stableProfilePayload: payload, caDER, now });
  if (review.policy.publicId !== COMPLETE_PUBLIC_ID || review.policy.maximumRequests !== 1 ||
      review.policy.maximumCredits !== 3 || review.policy.capabilities.watchTransfer !== false ||
      review.policy.devicePersistence !== false || review.policy.serverPersistence !== false) {
    throw Error('REQUEST_TIME_ACQUISITION_SCOPE_INVALID');
  }
  return Object.freeze({ review, packet, coursePolicySHA256:review.coursePolicySHA256, profile, stableProfilePayload: Buffer.from(payload),
    activeEnrollment, permissionCA: Buffer.from(caDER) });
}

/** Create the issuer-side resolver consumed by the acquisition route. */
export function createRequestTimeCompleteCourseReviewResolver({
  resolveActiveEnrollment, approval, nativeReview, signingKey, caDER, ledgerDir, now = Date.now,
} = {}) {
  if (typeof resolveActiveEnrollment !== 'function' || !Buffer.isBuffer(signingKey) ||
      !Buffer.isBuffer(caDER) || typeof ledgerDir !== 'string' || !ledgerDir.startsWith('/')) {
    throw Error('REQUEST_TIME_COURSE_SCOPE_DEPENDENCIES_REQUIRED');
  }
  return async (req, publicId, requestNow = now()) => {
    if (publicId !== COMPLETE_PUBLIC_ID) return null;
    const activeEnrollment = await resolveActiveEnrollment(req);
    if (!activeEnrollment) return null;
    const scoped = prepareRequestTimeCompleteCourseScope({ activeEnrollment, approval, nativeReview,
      signingKey, caDER, now: requestNow });
    return Object.freeze({ review: scoped.review, packet:scoped.packet, coursePolicySHA256:scoped.coursePolicySHA256, ledgerDir });
  };
}

/** Metadata-only policy bootstrap for a fresh install. It shares the exact
 * active-enrollment and candidate-bound resolver used by /course-once; it
 * signs no provider response and cannot reserve or dispatch a provider call. */
export function createRequestTimeCompleteCoursePolicyHandler({resolveScope,now=Date.now}={}){
  if(typeof resolveScope!=='function')throw Error('REQUEST_TIME_COURSE_SCOPE_DEPENDENCIES_REQUIRED');
  const send=(res,status,body)=>{if(res.destroyed||res.writableEnded||res.headersSent)return;
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
  return async(req,res)=>{
    try{
      if(req.method!=='POST'||req.url!=='/session5/course-detail-policy'||req.socket?.encrypted!==true||
        req.socket.authorized!==true||!Buffer.isBuffer(req.socket.getPeerCertificate?.()?.raw)||
        req.headers?.origin||req.headers?.['sec-fetch-mode']){send(res,403,{available:false,code:'COURSE_POLICY_TRUSTED_TRANSPORT_REQUIRED',providerRequests:0});return;}
      if(typeof req.headers?.authorization!=='string'||req.headers.authorization.length>16_400||!/^Bearer [^\s]+$/.test(req.headers.authorization)){
        send(res,401,{available:false,code:'AUTH_REQUIRED',providerRequests:0});return;}
      let body=Buffer.alloc(0);for await(const chunk of req){body=Buffer.concat([body,Buffer.from(chunk)]);if(body.length>2048){body.fill(0);send(res,413,{available:false,code:'REQUEST_TOO_LARGE',providerRequests:0});return;}}
      let input;try{input=JSON.parse(body.toString('utf8'));}catch{body.fill(0);send(res,400,{available:false,code:'REQUEST_JSON_INVALID',providerRequests:0});return;}
      if(!input||Array.isArray(input)||typeof input!=='object'||JSON.stringify(Object.keys(input).sort())!==JSON.stringify(['publicId','requestId'])||
        input.publicId!==COMPLETE_PUBLIC_ID||typeof input.requestId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(input.requestId)){
        body.fill(0);send(res,400,{available:false,code:'REQUEST_INVALID',providerRequests:0});return;}
      body.fill(0);
      const scope=await resolveScope(req,input.publicId,now());
      if(!scope?.packet||!scope?.review||scope.review.policy.publicId!==input.publicId||
        scope.review.coursePolicySHA256!==scope.coursePolicySHA256){send(res,423,{available:false,code:'COURSE_POLICY_UNAVAILABLE',providerRequests:0});return;}
      send(res,200,{schemaVersion:'soulgolf.complete-course-review.v1',requestId:input.requestId,
        reviewPacket:scope.packet,coursePolicySHA256:scope.coursePolicySHA256,providerRequests:0,
        paidRequestsAuthorized:0,watchTransfer:false,serverPersistence:false,devicePersistence:false});
    }catch{send(res,503,{available:false,code:'COURSE_POLICY_BOOTSTRAP_UNAVAILABLE',providerRequests:0});}
  };
}

/**
 * A first-time member has no startup profile/cache. Resolve the authenticated
 * member + verified mTLS certificate for each request, build its signed
 * course scope from protected server-side inputs, and delegate the request to
 * the existing one-shot streaming handler. It reconstructs only the two
 * allowed mobile fields; the remaining security checks stay in that handler.
 */
export function createRequestTimeCompleteCourseHandler({ resolveScope, createScopedHandler,
  now = Date.now } = {}) {
  if (typeof resolveScope !== 'function' || typeof createScopedHandler !== 'function')
    throw Error('REQUEST_TIME_COURSE_SCOPE_DEPENDENCIES_REQUIRED');
  return async (req, res) => {
    const send = code => { if (!res.destroyed && !res.writableEnded && !res.headersSent) {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store, max-age=0' });
      res.end(JSON.stringify({ status: 'unavailable', retry: false }));
    }};
    try {
      if (req.method !== 'POST' || req.url !== '/course-once' || req.socket?.encrypted !== true ||
          req.socket.authorized !== true || !Buffer.isBuffer(req.socket.getPeerCertificate?.()?.raw) ||
          req.headers?.origin || req.headers?.['sec-fetch-mode']) { send(403); return; }
      let body = Buffer.alloc(0);
      for await (const chunk of req) {
        body = Buffer.concat([body, Buffer.from(chunk)]);
        if (body.length > 2048) { body.fill(0); send(413); return; }
      }
      let input;
      try { input = JSON.parse(body.toString('utf8')); } catch { body.fill(0); send(400); return; }
      if (!input || Array.isArray(input) || typeof input !== 'object' ||
          JSON.stringify(Object.keys(input).sort()) !== JSON.stringify(['publicId', 'requestId']) ||
          input.publicId !== COMPLETE_PUBLIC_ID || typeof input.requestId !== 'string' ||
          !/^[A-Za-z0-9_-]{1,150}$/.test(input.requestId)) { body.fill(0); send(400); return; }
      const scope = await resolveScope(req, input.publicId, now());
      if (!scope?.review || !scope?.ledgerDir) {
        body.fill(0); send(423); return;
      }
      const handler = await createScopedHandler(scope);
      if (typeof handler !== 'function') { body.fill(0); send(423); return; }
      const { Readable } = await import('node:stream');
      const replay = Readable.from([body]);
      replay.method = req.method; replay.url = req.url; replay.headers = req.headers; replay.socket = req.socket;
      replay.aborted = req.aborted;
      await handler(replay, res);
    } catch {
      send(503);
    }
  };
}
