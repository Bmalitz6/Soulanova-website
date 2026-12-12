#!/usr/bin/env node
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { hashReviewArchiveTreeV1 } from '../../developer/session5/produce-detached-source-review-v1.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { canonicalReviewJSON, verifyDevelopmentReview, REVIEW_SIGNER_CERT_SHA256, REVIEW_SIGNER_KEY_ID } from './native-review/contract.mjs';

export const READINESS_SCHEMA = 'soulgolf.development.preinstall-readiness.v1';
export const V2_READINESS_SCHEMA = 'soulgolf.development.v2-candidate-readiness.v1';
export const V2_DISCOVERY_READINESS_SCHEMA = 'soulgolf.development.v2-signed-discovery-readiness.v1';
export const DISCOVERY_RUNTIME_FILES = Object.freeze([
  'developer/soulgolf-delivery/development-gateway.mjs',
  'developer/soulgolf-delivery/member-course-routes.mjs',
  'developer/soulgolf-delivery/fairwaymapper-course-geometry.mjs',
  'developer/session5/member-course-acquisition-v2-generic.mjs',
  'developer/session5/member-course-discovery-runtime.mjs',
  'developer/session5/member-course-discovery-v2.mjs',
  'developer/session5/member-course-stracka-search-adapter.mjs',
]);
export const DEVELOPMENT_PROJECT = 'rhkaerduobytsmezllpe';
export const DEVELOPMENT_ORIGIN = 'https://golf-dev.soulanova.com';
export const CACHE_ACCESS_FUNCTION = 'soulgolf-course-cache-access';
export const CACHE_REGISTRATION_SHA256 = 'ab6dbcaaf35ac63c62aa5c0ae2868e9fcf230bf68cbba130427bf572d6b86947';
export const CACHE_REPLACEMENT_SHA256 = '820cc1707200c91476e262bfd99f8beef307b88c99e96a50fce55ebc547282e7';
const HEX_40 = /^[a-f0-9]{40}$/;
const HEX_64 = /^[a-f0-9]{64}$/;
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());

/**
 * Installation readiness is candidate/service scoped. It deliberately does
 * not require a member enrollment or course grant that first-time enrollment
 * creates only after installation. Runtime authorization remains fail-closed.
 */
export function evaluateCandidateServiceReadiness({ candidate, readiness, now = Date.now(), maxAgeMs = 10 * 60_000 } = {}) {
  const blockers = [];
  const block = code => { if (!blockers.includes(code)) blockers.push(code); };
  const sr = readiness?.serviceReadiness;
  const topKeys = ['schemaVersion','environment','projectRef','observedAt','validUntil','candidate','descriptor','runtimeConfigSHA256',
    'activeService','routes','handlers','requestPolicy','memberEnrollmentReady','courseGrantReady','requestAuthorizationEvaluated','sideEffects','result'];
  if (!exactKeys(sr, topKeys) || sr.schemaVersion !== 'soulgolf.development.candidate-service-readiness.v1' ||
      sr.environment !== 'development' || sr.projectRef !== DEVELOPMENT_PROJECT) block('SERVICE_READINESS_SCHEMA_OR_ENVIRONMENT_INVALID');
  if (!Number.isSafeInteger(sr?.observedAt) || !Number.isSafeInteger(sr?.validUntil) || sr.observedAt > now ||
      now >= sr.validUntil || sr.validUntil <= sr.observedAt || sr.validUntil - sr.observedAt > maxAgeMs) block('SERVICE_READINESS_STALE_OR_INVALID');

  const candidateFields = ['buildNumber','sourceCommit','sourceTreeID','archiveSHA256','manifestSHA256','nativeIntegrationCommit',
    'associationSourceSHA256','membershipRule','nativeReviewSHA256'];
  const nestedCandidate = sr?.candidate;
  const nestedCandidateValid = exactKeys(nestedCandidate, candidateFields) && candidateFields.every(k => nestedCandidate[k] === candidate?.[k]);
  if (!nestedCandidateValid || candidate?.nativeIntegrationCommit !== candidate?.sourceCommit) block('SERVICE_CANDIDATE_MISMATCH');

  const descriptor = sr?.descriptor;
  const descriptorKeys = ['present','descriptorSHA256','sourcePins','sourcePinSetSHA256','review'];
  if (!exactKeys(descriptor, descriptorKeys) || descriptor.present !== true || !HEX_64.test(descriptor.descriptorSHA256 ?? '')) {
    block('SERVICE_DESCRIPTOR_MISSING_OR_INVALID');
  }
  try {
    const pinHash = canonicalSourcePinSetSHA256(descriptor?.sourcePins);
    if (pinHash !== descriptor.sourcePinSetSHA256 || Object.keys(descriptor.sourcePins).length === 0) block('SERVICE_SOURCE_PINS_INVALID');
  } catch { block('SERVICE_SOURCE_PINS_INVALID'); }
  const review = descriptor?.review;
  if (!exactKeys(review, ['signatureValid','signerKeyId','signerCertificateSHA256','payloadSHA256']) ||
      review.signatureValid !== true || review.signerKeyId !== REVIEW_SIGNER_KEY_ID ||
      review.signerCertificateSHA256 !== REVIEW_SIGNER_CERT_SHA256 || !HEX_64.test(review.payloadSHA256 ?? '') ||
      review.payloadSHA256 !== candidate?.nativeReviewEvidence?.payloadSHA256 ||
      candidate?.nativeReviewEvidence?.signerKeyId !== REVIEW_SIGNER_KEY_ID ||
      candidate?.nativeReviewEvidence?.signerCertificateSHA256 !== REVIEW_SIGNER_CERT_SHA256) {
    block('SERVICE_NATIVE_REVIEW_UNVERIFIED');
  }
  const runtimeHashes = sr?.runtimeConfigSHA256;
  if (!exactKeys(runtimeHashes, ['cacheAccess','watchDelivery']) ||
      ![runtimeHashes.cacheAccess,runtimeHashes.watchDelivery].every(x=>HEX_64.test(x ?? ''))) block('SERVICE_RUNTIME_CONFIG_HASH_INVALID');

  const active = sr?.activeService;
  if (!exactKeys(active, ['observed','activeState','configUnchangedSinceStart','startedAt','configSHA256','watchedConfigHashesMatch']) ||
      active.observed !== true || active.activeState !== 'active' || active.configUnchangedSinceStart !== true ||
      active.watchedConfigHashesMatch !== true || !Number.isSafeInteger(active.startedAt) ||
      !HEX_64.test(active.configSHA256 ?? '')) block('SERVICE_PROCESS_OR_CONFIG_NOT_VERIFIED');

  const routes = sr?.routes;
  if (!exactKeys(routes, ['courseAcquisition','cacheAccess','directWatchV3']) || Object.values(routes).some(x=>x!==true)) {
    block('SERVICE_ROUTES_NOT_CONFIGURED');
  }
  const handlers = sr?.handlers;
  if (!exactKeys(handlers, ['courseAcquisition','cacheAccess','watchDelivery']) ||
      !exactKeys(handlers.courseAcquisition, ['prepared','route']) || handlers.courseAcquisition.prepared !== true ||
      handlers.courseAcquisition.route !== '/course-once' ||
      !exactKeys(handlers.cacheAccess, ['prepared','function','projectRef','jwtVerified','registrationContractSHA256','replacementContractSHA256']) ||
      handlers.cacheAccess.prepared !== true || handlers.cacheAccess.function !== CACHE_ACCESS_FUNCTION ||
      handlers.cacheAccess.projectRef !== DEVELOPMENT_PROJECT || handlers.cacheAccess.jwtVerified !== true ||
      handlers.cacheAccess.registrationContractSHA256 !== CACHE_REGISTRATION_SHA256 ||
      handlers.cacheAccess.replacementContractSHA256 !== CACHE_REPLACEMENT_SHA256 ||
      !exactKeys(handlers.watchDelivery, ['prepared','developmentRouteConfigured','recipientBindingStatus']) ||
      handlers.watchDelivery.prepared !== true || handlers.watchDelivery.developmentRouteConfigured !== true ||
      !['enforced-per-request-by-verified-v3-handler','not-yet-round-bound'].includes(handlers.watchDelivery.recipientBindingStatus)) {
    block('SERVICE_HANDLERS_NOT_READY_OR_CONTRACT_MISMATCH');
  }
  const policy = sr?.requestPolicy;
  const policyKeys = ['memberAuthentication','activeEnrollment','entitlement','coursePermission','deviceBinding','watchRecipientBinding','expiry','replayProtection'];
  if (!exactKeys(policy, policyKeys) || policyKeys.some(k=>policy[k] !== 'enforced-per-request')) block('RUNTIME_AUTHORIZATION_POLICY_NOT_ENFORCED');

  if (sr?.memberEnrollmentReady !== false || sr?.courseGrantReady !== false || sr?.requestAuthorizationEvaluated !== false) {
    block('PREINSTALL_MUST_NOT_ASSERT_MEMBER_AUTHORIZATION');
  }
  const effects = sr?.sideEffects;
  if (!exactKeys(effects, ['providerRequests','creditsSpent','authorizationAttempts','permissionsIssued','configWrites']) ||
      Object.values(effects).some(x=>x!==0)) block('SERVICE_READINESS_HAD_SIDE_EFFECTS');
  const computedReady = blockers.length === 0;
  if (!exactKeys(sr?.result, ['go','blockers']) || sr.result.go !== computedReady || !Array.isArray(sr.result.blockers) ||
      (computedReady && sr.result.blockers.length !== 0) || (!computedReady && sr.result.blockers.length === 0)) block('SERVICE_ATTESTED_RESULT_MISMATCH');
  return Object.freeze({ go: blockers.length === 0, blockers: Object.freeze(blockers) });
}

export function canonicalSourcePinSetSHA256(pins) {
  if (!pins || typeof pins !== 'object' || Array.isArray(pins)) throw new Error('SOURCE_PIN_SET_INVALID');
  const keys = Object.keys(pins).sort();
  if (!keys.length || keys.some(key => typeof pins[key] !== 'string' || !HEX_64.test(pins[key]))) {
    throw new Error('SOURCE_PIN_SET_INVALID');
  }
  const bytes = Buffer.from(JSON.stringify(Object.fromEntries(keys.map(key => [key, pins[key]]))), 'utf8');
  return createHash('sha256').update(bytes).digest('hex');
}

export function verifiedCandidateManifest(candidate) {
  const manifest = {
    buildNumber:candidate.buildNumber,
    sourceCommit:candidate.sourceCommit,
    sourceTreeID:candidate.sourceTreeID,
    archiveSHA256:candidate.archiveSHA256,
    app:{ bundleId:candidate.iphoneBundleId, build:candidate.iphoneBuildNumber },
    watch:{ bundleId:candidate.watchBundleId, build:candidate.watchBuildNumber },
    nativeIntegrationCommit:candidate.nativeIntegrationCommit,
    associationSourceSHA256:candidate.associationSourceSHA256,
    membershipRule:candidate.membershipRule,
    nativeReviewSHA256:candidate.nativeReviewSHA256,
  };
  return Buffer.from(JSON.stringify(manifest), 'utf8');
}

/**
 * Pure, fail-closed policy evaluator. Candidate identity must come from the
 * already signature-verified archive/manifest/review pipeline. Backend
 * readiness must come from Session 5's live, read-only preinstall command.
 */
export function evaluatePreinstallIntegration({ candidate, readiness, now = Date.now(), maxAgeMs = 10 * 60_000,
  featureManifestSHA256, nativeReviewSignatureSHA256, discoveryRuntimePins } = {}) {
  const blockers = [];
  const block = code => { if (!blockers.includes(code)) blockers.push(code); };
  let candidateMatchesDescriptor = false;
  let cacheAccessReady = false;
  let watchServiceReady = false;
  const candidateKeys = ['buildNumber','sourceCommit','sourceTreeID','archiveSHA256','manifestSHA256',
    'iphoneBundleId','iphoneBuildNumber','watchBundleId','watchBuildNumber','nativeIntegrationCommit',
    'associationSourceSHA256','membershipRule','nativeReviewSHA256','nativeReviewEvidence'];
  if (!exactKeys(candidate, candidateKeys)) block('CANDIDATE_IDENTITY_SCHEMA_INVALID');
  else {
    if (!Number.isSafeInteger(candidate.buildNumber) || candidate.buildNumber < 1 ||
        ![candidate.sourceCommit, candidate.nativeIntegrationCommit].every(x => HEX_40.test(x ?? '')) ||
        !HEX_40.test(candidate.sourceTreeID ?? '') ||
        ![candidate.archiveSHA256,candidate.manifestSHA256,candidate.associationSourceSHA256,candidate.nativeReviewSHA256].every(x => HEX_64.test(x ?? '')) ||
        candidate.iphoneBundleId !== 'com.soulanova.wellness' || candidate.watchBundleId !== 'com.soulanova.wellness.watchkitapp' ||
        candidate.iphoneBuildNumber !== candidate.buildNumber || candidate.watchBuildNumber !== candidate.buildNumber ||
        typeof candidate.membershipRule !== 'string' || !candidate.membershipRule.trim() ||
        !exactKeys(candidate.nativeReviewEvidence, ['payloadSHA256','signerKeyId','signerCertificateSHA256']) ||
        !HEX_64.test(candidate.nativeReviewEvidence.payloadSHA256 ?? '') ||
        candidate.nativeReviewEvidence.signerKeyId !== REVIEW_SIGNER_KEY_ID ||
        candidate.nativeReviewEvidence.signerCertificateSHA256 !== REVIEW_SIGNER_CERT_SHA256) block('CANDIDATE_IDENTITY_INVALID');
    if (candidate.nativeIntegrationCommit !== candidate.sourceCommit) block('CANDIDATE_TARGET_COMMIT_MISMATCH');
  }

  // Build 107+ member acquisition is V2: authenticated request-time
  // authorization and the paired Watch transfer are enforced by the signed
  // source receipt and local WCSession path. Do not make this client depend on
  // the superseded V3 descriptor/cache-access/Watch issuer. This gate checks
  // that the V2 handler contract is available for the exact signed candidate;
  // it does not authorize a member request, provider spend, or Watch transfer.
  const signedDiscovery = readiness?.schemaVersion === V2_DISCOVERY_READINESS_SCHEMA;
  if (discoveryRuntimePins && !signedDiscovery) block('V2_SIGNED_DISCOVERY_EVIDENCE_REQUIRED');
  if (signedDiscovery || (readiness?.schemaVersion === V2_READINESS_SCHEMA && readiness?.installationReadiness !== undefined)) {
    if (signedDiscovery) {
      const observed = readiness.service?.deployedSourceSHA256;
      if (!exactKeys(observed, DISCOVERY_RUNTIME_FILES) || !exactKeys(discoveryRuntimePins, DISCOVERY_RUNTIME_FILES) ||
          DISCOVERY_RUNTIME_FILES.some(path => !HEX_64.test(observed[path] ?? '') || observed[path] !== discoveryRuntimePins[path])) {
        block('V2_DISCOVERY_RUNTIME_SOURCE_MISMATCH');
      }
      if (readiness.service?.handlers?.courseDiscoveryV2 !== true || readiness.service?.handlers?.fairwayMapperGeometry !== true ||
          readiness.service?.configUnchangedSinceStart !== true || !HEX_64.test(readiness.service?.gatewayConfigSHA256 ?? '') ||
          !['soulgolf-course-cache-access','soulgolf-round-sync'].every(slug => {
            const fn = readiness.service?.functions?.[slug];
            return fn?.status === 'ACTIVE' && fn?.verifyJWT === true && Number.isSafeInteger(fn.version) && fn.version > 0;
          })) block('V2_SIGNED_DISCOVERY_SERVICE_NOT_READY');
    }
    // Session 5's installation-only receipt is deliberately distinct from its
    // runtime/provider authorization evidence. Accept the explicit GO envelope
    // only after binding every signed artifact and retaining the V2 runtime
    // contract checks below. Provider dispatch, member authorization and Watch
    // acceptance are not installation prerequisites.
    const validUntil = readiness.validUntil;
    const observedAt = readiness.observedAt;
    if (readiness.service?.environment !== 'development' || readiness.service?.projectRef !== DEVELOPMENT_PROJECT ||
        readiness.service?.origin !== DEVELOPMENT_ORIGIN || !Number.isSafeInteger(observedAt) ||
        !Number.isSafeInteger(validUntil) || observedAt > now || now >= validUntil || validUntil <= observedAt ||
        validUntil - observedAt > maxAgeMs) block('V2_READINESS_ENVIRONMENT_OR_FRESHNESS_INVALID');

    const c = readiness.candidate;
    const candidateBindings = {
      appBuildNumber:candidate?.iphoneBuildNumber,
      appBundleId:candidate?.iphoneBundleId,
      archiveTreeSHA256:candidate?.archiveSHA256,
      associationSourceSHA256:candidate?.associationSourceSHA256,
      buildNumber:candidate?.buildNumber,
      candidatePackageSHA256:candidate?.manifestSHA256,
      featureManifestSHA256,
      membershipRule:candidate?.membershipRule,
      nativeIntegrationCommit:candidate?.nativeIntegrationCommit,
      nativeReviewPayloadSHA256:candidate?.nativeReviewEvidence?.payloadSHA256,
      nativeReviewSignatureSHA256,
      sourceCommit:candidate?.sourceCommit,
      sourceTreeID:candidate?.sourceTreeID,
      watchBuildNumber:candidate?.watchBuildNumber,
      watchBundleId:candidate?.watchBundleId,
    };
    if (!exactKeys(c, Object.keys(candidateBindings)) || Object.entries(candidateBindings).some(([key,value]) => c?.[key] !== value)) {
      block('V2_READINESS_CANDIDATE_MISMATCH');
    }

    const install = readiness.installationReadiness;
    if (!exactKeys(install, ['candidateBound','detachedReviewSignatureVerified','developmentV2ServiceContractReady',
        'physicalFeatureAcceptanceEstablished','providerCallsEnabled','routesChanged','runtimeAuthorizationEvaluated',
        'signedArchiveAndManifestVerified','status']) || install.status !== 'GO' || install.candidateBound !== true ||
        install.detachedReviewSignatureVerified !== true || install.developmentV2ServiceContractReady !== true ||
        install.physicalFeatureAcceptanceEstablished !== false || install.providerCallsEnabled !== false ||
        install.routesChanged !== false || install.runtimeAuthorizationEvaluated !== false ||
        install.signedArchiveAndManifestVerified !== true) block('V2_INSTALLATION_GO_INVALID_OR_OVERBROAD');

    const review = readiness.review;
    if (!review || review.valid !== true || review.reviewStatus !== 'PASS_STATIC_REVIEW_WITH_LIMITS' ||
        review.authorizesAcquisition !== false || review.authorizesProviderSpend !== false || review.authorizesWatchTransfer !== false ||
        review.signerKeyId !== candidate?.nativeReviewEvidence?.signerKeyId ||
        (review.payloadSHA256 !== undefined && review.payloadSHA256 !== candidate?.nativeReviewEvidence?.payloadSHA256)) {
      block('V2_STATIC_REVIEW_INVALID_OR_OVERBROAD');
    }

    const service = readiness.service;
    if (!service || service.status !== 'running' || service.serviceActive !== true || service.healthHTTP !== 200 ||
        (service.gatewayConfigSHA256 !== undefined && !HEX_64.test(service.gatewayConfigSHA256)) ||
        !Number.isFinite(Date.parse(service.serviceStartedAt ?? '')) ||
        service.handlers?.memberCourseAcquisitionV2 !== true || service.handlers?.requestTimeAcquisition !== true ||
        service.handlers?.courseStatus !== true || service.handlers?.cacheAccess !== true || service.handlers?.watchAuthorizationV3 !== false ||
        service.providerCallsEnabled !== false) block('V2_SERVICE_CONTRACT_NOT_READY');
    const contract = readiness.v2Contract;
    if (!contract || contract.method !== 'POST' || contract.path !== '/v2/course-once' ||
        contract.bearerSupabaseJWTRequired !== true || contract.memberUUIDDerivedFromJWT !== true ||
        contract.activeEntitlementCheckedPerRequest !== true || contract.oneUseRequestLedger !== true ||
        !Array.isArray(contract.bodyKeys) ||
        (signedDiscovery
          ? JSON.stringify([...contract.bodyKeys].sort()) !== JSON.stringify(['discoveryReceipt','publicId','requestId']) ||
            contract.discoveryReceiptRequired !== true || contract.discoverySignatureVerified !== true ||
            contract.discoveryBoundToMemberAndSelectedPublicId !== true || contract.discoveryExpiryEnforced !== true ||
            contract.entitlementRecheckedBeforeDispatch !== true || contract.maximumProviderDetailRequests !== 1 || contract.noAutomaticRetry !== true
          : contract.serverHeldSignedCoursePolicyRequired !== true || contract.signedSourcePermissionVerified !== true ||
            contract.bodyKeys.length !== 2 || contract.bodyKeys[0] !== 'publicId' || contract.bodyKeys[1] !== 'requestId') ||
        contract.serverCourseBodyPersistence !== false || contract.serverClientBuildCommitCheck !== false ||
        contract.buildCommitSentByClient !== false || contract.responseIncludesSignedSourceReceipt !== true) {
      block('V2_REQUEST_CONTRACT_MISMATCH');
    }
    const receipt = readiness.sourceReceipt;
    if (!receipt || receipt.schemaVersion !== 'soulgolf.course-source-receipt.v1' || receipt.signatureCheckedAgainstAuthenticatedTLSLeaf !== true ||
        receipt.expiryBound !== true || receipt.memberPublicIdRequestIdAndBodyHashBound !== true ||
        receipt.requiredDirectWatchMode !== 'paired-device-direct-volatile' || receipt.watchPersistenceFalse !== true ||
        receipt.serverPersistenceFalse !== true || receipt.noAITransferTrue !== true) block('V2_SOURCE_RECEIPT_POLICY_NOT_READY');
    const cache = readiness.cache;
    if (!cache || cache.storage !== 'encrypted iOS AES-GCM cache with device-only Keychain key' || cache.memberScoped !== true ||
        cache.courseScoped !== true || cache.completeFileProtection !== true || cache.excludedFromBackup !== true ||
        cache.sourceReceiptAndBodyHashReverifiedOnOpen !== true || cache.associatedData !== 'memberId + publicId' ||
        cache.serverStoresOnlyAcquisitionMetadataAndHashes !== true) block('V2_ENCRYPTED_CACHE_CONTRACT_NOT_READY');
    const watch = readiness.watch;
    if (!watch || watch.v2Path !== 'native direct paired WCSession' || watch.v3WatchRouteRequired !== false ||
        watch.receiptReopenedAndRevalidatedBeforeSend !== true || watch.pairedWatchChallengeRequired !== true ||
        watch.sendAckObserved !== false || watch.physicalAcceptanceObserved !== false ||
        typeof watch.pairedWatchReachabilityObserved !== 'boolean') block('V2_DIRECT_WATCH_CONTRACT_NOT_READY');
    const sync = readiness.roundSync;
    if (!sync || sync.authentication !== 'Bearer JWT' || sync.memberScoped !== true || sync.expectedRevisionCAS !== true ||
        sync.path !== 'soulgolf-round-sync' || !Array.isArray(sync.fields) ||
        !['strokes','putts','fairway','bunkerShots','penalties'].every(field => sync.fields.includes(field))) {
      block('V2_ROUND_SYNC_CONTRACT_NOT_READY');
    }
    const effects = readiness.actions;
    if (!effects || effects.courseRoutesActivated !== false || effects.watchRoutesActivated !== false || effects.creditsSpent !== 0 ||
        effects.providerRequestMade !== false || effects.memberAuthRequestMade !== false || effects.permissionsIssued !== 0 ||
        effects.productionChanged !== false || effects.serviceConfigChanged !== false || effects.secretValuesEmitted !== false) {
      block('V2_READINESS_SIDE_EFFECTS_DETECTED');
    }
    const result = readiness.result;
    if (!result || result.candidateStaticReviewValid !== true || result.v2ServiceContractAvailable !== true ||
        result.providerDispatchReady !== false || result.fullCustomerWorkflowReady !== false ||
        result.memberEntitlementVerified !== false || result.currentMemberCacheHitVerified !== false || result.directWatchPhysicalReady !== false ||
        !Array.isArray(result.blockers) || result.blockers.length === 0) block('V2_READINESS_RESULT_CONTRADICTS_SCOPE');
    const policy = readiness.requestTimePolicy;
    if (!policy || policy.providerCallsEnabled !== false || policy.runtimeAuthorizationEvaluated !== false) {
      block('V2_INSTALLATION_SCOPE_NOT_SEPARATED_FROM_RUNTIME');
    }
    return Object.freeze({ go: blockers.length === 0, blockers: Object.freeze(blockers) });
  }

  if (readiness?.schemaVersion === V2_READINESS_SCHEMA) {
    const validUntil = readiness.validUntil;
    const observedAt = readiness.observedAt;
    if (readiness.service?.environment !== 'development' || readiness.service?.projectRef !== DEVELOPMENT_PROJECT ||
        readiness.service?.origin !== DEVELOPMENT_ORIGIN || !Number.isSafeInteger(observedAt) ||
        !Number.isSafeInteger(validUntil) || observedAt > now || now >= validUntil || validUntil <= observedAt ||
        validUntil - observedAt > maxAgeMs) block('V2_READINESS_ENVIRONMENT_OR_FRESHNESS_INVALID');

    const c = readiness.candidate;
    const expected = {
      archiveTreeSHA256: candidate?.archiveSHA256,
      associationSourceSHA256: candidate?.associationSourceSHA256,
      buildNumber: candidate?.buildNumber,
      membershipRule: candidate?.membershipRule,
      nativeIntegrationCommit: candidate?.nativeIntegrationCommit,
      sourceCommit: candidate?.sourceCommit,
      sourceTreeID: candidate?.sourceTreeID,
    };
    const candidateFields = ['archiveTreeSHA256','associationSourceSHA256','buildNumber','candidatePackageSHA256',
      'featureManifestSHA256','membershipRule','nativeIntegrationCommit','nativeReviewPayloadSHA256',
      'nativeReviewSignatureSHA256','sourceCommit','sourceTreeID'];
    if (!exactKeys(c, candidateFields) || Object.entries(expected).some(([key,value]) => key !== 'candidatePackageSHA256' && c?.[key] !== value) ||
        c?.candidatePackageSHA256 !== candidate?.manifestSHA256 ||
        c?.featureManifestSHA256 !== featureManifestSHA256 || c?.nativeReviewSignatureSHA256 !== nativeReviewSignatureSHA256 ||
        !HEX_64.test(c?.candidatePackageSHA256 ?? '') || !HEX_64.test(c?.featureManifestSHA256 ?? '') ||
        !HEX_64.test(c?.nativeReviewPayloadSHA256 ?? '') || !HEX_64.test(c?.nativeReviewSignatureSHA256 ?? '')) {
      block('V2_READINESS_CANDIDATE_MISMATCH');
    }
    const review = readiness.review;
    if (!review || review.valid !== true || review.reviewStatus !== 'PASS_STATIC_REVIEW_WITH_LIMITS' ||
        review.authorizesAcquisition !== false || review.authorizesProviderSpend !== false || review.authorizesWatchTransfer !== false ||
        review.signerKeyId !== candidate?.nativeReviewEvidence?.signerKeyId ||
        c?.nativeReviewPayloadSHA256 !== candidate?.nativeReviewEvidence?.payloadSHA256) block('V2_STATIC_REVIEW_INVALID_OR_OVERBROAD');

    const service = readiness.service;
    if (!service || service.status !== 'running' || service.serviceActive !== true || service.healthHTTP !== 200 ||
        !HEX_64.test(service.gatewayConfigSHA256 ?? '') || !Number.isFinite(Date.parse(service.serviceStartedAt ?? '')) ||
        service.handlers?.memberCourseAcquisitionV2 !== true || service.handlers?.requestTimeAcquisition !== true ||
        service.handlers?.courseStatus !== true || service.handlers?.cacheAccess !== true || service.handlers?.watchAuthorizationV3 !== false) {
      block('V2_SERVICE_CONTRACT_NOT_READY');
    }
    const contract = readiness.v2Contract;
    if (!contract || contract.method !== 'POST' || contract.path !== '/v2/course-once' ||
        contract.bearerSupabaseJWTRequired !== true || contract.memberUUIDDerivedFromJWT !== true ||
        contract.activeEntitlementCheckedPerRequest !== true || contract.serverHeldSignedCoursePolicyRequired !== true ||
        contract.signedSourcePermissionVerified !== true || contract.oneUseRequestLedger !== true ||
        contract.bodyKeys?.length !== 2 || contract.bodyKeys[0] !== 'publicId' || contract.bodyKeys[1] !== 'requestId' ||
        contract.serverCourseBodyPersistence !== false || contract.serverClientBuildCommitCheck !== false ||
        contract.buildCommitSentByClient !== false || contract.responseIncludesSignedSourceReceipt !== true) {
      block('V2_REQUEST_CONTRACT_MISMATCH');
    }
    const receipt = readiness.sourceReceipt;
    if (!receipt || receipt.schemaVersion !== 'soulgolf.course-source-receipt.v1' || receipt.signatureCheckedAgainstAuthenticatedTLSLeaf !== true ||
        receipt.expiryBound !== true || receipt.memberPublicIdRequestIdAndBodyHashBound !== true ||
        receipt.requiredDirectWatchMode !== 'paired-device-direct-volatile' || receipt.watchPersistenceFalse !== true ||
        receipt.serverPersistenceFalse !== true || receipt.noAITransferTrue !== true) block('V2_SOURCE_RECEIPT_POLICY_NOT_READY');
    const cache = readiness.cache;
    if (!cache || cache.storage !== 'encrypted iOS AES-GCM cache with device-only Keychain key' ||
        cache.memberScoped !== true || cache.courseScoped !== true || cache.completeFileProtection !== true ||
        cache.excludedFromBackup !== true || cache.sourceReceiptAndBodyHashReverifiedOnOpen !== true ||
        cache.associatedData !== 'memberId + publicId' || cache.serverStoresOnlyAcquisitionMetadataAndHashes !== true) {
      block('V2_ENCRYPTED_CACHE_CONTRACT_NOT_READY');
    }
    const watch = readiness.watch;
    if (!watch || watch.v2Path !== 'native direct paired WCSession' || watch.v3WatchRouteRequired !== false ||
        watch.receiptReopenedAndRevalidatedBeforeSend !== true || watch.pairedWatchChallengeRequired !== true ||
        watch.sendAckObserved !== false || watch.physicalAcceptanceObserved !== false ||
        typeof watch.pairedWatchReachabilityObserved !== 'boolean') {
      block('V2_DIRECT_WATCH_CONTRACT_NOT_READY');
    }
    const sync = readiness.roundSync;
    if (!sync || sync.authentication !== 'Bearer JWT' || sync.memberScoped !== true || sync.expectedRevisionCAS !== true ||
        sync.path !== 'soulgolf-round-sync' || !Array.isArray(sync.fields) ||
        !['strokes','putts','fairway','bunkerShots','penalties'].every(field => sync.fields.includes(field))) {
      block('V2_ROUND_SYNC_CONTRACT_NOT_READY');
    }
    const policy = readiness.requestTimePolicy;
    if (!policy || policy.enabled !== true || policy.maximumRequests !== 1 || policy.maximumCredits !== 3 || policy.noRetry !== true ||
        policy.providerCallsEnabled !== false || policy.ownerApprovalActive !== true) block('V2_REQUEST_POLICY_UNSAFE_OR_UNAVAILABLE');
    const actions = readiness.actions;
    if (!actions || actions.courseRoutesActivated !== false || actions.watchRoutesActivated !== false || actions.creditsSpent !== 0 ||
        actions.providerRequestMade !== false || actions.memberAuthRequestMade !== false || actions.permissionsIssued !== 0 ||
        actions.productionChanged !== false || actions.serviceConfigChanged !== false || actions.secretValuesEmitted !== false) {
      block('V2_READINESS_SIDE_EFFECTS_DETECTED');
    }
    const result = readiness.result;
    if (!result || result.candidateStaticReviewValid !== true || result.v2ServiceContractAvailable !== true ||
        result.providerDispatchReady !== false || result.fullCustomerWorkflowReady !== false ||
        result.memberEntitlementVerified !== false || result.currentMemberCacheHitVerified !== false || result.directWatchPhysicalReady !== false ||
        !Array.isArray(result.blockers) || result.blockers.length === 0) block('V2_READINESS_RESULT_CONTRADICTS_SCOPE');
    return Object.freeze({ go: blockers.length === 0, blockers: Object.freeze(blockers) });
  }

  // New-customer installation is checked against candidate/service readiness,
  // not a profile or licensed course grant that is created after installation.
  // Those checks remain mandatory on every member-scoped runtime request.
  if (readiness?.serviceReadiness !== undefined) {
    const service = evaluateCandidateServiceReadiness({ candidate, readiness, now, maxAgeMs });
    const combined = [...blockers, ...service.blockers.filter(x => !blockers.includes(x))];
    return Object.freeze({ go: combined.length === 0, blockers: Object.freeze(combined) });
  }

  const topKeys = ['schemaVersion','environment','projectRef','observedAt','validUntil','candidate','backend','routeReadiness','routeFlags','checks','sideEffects','result'];
  if (!exactKeys(readiness, topKeys) || readiness.schemaVersion !== READINESS_SCHEMA || readiness.environment !== 'development' ||
      readiness.projectRef !== DEVELOPMENT_PROJECT) {
    block('BACKEND_READINESS_SCHEMA_OR_ENVIRONMENT_INVALID');
  } else {
    if (!Number.isSafeInteger(readiness.observedAt) || !Number.isSafeInteger(readiness.validUntil) ||
        readiness.observedAt > now || now >= readiness.validUntil || readiness.validUntil <= readiness.observedAt ||
        readiness.validUntil - readiness.observedAt > maxAgeMs) block('BACKEND_READINESS_STALE_OR_INVALID');

    const rc = readiness.candidate;
    const rcKeys = ['buildNumber','sourceCommit','sourceTreeID','archiveSHA256','manifestSHA256','iphoneBundleId','iphoneBuildNumber',
      'watchBundleId','watchBuildNumber','nativeIntegrationCommit','associationSourceSHA256','membershipRule','nativeReviewSHA256'];
    if (!exactKeys(rc, rcKeys) || !candidate || rc.buildNumber !== candidate.buildNumber || rc.sourceCommit !== candidate.sourceCommit ||
        rc.sourceTreeID !== candidate.sourceTreeID || rc.archiveSHA256 !== candidate.archiveSHA256 ||
        rc.manifestSHA256 !== candidate.manifestSHA256 || rc.iphoneBundleId !== candidate.iphoneBundleId || rc.iphoneBuildNumber !== candidate.iphoneBuildNumber ||
        rc.watchBundleId !== candidate.watchBundleId || rc.watchBuildNumber !== candidate.watchBuildNumber ||
        rc.nativeIntegrationCommit !== candidate.nativeIntegrationCommit ||
        rc.associationSourceSHA256 !== candidate.associationSourceSHA256 || rc.membershipRule !== candidate.membershipRule ||
        rc.nativeReviewSHA256 !== candidate.nativeReviewSHA256) block('BACKEND_DESCRIPTOR_CANDIDATE_MISMATCH');
    else candidateMatchesDescriptor = true;

    const backend = readiness.backend;
    if (!exactKeys(backend, ['origin','descriptor','cacheAccess','watchDelivery','activeService']) || backend.origin !== DEVELOPMENT_ORIGIN) {
      block('BACKEND_ORIGIN_OR_LAYOUT_INVALID');
    }
    if (!exactKeys(backend?.activeService, ['observed','configUnchangedSinceStart','startedAt','configSHA256']) ||
        backend.activeService.observed !== true || backend.activeService.configUnchangedSinceStart !== true ||
        !Number.isSafeInteger(backend.activeService.startedAt) || !HEX_64.test(backend.activeService.configSHA256 ?? '')) block('ACTIVE_RUNTIME_CONFIGURATION_NOT_VERIFIED');
    const descriptor = backend?.descriptor;
    const descriptorKeys = ['present','signatureValid','descriptorSHA256','schemaVersion','activationState','nativeIntegrationCommit',
      'nativeReviewSHA256','associationSourceSHA256','membershipRule','sourcePinSetSHA256','sourcePins','sourcePinsMatch','expiresAt'];
    if (!exactKeys(descriptor, descriptorKeys) || descriptor.present !== true || descriptor.signatureValid !== true ||
        descriptor.schemaVersion !== 'soulgolf.complete-course-server.v2' || descriptor.activationState !== 'development-enabled' ||
        !HEX_64.test(descriptor.descriptorSHA256 ?? '') || !Number.isSafeInteger(descriptor.expiresAt) || now >= descriptor.expiresAt) {
      block('BACKEND_DESCRIPTOR_MISSING_INVALID_OR_EXPIRED');
    } else {
      if (descriptor.nativeIntegrationCommit !== candidate?.nativeIntegrationCommit || descriptor.nativeReviewSHA256 !== candidate?.nativeReviewSHA256 ||
          descriptor.associationSourceSHA256 !== candidate?.associationSourceSHA256 || descriptor.membershipRule !== candidate?.membershipRule) {
        candidateMatchesDescriptor = false;
        block('BACKEND_DESCRIPTOR_CANDIDATE_MISMATCH');
      }
      try {
        const computedPinHash = canonicalSourcePinSetSHA256(descriptor.sourcePins);
        if (descriptor.sourcePinsMatch !== true || computedPinHash !== descriptor.sourcePinSetSHA256 ||
            Object.keys(descriptor.sourcePins).length === 0) block('BACKEND_SOURCE_PINS_MISMATCH');
      } catch { block('BACKEND_SOURCE_PINS_MISSING_OR_INVALID'); }
    }

    const cache = backend?.cacheAccess;
    cacheAccessReady = exactKeys(cache, ['present','configSignatureValid','handlerPrepared','function','projectRef','registrationContractSHA256','replacementContractSHA256','jwtVerified']) &&
        cache.present === true && cache.configSignatureValid === true && cache.handlerPrepared === true &&
        cache.function === CACHE_ACCESS_FUNCTION && cache.projectRef === DEVELOPMENT_PROJECT &&
        cache.registrationContractSHA256 === CACHE_REGISTRATION_SHA256 && cache.replacementContractSHA256 === CACHE_REPLACEMENT_SHA256 &&
        cache.jwtVerified === true;
    if (!cacheAccessReady ||
        cache.present !== true || cache.configSignatureValid !== true || cache.handlerPrepared !== true ||
        cache.function !== CACHE_ACCESS_FUNCTION || cache.projectRef !== DEVELOPMENT_PROJECT ||
        cache.registrationContractSHA256 !== CACHE_REGISTRATION_SHA256 || cache.replacementContractSHA256 !== CACHE_REPLACEMENT_SHA256 ||
        cache.jwtVerified !== true) block('CACHE_ACCESS_NOT_READY_OR_CONTRACT_MISMATCH');

    const watch = backend?.watchDelivery;
    watchServiceReady = exactKeys(watch, ['configPresent','handlerPrepared','developmentRouteConfigured','routeEnabled','ownerApproved','recipientBindingStatus']) &&
        watch.configPresent === true && watch.handlerPrepared === true && watch.developmentRouteConfigured === true &&
        typeof watch.routeEnabled === 'boolean' && typeof watch.ownerApproved === 'boolean' &&
        ['not-yet-round-bound','current','enforced-per-request-by-verified-v3-handler'].includes(watch.recipientBindingStatus);
    if (!watchServiceReady ||
        watch.configPresent !== true || watch.handlerPrepared !== true || watch.developmentRouteConfigured !== true ||
        !['not-yet-round-bound','current','enforced-per-request-by-verified-v3-handler'].includes(watch.recipientBindingStatus)) block('WATCH_DELIVERY_SERVICE_NOT_READY');

    if (!exactKeys(readiness.routeReadiness, ['courseAcquisition','cacheAccess','directWatchV3']) ||
        readiness.routeReadiness.courseAcquisition !== true || readiness.routeReadiness.cacheAccess !== true ||
        readiness.routeReadiness.directWatchV3 !== true) block('ROUTE_HANDLERS_NOT_READY');
    if (!exactKeys(readiness.routeFlags, ['courseAcquisition','cacheAccess','directWatchV3']) ||
        Object.values(readiness.routeFlags).some(value => typeof value !== 'boolean')) block('ROUTE_CONFIGURATION_STATE_INVALID');

    if (!exactKeys(readiness.sideEffects, ['networkRequests','credentialsRead','providerRequests','creditsSpent','authorizationAttempts','permissionsIssued',
      'descriptorMutated','routesActivated','listenerStarted','filesystemWrites','secretValuesEmitted']) ||
        readiness.sideEffects.networkRequests !== 0 || typeof readiness.sideEffects.credentialsRead !== 'boolean' ||
        readiness.sideEffects.providerRequests !== 0 || readiness.sideEffects.creditsSpent !== 0 ||
        readiness.sideEffects.authorizationAttempts !== 0 || readiness.sideEffects.permissionsIssued !== 0 ||
        readiness.sideEffects.descriptorMutated !== false || readiness.sideEffects.routesActivated !== false ||
        readiness.sideEffects.listenerStarted !== false || readiness.sideEffects.filesystemWrites !== 0 ||
        readiness.sideEffects.secretValuesEmitted !== false) block('READINESS_CHECK_HAD_SIDE_EFFECTS');

    if (!exactKeys(readiness.checks, ['candidateMatchesDescriptor','serviceConfigFresh','activeProcessObserved']) ||
        readiness.checks.candidateMatchesDescriptor !== candidateMatchesDescriptor ||
        readiness.checks.serviceConfigFresh !== (backend?.activeService?.observed === true && backend?.activeService?.configUnchangedSinceStart === true) ||
        readiness.checks.activeProcessObserved !== true) block('ACTIVE_RUNTIME_CONFIGURATION_NOT_VERIFIED');
    const computedReady = blockers.length === 0;
    if (!exactKeys(readiness.result, ['candidateMatchesDescriptor','cacheAccessReady','watchServiceReady','go','blockers']) ||
        readiness.result.candidateMatchesDescriptor !== candidateMatchesDescriptor ||
        readiness.result.cacheAccessReady !== cacheAccessReady || readiness.result.watchServiceReady !== watchServiceReady ||
        readiness.result.go !== computedReady || !Array.isArray(readiness.result.blockers) ||
        (computedReady && readiness.result.blockers.length !== 0) ||
        (!computedReady && readiness.result.blockers.length === 0)) block('BACKEND_ATTESTED_RESULT_MISMATCH');
  }
  return Object.freeze({ go: blockers.length === 0, blockers: Object.freeze(blockers) });
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
function plist(path) {
  return JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', path], { encoding: 'utf8' }));
}
function verifyCodeSignature(path, expectedTeam) {
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', path], { stdio: 'ignore' });
  const details = spawnSync('/usr/bin/codesign', ['-dv', '--verbose=2', path], { encoding: 'utf8' });
  const output = `${details.stdout ?? ''}${details.stderr ?? ''}`;
  if (details.status !== 0 || !output.includes(`TeamIdentifier=${expectedTeam}`)) throw new Error('CANDIDATE_SIGNATURE_OR_TEAM_INVALID');
}

/** Verify the signed review, manifest binding, archived app identities and both code signatures. */
export async function verifySignedCandidateArtifacts({ archivePath, featureManifestPath, reviewPayloadPath, reviewSignaturePath } = {}) {
  if (![archivePath,featureManifestPath,reviewPayloadPath,reviewSignaturePath].every(x => typeof x === 'string' && x.length)) {
    throw new Error('SIGNED_CANDIDATE_INPUTS_REQUIRED');
  }
  const manifestBytes = await readFile(featureManifestPath);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const payloadBytes = await readFile(reviewPayloadPath);
  const payload = JSON.parse(payloadBytes.toString('utf8'));
  const signature = JSON.parse((await readFile(reviewSignaturePath)).toString('utf8'));
  if (!canonicalReviewJSON(payload).equals(payloadBytes)) throw new Error('CANDIDATE_REVIEW_NOT_CANONICAL');
  const verified = verifyDevelopmentReview(payloadBytes, signature);
  const archive = verified.archive;
  if (hashReviewArchiveTreeV1(archivePath).archiveTreeSHA256 !== archive.archiveTreeSHA256) throw new Error('CANDIDATE_ARCHIVE_TREE_MISMATCH');
  if (sha256(manifestBytes) !== archive.featureManifestSHA256 || manifest.sourceCommit !== verified.sourceTree.sourceCommit ||
      manifest.buildNumber !== archive.appBuild || manifest.javascriptBundle?.sha256 !== archive.hermesSHA256 ||
      manifest.nativeIntegrationCommit !== verified.sourceTree.sourceCommit ||
      manifest.app?.bundleId !== archive.appBundleId || Number(manifest.app?.build) !== archive.appBuild ||
      manifest.watch?.bundleId !== archive.watchBundleId || Number(manifest.watch?.build) !== archive.watchBuild ||
      manifest.reviewedNativeMetadata?.nativeIntegrationCommit !== manifest.nativeIntegrationCommit) throw new Error('CANDIDATE_MANIFEST_REVIEW_BINDING_MISMATCH');
  const appPath = join(archivePath, 'Products/Applications/mobileapp.app');
  const watchPath = join(appPath, 'Watch/SoulwalkWatch Watch App.app');
  if (sha256(await readFile(join(appPath, 'main.jsbundle'))) !== archive.hermesSHA256) throw new Error('CANDIDATE_HERMES_HASH_MISMATCH');
  verifyCodeSignature(appPath, archive.teamIdentifier);
  verifyCodeSignature(watchPath, archive.teamIdentifier);
  const app = plist(join(appPath, 'Info.plist'));
  const watch = plist(join(watchPath, 'Info.plist'));
  if (app.CFBundleIdentifier !== archive.appBundleId || Number(app.CFBundleVersion) !== archive.appBuild ||
      watch.CFBundleIdentifier !== archive.watchBundleId || Number(watch.CFBundleVersion) !== archive.watchBuild ||
      app.CFBundleIdentifier !== 'com.soulanova.wellness' || watch.CFBundleIdentifier !== 'com.soulanova.wellness.watchkitapp') {
    throw new Error('CANDIDATE_ARCHIVE_TARGET_IDENTITY_MISMATCH');
  }
  const associationSourceSHA256 = manifest.reviewedNativeMetadata?.associationSourceSHA256;
  const membershipRule = manifest.reviewedNativeMetadata?.membershipRule;
  const watchReceiverIntegrationCommit = watch.SoulGolfNativeReceiverIntegrationCommit;
  if (!HEX_64.test(associationSourceSHA256 ?? '') || typeof membershipRule !== 'string' ||
      manifest.nativeIntegrationCommit !== watchReceiverIntegrationCommit) throw new Error('CANDIDATE_NATIVE_METADATA_MISMATCH');
  const candidate = {
    buildNumber: archive.appBuild,
    sourceCommit: verified.sourceTree.sourceCommit,
    sourceTreeID: verified.sourceTree.gitTree,
    archiveSHA256: archive.archiveTreeSHA256,
    iphoneBundleId: archive.appBundleId,
    iphoneBuildNumber: archive.appBuild,
    watchBundleId: archive.watchBundleId,
    watchBuildNumber: archive.watchBuild,
    nativeIntegrationCommit: manifest.nativeIntegrationCommit,
    associationSourceSHA256,
    membershipRule,
    nativeReviewSHA256: sha256(Buffer.from(JSON.stringify(manifest.reviewedNativeMetadata))),
    nativeReviewEvidence: { payloadSHA256:signature.payloadSHA256, signerKeyId:signature.signerKeyId,
      signerCertificateSHA256:signature.signerCertificateSHA256 },
  };
  candidate.manifestSHA256 = sha256(verifiedCandidateManifest(candidate));
  return Object.freeze(candidate);
}

export async function writeVerifiedCandidateManifest({ archivePath, featureManifestPath, reviewPayloadPath, reviewSignaturePath, outputPath } = {}) {
  const candidate = await verifySignedCandidateArtifacts({ archivePath, featureManifestPath, reviewPayloadPath, reviewSignaturePath });
  const bytes = verifiedCandidateManifest(candidate);
  await writeFile(outputPath, bytes, { flag:'wx', mode:0o600 });
  return Object.freeze({ path:outputPath, manifestSHA256:candidate.manifestSHA256,
    buildNumber:candidate.buildNumber, sourceCommit:candidate.sourceCommit });
}

export function reviewedDiscoveryRuntimePins(review) {
  const files = new Map(review.reviewedFiles.map(file => [file.path, file.sha256]));
  if (!files.has('developer/session5/member-course-acquisition-v2-generic.mjs')) return undefined;
  return Object.fromEntries(DISCOVERY_RUNTIME_FILES.map(path => [path, files.get(path)]));
}

async function main(argv) {
  const args = argv.slice(2);
  if (args.length === 11 && args[0] === '--export-candidate' && args[1] === '--archive' && args[3] === '--feature-manifest' &&
      args[5] === '--review-payload' && args[7] === '--review-signature' && args[9] === '--out') {
    const result = await writeVerifiedCandidateManifest({ archivePath:args[2], featureManifestPath:args[4], reviewPayloadPath:args[6], reviewSignaturePath:args[8], outputPath:args[10] });
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  if (args.length !== 12 || args[0] !== '--archive' || args[2] !== '--feature-manifest' || args[4] !== '--review-payload' ||
      args[6] !== '--review-signature' || args[8] !== '--candidate-manifest' || args[10] !== '--readiness') {
    throw new Error('Usage: node tools/preinstall-integration-gate.mjs --archive <candidate.xcarchive> --feature-manifest <manifest.json> --review-payload <payload.json> --review-signature <signature.json> --candidate-manifest <verified-candidate.json> --readiness <session5-readiness.json>');
  }
  const candidate = await verifySignedCandidateArtifacts({ archivePath:args[1], featureManifestPath:args[3], reviewPayloadPath:args[5], reviewSignaturePath:args[7] });
  if (spawnSync('git', ['merge-base', '--is-ancestor', candidate.sourceCommit,
    'refs/remotes/origin/codex/build96-consolidated-2026-12-03']).status !== 0) {
    throw new Error('CANDIDATE_SOURCE_NOT_REACHABLE_FROM_DEVELOPMENT');
  }
  const candidatePackage = await readFile(args[9]);
  if (!candidatePackage.equals(verifiedCandidateManifest(candidate))) throw new Error('VERIFIED_CANDIDATE_PACKAGE_MISMATCH');
  const readiness = JSON.parse(await readFile(args[11], 'utf8'));
  const featureManifestSHA256 = sha256(await readFile(args[3]));
  const nativeReviewSignatureSHA256 = sha256(await readFile(args[7]));
  const review = JSON.parse(await readFile(args[5], 'utf8'));
  const result = evaluatePreinstallIntegration({ candidate, readiness, featureManifestSHA256, nativeReviewSignatureSHA256,
    discoveryRuntimePins:reviewedDiscoveryRuntimePins(review) });
  process.stdout.write(`${JSON.stringify({ status: result.go ? 'GO' : 'NO-GO', candidate: { buildNumber:candidate.buildNumber, sourceCommit:candidate.sourceCommit }, blockers: result.blockers }, null, 2)}\n`);
  if (!result.go) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 2; });
}
