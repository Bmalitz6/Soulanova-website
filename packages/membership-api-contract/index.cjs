'use strict';

const API_VERSION = 1;
const ENTITLEMENT_KEY = 'soulanova_all_access';
const ENTITLEMENT_PATH = '/api/membership/entitlement';
const MEDIA_URL_PATH = '/api/membership/media-url';
const MAX_PROVIDER_GRACE_MS = 72 * 60 * 60 * 1000;
const MEDIA_URL_TTL_SECONDS = 120;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAN_KEYS = Object.freeze(['soulanova_monthly', 'soulanova_annual']);
const ACCESS_PLAN_KEYS = Object.freeze([...PLAN_KEYS, 'soulanova_vip']);
const PROVIDERS = Object.freeze(['stripe', 'revenuecat', 'app_store', 'play_store']);
const PAID_PROGRAMS = Object.freeze({
  walking: ENTITLEMENT_KEY,
  strength: ENTITLEMENT_KEY,
  stretching: ENTITLEMENT_KEY,
  yoga: ENTITLEMENT_KEY,
  chair_yoga: ENTITLEMENT_KEY,
  tai_chi: ENTITLEMENT_KEY,
  meditation: ENTITLEMENT_KEY,
  soulfuel: ENTITLEMENT_KEY
});
const STATES = Object.freeze(['active', 'billing_issue', 'grace', 'canceled', 'expired', 'revoked', 'none']);

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

function isoTime(value) {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function jsonResponse(status, body, additionalHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      ...additionalHeaders
    }
  });
}

function errorResponse(status, code, message) {
  return jsonResponse(status, { version: API_VERSION, error: { code, message } });
}

function readBearerToken(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const match = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(headerValue.trim());
  return match?.[1] || null;
}

async function verifyRequestIdentity(request, verifyBearerToken) {
  if (typeof verifyBearerToken !== 'function') {
    return { ok: false, response: errorResponse(503, 'AUTH_UNAVAILABLE', 'Authentication verification is temporarily unavailable.') };
  }
  const token = readBearerToken(request.headers.get('authorization'));
  if (!token) return { ok: false, response: errorResponse(401, 'AUTH_REQUIRED', 'A valid bearer session is required.') };
  let verified;
  try {
    verified = await verifyBearerToken(token);
  } catch {
    return { ok: false, response: errorResponse(401, 'INVALID_SESSION', 'The bearer session could not be verified.') };
  }
  const userId = verified?.id;
  if (!isUuid(userId) || verified?.is_anonymous === true || verified?.isAnonymous === true) {
    return { ok: false, response: errorResponse(401, 'INVALID_SESSION', 'A verified member session is required.') };
  }
  return { ok: true, userId };
}

function evaluateEntitlement(record, userId, nowMs = Date.now()) {
  const vipRecord = record?.source === 'soulanova_vip';
  const vipValid = vipRecord && record.planKey === 'soulanova_vip'
    && record.providerProductId === 'vip_six_months'
    && typeof record.providerSubscriptionId === 'string'
    && record.providerSubscriptionId.startsWith('vip:')
    && isUuid(record.providerSubscriptionId.slice(4))
    && record.underlyingStore == null && record.status === 'active';
  if (!record || record.verified !== true || record.memberId !== userId
    || record.entitlementKey !== ENTITLEMENT_KEY
    || (vipRecord ? !vipValid : record.source !== 'revenuecat' || !PLAN_KEYS.includes(record.planKey))) {
    return Object.freeze({ hasAccess: false, state: 'none', planKey: null, accessUntil: null, verifiedAt: null, source: null });
  }
  const accessUntilMs = Date.parse(record.accessUntil || '');
  const paidThroughMs = Date.parse(record.paidThroughUntil || '');
  const validExpiry = Number.isFinite(accessUntilMs) && accessUntilMs > nowMs;
  let hasAccess = false;
  if (record.status === 'active' || record.status === 'canceled') {
    hasAccess = validExpiry;
  } else if (record.status === 'billing_issue') {
    hasAccess = validExpiry && Number.isFinite(paidThroughMs) && paidThroughMs > nowMs && accessUntilMs <= paidThroughMs;
  } else if (record.status === 'grace') {
    hasAccess = record.providerConfirmedGrace === true && validExpiry
      && Number.isFinite(paidThroughMs) && accessUntilMs <= paidThroughMs + MAX_PROVIDER_GRACE_MS;
  }
  const state = STATES.includes(record.status) && record.status !== 'none'
    ? (hasAccess ? record.status : (record.status === 'active' || record.status === 'canceled' || record.status === 'billing_issue' || record.status === 'grace' ? 'expired' : record.status))
    : 'none';
  return Object.freeze({
    hasAccess,
    state,
    planKey: vipRecord ? 'soulanova_vip' : record.planKey,
    accessUntil: isoTime(record.accessUntil),
    verifiedAt: isoTime(record.verifiedAt),
    source: record.source
  });
}

function createSupabaseGetUserVerifier(supabaseServerClient) {
  if (typeof supabaseServerClient?.auth?.getUser !== 'function') throw new Error('supabase_auth_get_user_required');
  return async token => {
    const { data, error } = await supabaseServerClient.auth.getUser(token);
    if (error || !data?.user) throw new Error('invalid_supabase_bearer');
    // Only the verified Auth response is returned; request/body/query IDs are never consulted.
    return { id: data.user.id, is_anonymous: data.user.is_anonymous === true };
  };
}

function createEntitlementHandler({ verifyBearerToken, findEntitlement, now = () => Date.now() } = {}) {
  return async request => {
    if (request.method !== 'GET') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use GET for entitlement status.', { allow: 'GET' });
    const identity = await verifyRequestIdentity(request, verifyBearerToken);
    if (!identity.ok) return identity.response;
    if (typeof findEntitlement !== 'function') return errorResponse(503, 'ENTITLEMENT_UNAVAILABLE', 'Membership status is temporarily unavailable.');
    let record;
    try {
      record = await findEntitlement(identity.userId, ENTITLEMENT_KEY);
    } catch {
      return errorResponse(503, 'ENTITLEMENT_UNAVAILABLE', 'Membership status is temporarily unavailable.');
    }
    const entitlement = evaluateEntitlement(record, identity.userId, now());
    return jsonResponse(200, { version: API_VERSION, entitlementKey: ENTITLEMENT_KEY, ...entitlement });
  };
}

function createMediaUrlHandler({
  verifyBearerToken,
  findEntitlement,
  mediaManifest,
  createSignedUrl,
  authorizeProgram,
  validateSignedUrl,
  now = () => Date.now(),
  ttlSeconds = MEDIA_URL_TTL_SECONDS
} = {}) {
  return async request => {
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST to request a media URL.', { allow: 'POST' });
    const identity = await verifyRequestIdentity(request, verifyBearerToken);
    if (!identity.ok) return identity.response;
    let body;
    try { body = await request.json(); } catch { return errorResponse(400, 'INVALID_REQUEST', 'A JSON media request is required.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some(key => !['programKey', 'assetId'].includes(key))
      || typeof body.programKey !== 'string' || typeof body.assetId !== 'string') {
      return errorResponse(400, 'INVALID_REQUEST', 'Provide only programKey and assetId.');
    }
    if (!Object.hasOwn(PAID_PROGRAMS, body.programKey) || PAID_PROGRAMS[body.programKey] !== ENTITLEMENT_KEY) {
      return errorResponse(404, 'MEDIA_NOT_FOUND', 'The requested media is unavailable.');
    }
    if (typeof findEntitlement !== 'function' || typeof createSignedUrl !== 'function') {
      return errorResponse(503, 'MEDIA_UNAVAILABLE', 'Protected media is temporarily unavailable.');
    }
    let record;
    try { record = await findEntitlement(identity.userId, ENTITLEMENT_KEY); }
    catch { return errorResponse(503, 'MEDIA_UNAVAILABLE', 'Protected media is temporarily unavailable.'); }
    if (!evaluateEntitlement(record, identity.userId, now()).hasAccess) {
      return errorResponse(403, 'ENTITLEMENT_REQUIRED', 'An active Soulanova membership is required.');
    }
    if (authorizeProgram !== undefined) {
      if (typeof authorizeProgram !== 'function') return errorResponse(503, 'MEDIA_UNAVAILABLE', 'Protected media is temporarily unavailable.');
      let programAuthorized = false;
      try { programAuthorized = await authorizeProgram({ programKey: body.programKey, entitlementKey: ENTITLEMENT_KEY }) === true; }
      catch { return errorResponse(503, 'MEDIA_UNAVAILABLE', 'Protected media is temporarily unavailable.'); }
      if (!programAuthorized) return errorResponse(404, 'MEDIA_NOT_FOUND', 'The requested media is unavailable.');
    }
    const asset = mediaManifest?.[body.programKey]?.[body.assetId];
    // Static URLs and raw public URLs are never accepted as a protected-media source.
    if (!asset || asset.delivery !== 'private' || typeof asset.objectKey !== 'string' || !asset.objectKey
      || Object.hasOwn(asset, 'publicUrl') || Object.hasOwn(asset, 'staticUrl')
      || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) {
      return errorResponse(asset ? 503 : 404, asset ? 'PRIVATE_MEDIA_NOT_CONFIGURED' : 'MEDIA_NOT_FOUND', 'Protected media is not available.');
    }
    let signed;
    try { signed = await createSignedUrl({ objectKey: asset.objectKey, expiresIn: ttlSeconds }); }
    catch { return errorResponse(503, 'MEDIA_UNAVAILABLE', 'Protected media is temporarily unavailable.'); }
    let url;
    try { url = new URL(signed?.url); } catch { /* fail closed */ }
    const expiryMs = Date.parse(signed?.expiresAt || '');
    let trustedSignedUrl = false;
    try {
      trustedSignedUrl = typeof validateSignedUrl === 'function'
        ? validateSignedUrl(url, { programKey: body.programKey, assetId: body.assetId, objectKey: asset.objectKey }) === true
        : !!url && !url.toString().includes(asset.objectKey) && !decodeURIComponentSafe(url.pathname).includes(asset.objectKey);
    } catch { /* fail closed */ }
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash || !trustedSignedUrl || !Number.isFinite(expiryMs)
      || expiryMs <= now() || expiryMs > now() + ttlSeconds * 1000 + 1000
    ) {
      return errorResponse(502, 'MEDIA_SIGNING_FAILED', 'Protected media is temporarily unavailable.');
    }
    return jsonResponse(200, {
      version: API_VERSION,
      programKey: body.programKey,
      assetId: body.assetId,
      mediaUrl: url.toString(),
      expiresAt: new Date(expiryMs).toISOString()
    });
  };
}

function decodeURIComponentSafe(value) {
  try { return decodeURIComponent(value); } catch { return ''; }
}

function normalizeVerifiedProviderEvent(event, productMap) {
  if (!event || event.verified !== true || event.normalizer !== 'revenuecat'
    || !PROVIDERS.includes(event.underlyingProvider) || !isUuid(event.memberId)
    || event.entitlementKey !== ENTITLEMENT_KEY || !PLAN_KEYS.includes(event.planKey)
    || typeof event.eventId !== 'string' || !event.eventId
    || typeof event.payloadSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(event.payloadSha256)
    || typeof event.subscriptionId !== 'string' || !event.subscriptionId
    || !Number.isFinite(Date.parse(event.createdAt || ''))
    || !STATES.includes(event.state) || event.state === 'none') {
    return { accepted: false, reason: 'unverified_or_malformed_event' };
  }
  const product = productMap?.[`${event.underlyingProvider}:${event.productId}`];
  if (!product || product.enabled !== true || product.planKey !== event.planKey || product.entitlementKey !== event.entitlementKey) {
    return { accepted: false, reason: 'product_not_mapped' };
  }
  const expiresMs = Date.parse(event.accessUntil || '');
  const paidMs = Date.parse(event.paidThroughUntil || '');
  if (!Number.isFinite(expiresMs)) return { accepted: false, reason: 'invalid_access_expiry' };
  if (event.state === 'grace' && (event.providerConfirmedGrace !== true || !Number.isFinite(paidMs)
    || expiresMs > paidMs + MAX_PROVIDER_GRACE_MS)) return { accepted: false, reason: 'unconfirmed_or_excessive_grace' };
  if (event.state === 'billing_issue' && (!Number.isFinite(paidMs) || expiresMs > paidMs)) {
    return { accepted: false, reason: 'invalid_paid_through' };
  }
  return { accepted: true, event: Object.freeze({ ...event }) };
}

function reconcileVerifiedProviderEvent({ event, previous, seenEventHashes = {}, productMap, nowMs = Date.now() } = {}) {
  const normalized = normalizeVerifiedProviderEvent(event, productMap);
  if (!normalized.accepted) return normalized;
  const safeEvent = normalized.event;
  const priorHash = seenEventHashes[safeEvent.eventId];
  if (priorHash) return priorHash === safeEvent.payloadSha256
    ? { accepted: true, action: 'duplicate', record: previous || null }
    : { accepted: false, reason: 'event_id_body_mismatch' };
  if (previous?.memberId === safeEvent.memberId && previous?.subscriptionId === safeEvent.subscriptionId) {
    const oldMs = Date.parse(previous.providerEventCreatedAt || '');
    const currentMs = Date.parse(safeEvent.createdAt);
    if (Number.isFinite(oldMs) && currentMs < oldMs) return { accepted: true, action: 'stale', record: previous };
    if (Number.isFinite(oldMs) && currentMs === oldMs) return { accepted: false, reason: 'provider_timestamp_conflict', requiresReconciliation: true };
  }
  const expiry = safeEvent.state === 'billing_issue' ? safeEvent.paidThroughUntil : safeEvent.accessUntil;
  const record = Object.freeze({
    memberId: safeEvent.memberId,
    entitlementKey: ENTITLEMENT_KEY,
    planKey: safeEvent.planKey,
    source: 'revenuecat',
    underlyingProvider: safeEvent.underlyingProvider,
    providerProductId: safeEvent.productId,
    subscriptionId: safeEvent.subscriptionId,
    status: safeEvent.state,
    accessUntil: isoTime(expiry),
    paidThroughUntil: isoTime(safeEvent.paidThroughUntil),
    providerConfirmedGrace: safeEvent.providerConfirmedGrace === true,
    providerEventCreatedAt: isoTime(safeEvent.createdAt),
    sourceEventId: safeEvent.eventId,
    verifiedAt: new Date(nowMs).toISOString(),
    verified: true
  });
  return { accepted: true, action: 'apply', record };
}

function evaluatePurchaseRestore({ authenticatedMemberId, verifiedPurchaseOwnerId, providerPurchaseVerified } = {}) {
  if (!isUuid(authenticatedMemberId) || providerPurchaseVerified !== true || !isUuid(verifiedPurchaseOwnerId)) {
    return Object.freeze({ allowed: false, reason: 'verified_account_and_purchase_required' });
  }
  if (authenticatedMemberId !== verifiedPurchaseOwnerId) {
    return Object.freeze({ allowed: false, reason: 'account_conflict_support_required' });
  }
  return Object.freeze({ allowed: true, reason: 'same_verified_account' });
}

module.exports = Object.freeze({
  API_VERSION,
  ACCESS_PLAN_KEYS,
  ENTITLEMENT_KEY,
  ENTITLEMENT_PATH,
  MEDIA_URL_PATH,
  MAX_PROVIDER_GRACE_MS,
  MEDIA_URL_TTL_SECONDS,
  PAID_PROGRAMS,
  PLAN_KEYS,
  STATES,
  createEntitlementHandler,
  createMediaUrlHandler,
  createSupabaseGetUserVerifier,
  evaluateEntitlement,
  evaluatePurchaseRestore,
  normalizeVerifiedProviderEvent,
  reconcileVerifiedProviderEvent,
  readBearerToken
});
