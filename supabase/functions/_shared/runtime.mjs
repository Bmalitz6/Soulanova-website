import {Buffer} from "node:buffer";
import process from "node:process";
import contract from "./contract.mjs";
import promotionPolicy from "./promotion-policy.mjs";
import {productionOrigin} from "./production-member-access.mjs";
'use strict';

// Stripe records payment facts. RevenueCat is the only payment provider
// allowed to project an entitlement into Supabase.
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";
const {
  ENTITLEMENT_KEY,
  PLAN_KEYS,
  evaluateEntitlement,
  readBearerToken
} = contract;
const { PROGRAMS, validateFriendsCheckout } = promotionPolicy;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = value => typeof value === 'string' && UUID_RE.test(value);

const DEVELOPMENT_PROJECT_REF = 'rhkaerduobytsmezllpe';
const MEMBERSHIP_STAGING_PROJECT_REF = 'ugznzecwljhfblnxeorw';

function isSandboxSupabaseOrigin(origin, target) {
  if (target === 'v1-rehearsal') return origin === `https://${MEMBERSHIP_STAGING_PROJECT_REF}.supabase.co`;
  return !target && origin === `https://${DEVELOPMENT_PROJECT_REF}.supabase.co`;
}

const STRIPE_ACCOUNT = 'acct_1UbpnZFCUvUKGbhs';
const LIVE_PRICES = Object.freeze({
  soulanova_monthly: 'price_1Uduh2FCUvUKGbhs9sxpIaYj',
  soulanova_annual: 'price_1UdujjFCUvUKGbhswqiQEVX4'
});
const LIVE_COUPON = 'soulanova_friends30';
const LIVE_CHECKOUT_ORIGIN = 'https://www.soulanova.com';
const LIVE_PORTAL_CONFIGURATION = 'bpc_1UduyyFCUvUKGbhsbd6XmhxX';
const isLiveStripeKey = value => typeof value === 'string' && /^(?:rk|sk)_live_[A-Za-z0-9]+$/.test(value);
const stripeModeMatches = (item, live) => live ? item?.livemode === true : item?.livemode !== true;
const MAX_BODY_BYTES = 64 * 1024;
const SIGNATURE_TOLERANCE_SECONDS = 300;
const PLAN_PRICES = Object.freeze({
  soulanova_monthly: Object.freeze({ amount: 999, interval: 'month' }),
  soulanova_annual: Object.freeze({ amount: 9900, interval: 'year' })
});
const SUPPORTED_STRIPE_PURCHASE_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.updated', 'customer.subscription.deleted',
  'invoice.paid', 'invoice.payment_failed'
]);
const SUPPORTED_REVENUECAT_EVENTS = new Set([
  'INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE',
  'CANCELLATION', 'BILLING_ISSUE', 'EXPIRATION', 'REFUND_REVERSED',
  'SUBSCRIPTION_EXTENDED', 'TRANSFER'
]);

function jsonResponse(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff', ...extra
  } });
}

function errorResponse(status, code, message, extra = {}) {
  return jsonResponse(status, { version: 1, error: { code, message } }, extra);
}

function noStore(status, body, extra = {}) {
  return jsonResponse(status, body, { 'cache-control': 'private, no-store', ...extra });
}

function isRevenueCatStripeAppKey(value) {
  return typeof value === 'string' && !value.startsWith('strp_sb_') && /^strp_[A-Za-z0-9_-]{6,}$/.test(value);
}

function readSandboxConfig(env = process.env, purpose = 'all') {
  if (!['all', 'checkout', 'portal', 'stripe-webhook', 'revenuecat-webhook', 'entitlement', 'vip-accept', 'promotion-admin', 'invitation-admin', 'invitation-accept'].includes(purpose)) return null;
  const importMode = env.REVENUECAT_STRIPE_IMPORT_MODE || 'manual_receipts';
  const serverNotifications = importMode === 'server_notifications';
  if (!['manual_receipts', 'server_notifications'].includes(importMode)) return null;
  if (serverNotifications && (env.REVENUECAT_STRIPE_S2S_CONFIGURED !== 'true'
    || env.REVENUECAT_STRIPE_METADATA_KEY !== 'soulanova_auth_uuid'
    || env.REVENUECAT_STRIPE_PURCHASE_RECOGNITION !== 'paid_invoice')) return null;
  const serviceKey = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  const needs = name => purpose === 'all' || name.includes(purpose);
  let supabaseUrl;
  let appOrigin;
  try {
    supabaseUrl = new URL(env.SUPABASE_URL || '');
    if (needs(['checkout', 'portal', 'invitation-admin'])) appOrigin = new URL(env.SOULANOVA_CHECKOUT_ORIGIN || '');
  } catch { return null; }
  const allowedEnvironment = env.VERCEL_ENV === 'development' || env.VERCEL_ENV === 'preview';
  const localReviewOrigin = env.VERCEL_ENV === 'development' && env.SOULANOVA_LOCAL_PAYMENT_REVIEW === 'true'
    && appOrigin?.protocol === 'http:' && appOrigin.hostname === '127.0.0.1' && !!appOrigin.port;
  const allowedOrigin = !needs(['checkout', 'portal', 'invitation-admin']) || appOrigin?.origin === env.SOULANOVA_CHECKOUT_ORIGIN
    && !appOrigin.username && !appOrigin.password
    && (localReviewOrigin || appOrigin.protocol === 'https:'
      && (appOrigin.hostname.endsWith('.vercel.app') || appOrigin.hostname === 'localhost'));
  if (!allowedEnvironment || env.SOULANOVA_MEMBERSHIP_MODE !== 'sandbox'
    || (needs(['checkout']) && env.SOULANOVA_TEST_CHECKOUT_ENABLED !== 'true')
    || !isSandboxSupabaseOrigin(supabaseUrl.origin, env.SOULANOVA_SANDBOX_TARGET)
    || supabaseUrl.pathname !== '/' || supabaseUrl.search || supabaseUrl.hash
    || !allowedOrigin
    || (needs(['checkout', 'portal', 'entitlement', 'vip-accept', 'promotion-admin', 'invitation-admin', 'invitation-accept']) && (typeof publicKey !== 'string' || publicKey.length < 16))
    || typeof serviceKey !== 'string' || !serviceKey.startsWith('sb_secret_') || serviceKey.length < 20
    || (needs(['checkout', 'portal', 'stripe-webhook']) && (typeof env.STRIPE_SECRET_KEY !== 'string' || !env.STRIPE_SECRET_KEY.startsWith('sk_test_')))
    || (needs(['stripe-webhook']) && (typeof env.STRIPE_WEBHOOK_SECRET !== 'string' || !env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_')))
    || (needs(['checkout']) && (typeof env.STRIPE_MONTHLY_PRICE_ID !== 'string' || !/^price_[A-Za-z0-9]+$/.test(env.STRIPE_MONTHLY_PRICE_ID)))
    || (needs(['checkout']) && (typeof env.STRIPE_ANNUAL_PRICE_ID !== 'string' || !/^price_[A-Za-z0-9]+$/.test(env.STRIPE_ANNUAL_PRICE_ID)))
    || (needs(['stripe-webhook']) && !serverNotifications && (!isRevenueCatStripeAppKey(env.REVENUECAT_STRIPE_PUBLIC_API_KEY)))
    || (needs(['revenuecat-webhook']) && (typeof env.REVENUECAT_SECRET_API_KEY !== 'string' || env.REVENUECAT_SECRET_API_KEY.length < 12))
    || (needs(['revenuecat-webhook']) && (typeof env.REVENUECAT_WEBHOOK_HMAC_SECRET !== 'string' || env.REVENUECAT_WEBHOOK_HMAC_SECRET.length < 24))) return null;
  return Object.freeze({
    supabaseOrigin: supabaseUrl.origin,
    sandboxTarget: env.SOULANOVA_SANDBOX_TARGET || null,
    supabaseAnonKey: publicKey,
    supabaseServiceRoleKey: serviceKey,
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripePriceIds: Object.freeze({
      soulanova_monthly: env.STRIPE_MONTHLY_PRICE_ID,
      soulanova_annual: env.STRIPE_ANNUAL_PRICE_ID
    }),
    stripeFriendsCouponId: typeof env.STRIPE_FRIENDS_COUPON_ID === 'string' && /^[A-Za-z0-9_]{1,255}$/.test(env.STRIPE_FRIENDS_COUPON_ID)
      ? env.STRIPE_FRIENDS_COUPON_ID : null,
    revenueCatStripePublicApiKey: env.REVENUECAT_STRIPE_PUBLIC_API_KEY,
    revenueCatStripeImportMode: importMode,
    revenueCatServerNotificationsConfigured: serverNotifications,
    revenueCatMetadataKey: serverNotifications ? 'soulanova_auth_uuid' : null,
    revenueCatPurchaseRecognition: serverNotifications ? 'paid_invoice' : null,
    revenueCatSecretApiKey: env.REVENUECAT_SECRET_API_KEY,
    revenueCatWebhookHmacSecret: env.REVENUECAT_WEBHOOK_HMAC_SECRET,
    revenueCatAppleAppId: env.REVENUECAT_APPLE_APP_ID || null,
    stripeAutomaticTaxEnabled: env.STRIPE_AUTOMATIC_TAX_ENABLED === 'true',
    appOrigin: appOrigin?.origin || null,
    mode: 'sandbox'
  });
}

function readProductionConfig(env, purpose) {
  if (!['checkout', 'portal', 'stripe-webhook', 'revenuecat-webhook'].includes(purpose)) return null;
  if (env.SUPABASE_URL !== productionOrigin || env.SOULANOVA_MEMBERSHIP_MODE !== 'live'
    || env.SOULANOVA_CHECKOUT_ORIGIN !== LIVE_CHECKOUT_ORIGIN
    || !isLiveStripeKey(env.STRIPE_SECRET_KEY)
    || !/^sb_secret_[A-Za-z0-9_-]+$/.test(env.SUPABASE_SECRET_KEY || '')
    || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY || '')) return null;
  if (purpose === 'checkout' && (env.SOULANOVA_LIVE_CHECKOUT_ENABLED !== 'true'
    || env.REVENUECAT_STRIPE_S2S_CONFIGURED !== 'true'
    || !/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET || '')
    || !env.REVENUECAT_SECRET_API_KEY || (env.REVENUECAT_WEBHOOK_HMAC_SECRET || '').length < 24
    || !['true', 'false'].includes(env.STRIPE_AUTOMATIC_TAX_ENABLED))) return null;
  if (purpose === 'stripe-webhook' && !/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET || '')) return null;
  if (purpose === 'revenuecat-webhook' && (!env.REVENUECAT_SECRET_API_KEY
    || (env.REVENUECAT_WEBHOOK_HMAC_SECRET || '').length < 24)) return null;
  return Object.freeze({
    mode: 'live',
    appOrigin: LIVE_CHECKOUT_ORIGIN,
    supabaseOrigin: productionOrigin,
    supabaseAnonKey: env.SUPABASE_PUBLISHABLE_KEY,
    supabaseServiceRoleKey: env.SUPABASE_SECRET_KEY,
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripePriceIds: LIVE_PRICES,
    stripeFriendsCouponId: LIVE_COUPON,
    stripePortalConfigurationId: LIVE_PORTAL_CONFIGURATION,
    stripeAutomaticTaxEnabled: env.STRIPE_AUTOMATIC_TAX_ENABLED === 'true',
    revenueCatStripeImportMode: 'server_notifications',
    revenueCatServerNotificationsConfigured: true,
    revenueCatMetadataKey: 'soulanova_auth_uuid',
    revenueCatPurchaseRecognition: 'paid_invoice',
    revenueCatSecretApiKey: env.REVENUECAT_SECRET_API_KEY,
    revenueCatWebhookHmacSecret: env.REVENUECAT_WEBHOOK_HMAC_SECRET,
    revenueCatAppleAppId: env.REVENUECAT_APPLE_APP_ID || null,
    appleReviewSandboxEnabled: env.APPLE_REVIEW_SANDBOX_ENABLED === 'true'
  });
}

function constantTimeHexEquals(expected, supplied) {
  if (typeof expected !== 'string' || typeof supplied !== 'string'
    || !/^[0-9a-f]{64}$/i.test(expected) || !/^[0-9a-f]{64}$/i.test(supplied)) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(supplied, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function verifyStripeSignature(rawBody, signatureHeader, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = SIGNATURE_TOLERANCE_SECONDS) {
  if (!(Buffer.isBuffer(rawBody) || typeof rawBody === 'string') || !Buffer.isBuffer(rawBody) && typeof rawBody !== 'string'
    || typeof signatureHeader !== 'string' || typeof secret !== 'string' || !secret.startsWith('whsec_')) return false;
  let timestamp;
  const signatures = [];
  for (const part of signatureHeader.split(',')) {
    const split = part.trim().split('=');
    if (split.length !== 2) continue;
    if (split[0] === 't' && /^\d{1,12}$/.test(split[1])) timestamp = Number(split[1]);
    if (split[0] === 'v1' && /^[0-9a-f]{64}$/i.test(split[1])) signatures.push(split[1]);
  }
  if (!Number.isSafeInteger(timestamp) || !signatures.length
    || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  const expected = createHmac('sha256', secret).update(String(timestamp)).update('.').update(payload).digest('hex');
  return signatures.some(signature => constantTimeHexEquals(expected, signature));
}

function verifyRevenueCatSignature(rawBody, signatureHeader, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = SIGNATURE_TOLERANCE_SECONDS) {
  if (!(Buffer.isBuffer(rawBody) || typeof rawBody === 'string') || typeof signatureHeader !== 'string'
    || typeof secret !== 'string' || secret.length < 24) return false;
  const parts = Object.fromEntries(signatureHeader.split(',').map(part => {
    const index = part.indexOf('=');
    return index < 0 ? ['', ''] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
  const timestamp = Number(parts.t);
  if (!/^\d{1,12}$/.test(parts.t || '') || !Number.isSafeInteger(timestamp)
    || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  const expected = createHmac('sha256', secret).update(parts.t).update('.').update(payload).digest('hex');
  return constantTimeHexEquals(expected, parts.v1);
}

function assertApprovedStripePrice(price, planKey, live = false) {
  const plan = PLAN_PRICES[planKey];
  return !!plan && price?.active === true && price?.type === 'recurring'
    && price?.currency === 'usd' && price?.unit_amount === plan.amount
    && price?.recurring?.interval === plan.interval
    && price?.recurring?.interval_count === 1
    && !(price?.recurring?.trial_period_days > 0) && stripeModeMatches(price, live) && !price?.tiers && !price?.transform_quantity;
}

function friendsDiscount(baseAmount) {
  return Math.round(baseAmount * PROGRAMS.friends_30.percent / 100);
}

function paidStripeInvoiceMatchesOffer(invoice, baseAmount, offer) {
  if (!invoice || (offer !== null && offer !== 'friends_30')) return false;
  const subscriberDiscount = offer === 'friends_30' ? friendsDiscount(baseAmount) : 0;
  const subtotal = Number.isInteger(invoice.subtotal_excluding_tax) ? invoice.subtotal_excluding_tax : invoice.subtotal;
  const expectedPreTaxTotal = baseAmount - subscriberDiscount;
  if (invoice.status !== 'paid' || invoice.currency !== 'usd' || subtotal !== baseAmount
    || !Number.isInteger(invoice.total) || invoice.amount_paid !== invoice.total || invoice.total < expectedPreTaxTotal) return false;
  if (!subscriberDiscount) return true;
  return invoice.total_discount_amounts?.length === 1 && invoice.total_discount_amounts[0]?.amount === subscriberDiscount
    && (invoice.total_excluding_tax == null || invoice.total_excluding_tax === expectedPreTaxTotal);
}

function mapRevenueCatStore(value) {
  const key = String(value || '').toLowerCase();
  if (['stripe', 'app_store', 'play_store'].includes(key)) return key;
  if (key === 'mac_app_store') return 'app_store';
  if (key === 'google_play') return 'play_store';
  return null;
}

function normalizeRevenueCatEvent(payload, productMap, nowMs = Date.now(), providerEnvironment = 'SANDBOX') {
  const event = payload?.event;
  if (!event || typeof event !== 'object' || !SUPPORTED_REVENUECAT_EVENTS.has(event.type)
    || !isUuid(event.app_user_id) || typeof event.id !== 'string' || !event.id
    || event.environment !== providerEnvironment || !Array.isArray(event.entitlement_ids)
    || !event.entitlement_ids.includes(ENTITLEMENT_KEY)) return { accepted: false, reason: 'unverified_or_unmapped_event' };
  // Initial launch has no trial or family-sharing entitlement. Fail closed if
  // provider metadata identifies either state rather than granting access.
  if (String(event.period_type || '').toUpperCase() === 'TRIAL') {
    return { accepted: false, reason: 'free_trial_not_eligible' };
  }
  if (event.is_family_share === true) {
    return { accepted: false, reason: 'family_sharing_not_eligible' };
  }
  // Never follow RevenueCat aliases or transfer claims to bind a purchase to a new Auth UUID.
  if ((Array.isArray(event.transferred_from) && event.transferred_from.length)
    || (Array.isArray(event.transferred_to) && event.transferred_to.length)
    || event.type === 'TRANSFER') return { accepted: false, reason: 'account_transfer_requires_support' };
  // RevenueCat aliases can move purchases between App User IDs. This product
  // binds purchases to the same verified Supabase Auth UUID and never auto-transfers.
  if ((event.original_app_user_id && event.original_app_user_id !== event.app_user_id)
    || (Array.isArray(event.aliases) && event.aliases.some(alias => alias !== event.app_user_id))) {
    return { accepted: false, reason: 'account_alias_requires_support' };
  }
  const underlyingStore = mapRevenueCatStore(event.store);
  const productId = event.product_id;
  const product = underlyingStore && typeof productId === 'string'
    ? productMap?.[`${underlyingStore}:${productId}`] : null;
  if (!product || product.enabled !== true || product.entitlementKey !== ENTITLEMENT_KEY
    || !PLAN_KEYS.includes(product.planKey)) return { accepted: false, reason: 'product_not_mapped' };
  const expiration = Number(event.expiration_at_ms);
  if (!Number.isFinite(expiration) || expiration <= 0) return { accepted: false, reason: 'provider_expiration_required' };
  const eventMs = Number(event.event_timestamp_ms);
  if (!Number.isFinite(eventMs) || eventMs <= 0) return { accepted: false, reason: 'provider_event_time_required' };
  let status;
  let paidThroughUntil = null;
  let gracePeriodStartedAt = null;
  let providerConfirmedGrace = false;
  let accessUntil = expiration;
  if (event.refunded_at_ms || event.type === 'CANCELLATION' && event.cancel_reason === 'CUSTOMER_SUPPORT') {
    // A support refund does not necessarily disable an otherwise-live
    // subscription. Require an authoritative provider reconciliation first.
    return { accepted: false, reason: 'refund_requires_authoritative_reconciliation' };
  } else if (event.type === 'BILLING_ISSUE') {
    const graceUntil = Number(event.grace_period_expiration_at_ms);
    paidThroughUntil = new Date(expiration).toISOString();
    gracePeriodStartedAt = new Date(expiration).toISOString();
    if (!Number.isFinite(graceUntil) || graceUntil <= nowMs) status = 'billing_issue';
    else {
      status = 'grace';
      providerConfirmedGrace = true;
      accessUntil = Math.min(graceUntil, expiration + 72 * 60 * 60 * 1000);
    }
  } else if (event.type === 'EXPIRATION' || expiration <= nowMs) {
    status = 'expired';
  } else if (event.type === 'CANCELLATION' || event.cancel_reason) {
    status = 'canceled';
  } else {
    status = 'active';
  }
  return {
    accepted: true,
    record: Object.freeze({
      memberId: event.app_user_id,
      entitlementKey: ENTITLEMENT_KEY,
      planKey: product.planKey,
      provider: 'revenuecat',
      providerSubscriptionId: String(product.providerSubscriptionId || event.original_transaction_id || event.transaction_id || ''),
      providerProductId: productId,
      underlyingStore,
      status,
      periodStartedAt: Number.isFinite(Number(event.purchased_at_ms)) ? new Date(Number(event.purchased_at_ms)).toISOString() : null,
      accessUntil: new Date(accessUntil).toISOString(),
      paidThroughUntil,
      gracePeriodStartedAt,
      providerConfirmedGrace,
      cancelAtPeriodEnd: status === 'canceled',
      providerEventCreatedAt: new Date(eventMs).toISOString(),
      providerEventId: event.id,
      verifiedAt: new Date(nowMs).toISOString(),
      verified: true
    })
  };
}

function reconcileRevenueCatRefund(payload, subscriberResponse, productMap, nowMs = Date.now(), providerEnvironment = 'SANDBOX') {
  const event = payload?.event;
  if (!event || event.type !== 'CANCELLATION' || event.cancel_reason !== 'CUSTOMER_SUPPORT'
    || event.environment !== providerEnvironment || !isUuid(event.app_user_id)
    || !Array.isArray(event.entitlement_ids) || !event.entitlement_ids.includes(ENTITLEMENT_KEY)) {
    return { accepted: false, reason: 'refund_reconciliation_input_invalid' };
  }
  const underlyingStore = mapRevenueCatStore(event.store);
  const productId = event.product_id;
  const product = underlyingStore && typeof productId === 'string'
    ? productMap?.[`${underlyingStore}:${productId}`] : null;
  if (!product || product.enabled !== true || product.entitlementKey !== ENTITLEMENT_KEY
    || !PLAN_KEYS.includes(product.planKey)) return { accepted: false, reason: 'product_not_mapped' };

  const subscriber = subscriberResponse?.subscriber;
  if (!subscriber || typeof subscriber !== 'object'
    || subscriber.original_app_user_id !== event.app_user_id
    || (Array.isArray(subscriber.aliases) && subscriber.aliases.some(id => id !== event.app_user_id))) {
    return { accepted: false, reason: 'account_alias_requires_support' };
  }
  const providerSubscriptionId = String(event.original_transaction_id || event.transaction_id || '');
  const subscription = subscriber.subscriptions?.[productId];
  const entitlement = subscriber.entitlements?.[ENTITLEMENT_KEY];
  const expiry = Date.parse(subscription?.expires_date || '');
  const entitlementExpiry = entitlement?.expires_date == null ? Infinity : Date.parse(entitlement.expires_date);
  const expectedTransaction = underlyingStore === 'app_store' ? event.transaction_id : providerSubscriptionId;
  const exactSubscription = subscription && (providerEnvironment !== 'PRODUCTION' || subscription.is_sandbox === false)
    && (underlyingStore !== 'app_store' || providerEnvironment !== 'SANDBOX' || subscription.is_sandbox === true)
    && mapRevenueCatStore(subscription.store) === underlyingStore
    && typeof expectedTransaction === 'string' && !!expectedTransaction
    && String(subscription.store_transaction_id || '') === expectedTransaction;
  if (!providerSubscriptionId || !Number.isFinite(Number(event.event_timestamp_ms))
    || Number(event.event_timestamp_ms) <= 0 || !exactSubscription) {
    return { accepted: false, reason: 'refund_reconciliation_ambiguous' };
  }

  let status = 'revoked';
  let accessUntil = nowMs;
  let paidThroughUntil = null;
  let gracePeriodStartedAt = null;
  let providerConfirmedGrace = false;
  let cancelAtPeriodEnd = false;
  const entitlementIsCurrent = entitlement && entitlement.product_identifier === productId
    && Number.isFinite(entitlementExpiry) && entitlementExpiry > nowMs;
  if (!subscription.refunded_at && entitlementIsCurrent && Number.isFinite(expiry) && expiry > nowMs) {
    accessUntil = Math.min(expiry, entitlementExpiry);
    paidThroughUntil = new Date(expiry).toISOString();
    cancelAtPeriodEnd = !!subscription.unsubscribe_detected_at;
    const graceExpiry = Date.parse(subscription.grace_period_expires_date || '');
    const graceStart = Date.parse(subscription.billing_issues_detected_at || '');
    if (Number.isFinite(graceExpiry) && graceExpiry > nowMs && Number.isFinite(graceStart)
      && graceExpiry <= expiry + 72 * 60 * 60 * 1000) {
      status = 'grace';
      accessUntil = Math.min(graceExpiry, expiry + 72 * 60 * 60 * 1000);
      gracePeriodStartedAt = new Date(graceStart).toISOString();
      providerConfirmedGrace = true;
    } else {
      status = cancelAtPeriodEnd ? 'canceled' : 'active';
    }
  } else if (Number.isFinite(expiry) && expiry <= nowMs) {
    status = 'expired';
    accessUntil = expiry;
    paidThroughUntil = new Date(expiry).toISOString();
  }

  return {
    accepted: true,
    record: Object.freeze({
      memberId: event.app_user_id,
      entitlementKey: ENTITLEMENT_KEY,
      planKey: product.planKey,
      provider: 'revenuecat',
      providerSubscriptionId,
      providerProductId: productId,
      underlyingStore,
      status,
      periodStartedAt: Number.isFinite(Date.parse(subscription?.original_purchase_date || ''))
        ? new Date(Date.parse(subscription.original_purchase_date)).toISOString() : null,
      accessUntil: new Date(accessUntil).toISOString(),
      paidThroughUntil,
      gracePeriodStartedAt,
      providerConfirmedGrace,
      cancelAtPeriodEnd,
      providerEventCreatedAt: new Date(Number(event.event_timestamp_ms)).toISOString(),
      providerEventId: event.id,
      verifiedAt: new Date(nowMs).toISOString(),
      verified: true
    })
  };
}

// Never forward Stripe's message, request body, customer IDs or arbitrary strings.
function safeStripeDiagnostic(error) {
  const codes = new Set(['parameter_unknown','parameter_missing','parameter_invalid_empty','parameter_invalid_integer','parameter_invalid_boolean','parameter_invalid_string_blank','parameter_invalid_string_empty','parameter_invalid_string_too_long','parameters_exclusive','url_invalid','resource_missing','account_invalid','payment_method_unactivated','payment_method_unsupported_type','tax_id_invalid','idempotency_key_in_use']);
  const params = new Set(['customer','mode','success_url','cancel_url','client_reference_id','line_items','line_items[0][price]','line_items[0][quantity]','subscription_data','metadata','subscription_data[metadata]','payment_method_types','payment_method_types[0]','allow_promotion_codes','automatic_tax','automatic_tax[enabled]','customer_update','customer_update[address]']);
  const removedPaymentMethods = error?.param === 'payment_method_types' && typeof error?.message === 'string' && error.message.includes('payment_method_types') && /no longer supported/i.test(error.message);
  return Object.freeze({...(removedPaymentMethods || error?.category === 'REMOVED_PAYMENT_METHOD_TYPES' ? {stripeCategory:'REMOVED_PAYMENT_METHOD_TYPES'} : {}),...(codes.has(error?.code)?{stripeCode:error.code}:{}),...(params.has(error?.param)?{stripeParam:error.param}:{}),...(error?.type==='invalid_request_error'?{stripeType:'invalid_request_error'}:{})});
}

function createStripeRestClient({ secretKey, live = false, fetchImpl = globalThis.fetch } = {}) {
  const validKey = live ? isLiveStripeKey(secretKey) : typeof secretKey === 'string' && secretKey.startsWith('sk_test_');
  if (!validKey || typeof fetchImpl !== 'function') throw new Error('stripe_credentials_required');
  async function request(method, path, data, idempotencyKey) {
    const url = new URL(path.replace(/^\//, ''), 'https://api.stripe.com/v1/');
    let body;
    if (method === 'GET' && data) for (const [key, value] of Object.entries(data)) url.searchParams.set(key, String(value));
    else if (data) body = new URLSearchParams(Object.entries(data).map(([key, value]) => [key, String(value)])).toString();
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        redirect: 'error',
        cache: 'no-store',
        headers: {
          authorization: `Bearer ${secretKey}`,
          ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {})
        },
        ...(body ? { body } : {})
      });
    } catch { throw new Error('stripe_request_unavailable'); }
    let payload;
    try { payload = await response.json(); } catch { throw new Error('stripe_response_invalid'); }
    if (!response.ok) {
      const error = new Error(`stripe_request_rejected_${response.status}`);
      error.stripeDiagnostic = safeStripeDiagnostic(payload?.error);
      throw error;
    }
    return payload;
  }
  let accountVerified = false;
  async function verifyAccount() {
    if (accountVerified) return;
    const account = await request('GET', '/account');
    if (account?.id !== STRIPE_ACCOUNT) throw Error('stripe_account_mismatch');
    accountVerified = true;
  }
  return Object.freeze({ request, verifyAccount });
}

function createSupabaseMembershipStore({ config, fetchImpl = globalThis.fetch } = {}) {
  if (!config || typeof fetchImpl !== 'function') throw new Error('sandbox_supabase_config_required');
  async function request(path, { method = 'GET', bearerToken, body, prefer } = {}) {
    const auth = path.startsWith('/auth/v1/')
      ? { apikey: config.supabaseAnonKey, authorization: `Bearer ${bearerToken}` }
      : { apikey: config.supabaseServiceRoleKey };
    let response;
    try {
      response = await fetchImpl(new URL(path.replace(/^\//, ''), `${config.supabaseOrigin}/`), {
        method, redirect: 'error', cache: 'no-store',
        headers: { ...auth, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...(prefer ? { prefer } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
    } catch { throw new Error('membership_store_unavailable'); }
    if (!response.ok) throw new Error(`membership_store_rejected_${response.status}`);
    if (response.status === 204 || prefer?.split(',').includes('return=minimal')) return null;
    try { return await response.json(); } catch { throw new Error('membership_store_response_invalid'); }
  }
  async function verifiedUser(token) {
    const user = await request('/auth/v1/user', { bearerToken: token });
    if (!isUuid(user?.id) || user.is_anonymous === true
      || (config.mode === 'live' && !(user.email_confirmed_at || user.confirmed_at))) {
      throw new Error('verified_member_required');
    }
    return user.id;
  }
  async function verifiedUserProfile(token) {
    const user = await request('/auth/v1/user', { bearerToken: token });
    if (!isUuid(user?.id) || user.is_anonymous === true || typeof user.email !== 'string') throw new Error('verified_member_required');
    return Object.freeze({
      id: user.id,
      email: user.email.trim().toLowerCase(),
      emailConfirmedAt: user.email_confirmed_at || user.confirmed_at || null
    });
  }
  async function isFriendsEligible(memberId) {
    const rows = await request(table('membership_friends_eligibility', `member_id=eq.${encodeURIComponent(memberId)}&revoked_at=is.null&select=member_id,approved_at&limit=2`));
    return Array.isArray(rows) && rows.length === 1 && rows[0]?.member_id === memberId && Number.isFinite(Date.parse(rows[0]?.approved_at));
  }
  async function acceptVipInvitation(memberId, tokenSha256) {
    const result = await request('/rest/v1/rpc/accept_membership_vip_invitation', {
      method: 'POST', body: { p_member_id: memberId, p_token_sha256: tokenSha256 }
    });
    return typeof result === 'string' ? result : result?.result || result?.[0]?.result || 'unavailable';
  }
  async function hasPlatformAdmin(memberId) {
    const rows = await request(table('membership_admin_roles', `member_id=eq.${encodeURIComponent(memberId)}&role_key=eq.platform_admin&revoked_at=is.null&select=member_id&limit=2`));
    return Array.isArray(rows) && rows.length === 1 && rows[0]?.member_id === memberId;
  }
  async function managePromotion(input) {
    const result = await request('/rest/v1/rpc/manage_membership_promotion', {
      method: 'POST', body: { p_action: input.action, p_actor: input.actorId, p_member_id: input.memberId || null,
        p_invitation_id: input.invitationId || null, p_token_sha256: input.tokenSha256 || null }
    });
    return Array.isArray(result) ? result[0] : result;
  }
  async function createAccessInvitation(input) {
    const result = await request('/rest/v1/rpc/create_membership_access_invitation', {
      method: 'POST', body: {
        p_actor: input.actorId, p_request_id: input.requestId,
        p_first_name: input.firstName, p_last_name: input.lastName,
        p_email: input.email, p_benefit_key: input.benefitKey
      }
    });
    return Array.isArray(result) ? result[0] : result;
  }
  async function finishAccessInvitationDelivery(input) {
    const result = await request('/rest/v1/rpc/finish_membership_access_invitation_delivery', {
      method: 'POST', body: {
        p_actor: input.actorId, p_invitation_id: input.invitationId,
        p_succeeded: input.succeeded
      }
    });
    return typeof result === 'string' ? result : result?.result || result?.[0]?.result || 'unavailable';
  }
  async function acceptAccessInvitation(input) {
    const result = await request('/rest/v1/rpc/accept_membership_access_invitation', {
      method: 'POST', body: {
        p_member_id: input.memberId, p_verified_email: input.email,
        p_invitation_id: input.invitationId
      }
    });
    return Array.isArray(result) ? result[0] : result;
  }
  const table = (name, query = '') => `/rest/v1/${name}${query ? `?${query}` : ''}`;
  async function getStripeCustomer(memberId) {
    const rows = await request(table('membership_provider_customers', `provider=eq.stripe&member_id=eq.${encodeURIComponent(memberId)}&select=provider_customer_id&limit=1`));
    return Array.isArray(rows) ? rows[0]?.provider_customer_id || null : null;
  }
  async function setStripeCustomer(memberId, customerId) {
    await request(table('membership_provider_customers'), {
      method: 'POST', body: { provider: 'stripe', member_id: memberId, provider_customer_id: customerId },
      prefer: 'resolution=ignore-duplicates,return=minimal'
    });
    const stored = await getStripeCustomer(memberId);
    if (stored !== customerId) throw new Error('stripe_customer_mapping_conflict');
  }
  async function findActiveEntitlement(memberId, nowMs = Date.now()) {
    const rows = await request(table('membership_entitlements', `member_id=eq.${encodeURIComponent(memberId)}&entitlement_key=eq.${ENTITLEMENT_KEY}&provider=in.(revenuecat,soulanova_vip)&select=member_id,entitlement_key,plan_key,provider,status,access_until,paid_through_until,provider_confirmed_grace,verified_at,provider_subscription_id,provider_product_id,underlying_store&order=access_until.desc&limit=30`));
    for (const row of Array.isArray(rows) ? rows : []) {
      const record = {
        memberId: row.member_id, entitlementKey: row.entitlement_key, planKey: row.plan_key,
        source: row.provider, status: row.status, accessUntil: row.access_until,
        paidThroughUntil: row.paid_through_until, providerConfirmedGrace: row.provider_confirmed_grace,
        verifiedAt: row.verified_at, verified: true,
        providerSubscriptionId: row.provider_subscription_id, providerProductId: row.provider_product_id,
        underlyingStore: row.underlying_store
      };
      if (evaluateEntitlement(record, memberId, nowMs).hasAccess) return record;
    }
    return null;
  }
  async function getCheckoutClaim(memberId, requestHash) {
    const rows = await request(table('membership_checkout_claims', `member_id=eq.${encodeURIComponent(memberId)}&request_key_sha256=eq.${encodeURIComponent(requestHash)}&select=member_id,request_key_sha256,plan_key,stripe_checkout_session_id,state,expires_at&limit=1`));
    return Array.isArray(rows) ? rows[0] || null : null;
  }
  async function claimCheckout({ memberId, requestHash, planKey }) {
    const rows = await request('/rest/v1/rpc/claim_membership_checkout', {
      method: 'POST', body: { p_member_id: memberId, p_request_key_sha256: requestHash, p_plan_key: planKey, p_lease_seconds: 120 }
    });
    return typeof rows === 'string' ? rows : rows?.result || rows?.[0]?.claim_state || 'unavailable';
  }
  async function setCheckoutSession(memberId, requestHash, session) {
    await request(table('membership_checkout_claims', `member_id=eq.${encodeURIComponent(memberId)}&request_key_sha256=eq.${encodeURIComponent(requestHash)}&state=eq.creating`), {
      method: 'PATCH', body: {
        state: 'open', stripe_checkout_session_id: session.id,
        expires_at: new Date((session.expires_at || Math.floor(Date.now() / 1000) + 1800) * 1000).toISOString(),
        lease_until: null
      }, prefer: 'return=minimal'
    });
  }
  async function failCheckout(memberId, requestHash) {
    await request(table('membership_checkout_claims', `member_id=eq.${encodeURIComponent(memberId)}&request_key_sha256=eq.${encodeURIComponent(requestHash)}&state=eq.creating`), {
      method: 'PATCH', body: { state: 'failed', lease_until: null, expires_at: new Date().toISOString() }, prefer: 'return=minimal'
    });
  }
  async function getStripeOwner(customerId) {
    const rows = await request(table('membership_provider_customers', `provider=eq.stripe&provider_customer_id=eq.${encodeURIComponent(customerId)}&select=member_id&limit=1`));
    if (!Array.isArray(rows)) throw Error('stripe_customer_lookup_invalid');
    return rows[0]?.member_id || null;
  }
  async function getEnabledPlan(priceId) {
    const rows = await request(table('membership_product_map', `provider=eq.stripe&provider_product_id=eq.${encodeURIComponent(priceId)}&enabled=eq.true&entitlement_key=eq.${ENTITLEMENT_KEY}&select=plan_key,provider_product_id&limit=1`));
    return Array.isArray(rows) ? rows[0] || null : null;
  }
  async function claimStripeEvent(eventId, payloadHash) {
    const rows = await request('/rest/v1/rpc/claim_membership_stripe_webhook_event', {
      method: 'POST', body: { p_event_id: eventId, p_payload_sha256: payloadHash, p_lease_seconds: 120 }
    });
    return rows === true || rows?.result === true || rows?.[0]?.claimed === true;
  }
  async function getStripeEventHash(eventId) {
    const rows = await request(table('membership_stripe_webhook_events', `provider_event_id=eq.${encodeURIComponent(eventId)}&select=payload_sha256,status,lease_until&limit=1`));
    return Array.isArray(rows) ? rows[0] || null : null;
  }
  async function finishStripeEvent(eventId, state, errorCode = null) {
    await request(table('membership_stripe_webhook_events', `provider_event_id=eq.${encodeURIComponent(eventId)}&status=eq.processing`), {
      method: 'PATCH', body: {
        status: state, lease_until: null, processed_at: state === 'processed' ? new Date().toISOString() : null,
        last_error_code: errorCode
      }, prefer: 'return=minimal'
    });
  }
  async function markCheckoutComplete(sessionId) {
    await request(table('membership_checkout_claims', `stripe_checkout_session_id=eq.${encodeURIComponent(sessionId)}&state=eq.open`), {
      method: 'PATCH', body: { state: 'complete', lease_until: null }, prefer: 'return=minimal'
    });
  }
  async function listEnabledProducts() {
    const rows = await request(table('membership_product_map', `enabled=eq.true&entitlement_key=eq.${ENTITLEMENT_KEY}&select=provider,provider_product_id,plan_key,entitlement_key`));
    const output = {};
    for (const row of Array.isArray(rows) ? rows : []) {
      output[`${row.provider}:${row.provider_product_id}`] = { planKey: row.plan_key, entitlementKey: row.entitlement_key, enabled: true };
    }
    return output;
  }
  async function appleReviewExpiry(memberId) {
    const rows = await request(table('membership_apple_review_accounts', `member_id=eq.${encodeURIComponent(memberId)}&select=member_id,expires_at&limit=2`));
    const flags = await request(table('membership_admin_member_flags', `member_id=eq.${encodeURIComponent(memberId)}&is_test_account=eq.true&select=member_id&limit=2`));
    return Array.isArray(rows) && rows.length === 1 && rows[0].member_id === memberId &&
      Array.isArray(flags) && flags.length === 1 && flags[0].member_id === memberId ? rows[0].expires_at : null;
  }
  async function completeAppleCheckout(record) {
    await request(table('membership_checkout_claims', `member_id=eq.${encodeURIComponent(record.memberId)}&plan_key=eq.${encodeURIComponent(record.planKey)}&checkout_source=eq.app_store&state=eq.open&created_at=lte.${encodeURIComponent(record.providerEventCreatedAt)}`), {
      method:'PATCH', body:{state:'complete',lease_until:null,updated_at:new Date().toISOString()},prefer:'return=minimal'
    });
  }
  async function claimRevenueCatEvent(eventId, payloadHash) {
    const rows = await request('/rest/v1/rpc/claim_membership_webhook_event', {
      method: 'POST', body: { p_provider: 'revenuecat', p_provider_event_id: eventId, p_payload_sha256: payloadHash, p_lease_seconds: 120 }
    });
    return rows === true || rows?.result === true || rows?.[0]?.claimed === true;
  }
  async function getRevenueCatEventHash(eventId) {
    const rows = await request(table('membership_webhook_events', `provider=eq.revenuecat&provider_event_id=eq.${encodeURIComponent(eventId)}&select=payload_sha256,status,lease_until&limit=1`));
    return Array.isArray(rows) ? rows[0] || null : null;
  }
  async function applyEntitlement(record) {
    const rows = await request('/rest/v1/rpc/apply_membership_entitlement_if_newer', {
      method: 'POST', body: {
        p_member_id: record.memberId, p_plan_key: record.planKey,
        p_provider_subscription_id: record.providerSubscriptionId,
        p_provider_product_id: record.providerProductId, p_underlying_store: record.underlyingStore,
        p_status: record.status, p_period_started_at: record.periodStartedAt,
        p_access_until: record.accessUntil, p_paid_through_until: record.paidThroughUntil,
        p_grace_period_started_at: record.gracePeriodStartedAt,
        p_provider_confirmed_grace: record.providerConfirmedGrace,
        p_cancel_at_period_end: record.cancelAtPeriodEnd,
        p_provider_event_created_at: record.providerEventCreatedAt,
        p_provider_event_id: record.providerEventId, p_verified_at: record.verifiedAt
      }
    });
    if (rows === true || rows?.result === true || rows?.[0]?.applied === true) return true;
    const existing = await request(table('membership_entitlements', `member_id=eq.${encodeURIComponent(record.memberId)}&provider=eq.revenuecat&provider_subscription_id=eq.${encodeURIComponent(record.providerSubscriptionId)}&entitlement_key=eq.${ENTITLEMENT_KEY}&select=member_id,provider_event_created_at&limit=1`));
    return Array.isArray(existing) && existing[0]?.member_id === record.memberId
      && Number.isFinite(Date.parse(existing[0]?.provider_event_created_at))
      && Date.parse(existing[0].provider_event_created_at) >= Date.parse(record.providerEventCreatedAt);
  }
  async function finishRevenueCatEvent(eventId, state = 'processed', errorCode = null) {
    await request(table('membership_webhook_events', `provider=eq.revenuecat&provider_event_id=eq.${encodeURIComponent(eventId)}&status=eq.processing`), {
      method: 'PATCH', body: {
        status: state, lease_until: null,
        processed_at: state === 'processed' ? new Date().toISOString() : null,
        last_error_code: errorCode
      }, prefer: 'return=minimal'
    });
  }
  return Object.freeze({
    verifiedUser, verifiedUserProfile, isFriendsEligible, acceptVipInvitation, hasPlatformAdmin, managePromotion,
    createAccessInvitation, finishAccessInvitationDelivery, acceptAccessInvitation, getStripeCustomer, setStripeCustomer, findActiveEntitlement,
    getCheckoutClaim, claimCheckout, setCheckoutSession, failCheckout,
    getStripeOwner, getEnabledPlan, claimStripeEvent, getStripeEventHash, finishStripeEvent,
    markCheckoutComplete, listEnabledProducts, appleReviewExpiry, completeAppleCheckout, claimRevenueCatEvent, getRevenueCatEventHash,
    applyEntitlement, finishRevenueCatEvent
  });
}

function createProviderClients(config, fetchImpl = globalThis.fetch) {
  const stripe = config.stripeSecretKey ? createStripeRestClient({ secretKey: config.stripeSecretKey, live: config.mode === 'live', fetchImpl }) : null;
  async function revenueCatRequest(path, { body, stripeReceipt = false } = {}) {
    if (stripeReceipt && !isRevenueCatStripeAppKey(config.revenueCatStripePublicApiKey)) throw Error('revenuecat_external_stripe_app_key_required');
    const url = new URL(path.replace(/^\//, ''), 'https://api.revenuecat.com/v1/');
    let response;
    try {
      response = await fetchImpl(url, {
        method: body ? 'POST' : 'GET', redirect: 'error', cache: 'no-store',
        headers: {
          authorization: `Bearer ${stripeReceipt ? config.revenueCatStripePublicApiKey : config.revenueCatSecretApiKey}`,
          ...(stripeReceipt ? { 'x-platform': 'stripe' } : {}),
          accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
    } catch { throw new Error('revenuecat_request_unavailable'); }
    if (!response.ok) throw new Error(`revenuecat_request_rejected_${response.status}`);
    try { return await response.json(); } catch { throw new Error('revenuecat_response_invalid'); }
  }
  return Object.freeze({
    stripe,
    revenueCatRequest,
    getRevenueCatSubscriber: appUserId => revenueCatRequest(`/subscribers/${encodeURIComponent(appUserId)}`)
  });
}

async function readBody(request) {
  const length = Number(request.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) throw Error('request_body_too_large');
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader(); const chunks = []; let size = 0;
  try {
    while (true) {
      const {value, done} = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw Error('request_body_too_large'); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  } finally { reader.releaseLock(); }
}

// Only fixed stage names and transport status are public; never provider bodies/errors.
function checkoutFailure(stage, error) {
  const allowed = ['claim','stripe_account','customer_lookup','customer_create','customer_mapping','customer_verify','price_validation','plan_mapping','duplicate_check','friends_eligibility','friends_coupon_validation','session_create','session_save'];
  const safeStage = allowed.includes(stage) ? stage : 'unknown';
  const match = /^(membership_store|stripe_request)_rejected_([45][0-9]{2})$/.exec(error?.message || '');
  return noStore(503, {version:1,error:{code:'CHECKOUT_UNAVAILABLE',message:'Checkout could not be started.',stage:safeStage,...(match ? {upstreamStatus:Number(match[2])} : {}),...safeStripeDiagnostic({code:error?.stripeDiagnostic?.stripeCode,param:error?.stripeDiagnostic?.stripeParam,type:error?.stripeDiagnostic?.stripeType,category:error?.stripeDiagnostic?.stripeCategory})}});
}

function createCheckoutHandler({ config, store, stripe, getRevenueCatSubscriber, now = () => Date.now() } = {}) {
  const live = config?.mode === 'live';
  return async request => {
    if (!config || !store || !stripe) return noStore(503, { version: 1, error: { code: 'CHECKOUT_UNAVAILABLE', message: 'Checkout is not configured.' } });
    if (!['GET', 'POST'].includes(request.method)) return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use GET for membership status or POST to start checkout.', { allow: 'GET, POST' });
    const token = readBearerToken(request.headers.get('authorization'));
    if (!token) return errorResponse(401, 'AUTH_REQUIRED', 'Sign in before starting a membership.');
    let memberId;
    try { memberId = await store.verifiedUser(token); }
    catch { return errorResponse(401, 'INVALID_SESSION', 'The member session could not be verified.'); }
    if (request.method === 'GET') {
      try {
        const [active, eligible, stripeCustomer] = await Promise.all([
          store.findActiveEntitlement(memberId, now()),
          config.stripeFriendsCouponId ? store.isFriendsEligible(memberId) : false,
          live ? store.getStripeCustomer(memberId) : null
        ]);
        const friendsRate = eligible === true;
        const plans = PLAN_KEYS.map(key => ({
          key,
          interval: PLAN_PRICES[key].interval,
          amountCents: PLAN_PRICES[key].amount - (friendsRate ? friendsDiscount(PLAN_PRICES[key].amount) : 0)
        }));
        return noStore(200, { version: 1, active: !!active, offer: friendsRate ? 'friends_30' : 'standard', plans,
          ...(live ? {billingProvider:active?.underlyingStore || null,canManageWebBilling:!!stripeCustomer} : {}) });
      } catch {
        return errorResponse(503, 'ENTITLEMENT_UNAVAILABLE', 'Membership status is temporarily unavailable.');
      }
    }
    let body;
    try { body = JSON.parse((await readBody(request)).toString('utf8')); }
    catch { return errorResponse(400, 'INVALID_REQUEST', 'A valid JSON request is required.'); }
    if (!body || Array.isArray(body) || typeof body !== 'object'
      || Object.keys(body).some(key => !['planKey', 'requestId', 'offer'].includes(key))
      || !PLAN_KEYS.includes(body.planKey)
      || (body.offer !== undefined && body.offer !== 'friends_30')
      || typeof body.requestId !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(body.requestId)) {
      return errorResponse(400, 'INVALID_REQUEST', 'Choose a membership plan and provide an idempotency request ID.');
    }
    const offer = body.offer || 'standard';
    const requestHash = createHash('sha256').update(`${memberId}:${body.planKey}:${offer}:${body.requestId}`).digest('hex');
    let active;
    try { active = await store.findActiveEntitlement(memberId, now()); }
    catch { return errorResponse(503, 'ENTITLEMENT_UNAVAILABLE', 'Membership status is temporarily unavailable.'); }
    if (active) return errorResponse(409, 'ALREADY_SUBSCRIBED', 'This account already has an active all-access membership.');
    if (live && config.revenueCatAppleAppId) {
      // A newly completed Apple subscription may precede its signed callback.
      // Check the provider before opening a second paid checkout on the web.
      try {
        const {subscriber} = await getRevenueCatSubscriber(memberId);
        if (!subscriber || subscriber.original_app_user_id !== memberId ||
          (Array.isArray(subscriber.aliases) && subscriber.aliases.some(id=>id!==memberId))) {
          return errorResponse(409, 'DUPLICATE_SUBSCRIPTION', 'Membership ownership needs to be verified. Contact support.');
        }
        const appleActive = Object.values(subscriber.subscriptions || {}).some(subscription=>
          mapRevenueCatStore(subscription?.store) === 'app_store' && subscription.is_sandbox === false &&
          !subscription.refunded_at && Math.max(Date.parse(subscription.expires_date || '') || 0,
            Date.parse(subscription.grace_period_expires_date || '') || 0) > now());
        if (appleActive) return errorResponse(409, 'ALREADY_SUBSCRIBED', 'An Apple subscription is already linked to this account.');
      } catch { return errorResponse(503, 'ENTITLEMENT_UNAVAILABLE', 'Membership status is temporarily unavailable.'); }
    }
    if (offer === 'friends_30') {
      if (typeof store.isFriendsEligible !== 'function' || !config.stripeFriendsCouponId) {
        return errorResponse(503, 'FRIENDS_OFFER_UNAVAILABLE', 'The Friends & Family offer is temporarily unavailable.');
      }
      try {
        if (await store.isFriendsEligible(memberId) !== true) {
          return errorResponse(403, 'FRIENDS_OFFER_NOT_AVAILABLE', 'This invitation-only offer is not available for this account.');
        }
      } catch {
        return errorResponse(503, 'ENTITLEMENT_UNAVAILABLE', 'Membership status is temporarily unavailable.');
      }
    }
    let claim;
    try { claim = await store.claimCheckout({ memberId, requestHash, planKey: body.planKey }); }
    catch (error) { return checkoutFailure('claim', error); }
    if (claim === 'open') {
      try {
        const existing = await store.getCheckoutClaim(memberId, requestHash);
        if (existing?.request_key_sha256 === requestHash && existing.stripe_checkout_session_id) {
          const session = await stripe.request('GET', `/checkout/sessions/${encodeURIComponent(existing.stripe_checkout_session_id)}`);
          if (session.status === 'open' && stripeModeMatches(session, live) && typeof session.url === 'string' && session.expires_at * 1000 > now()) {
            return noStore(200, { version: 1, checkoutUrl: session.url, expiresAt: new Date(session.expires_at * 1000).toISOString(), reused: true });
          }
        }
      } catch { return errorResponse(503, 'CHECKOUT_UNAVAILABLE', 'Checkout could not be resumed.'); }
      return errorResponse(409, 'CHECKOUT_ALREADY_OPEN', 'A checkout is already open for this account.');
    }
    if (claim !== 'claimed') return errorResponse(409, 'CHECKOUT_ALREADY_OPEN', 'Another checkout attempt is already active for this account.');
    let customerId;
    let checkoutStage = 'stripe_account';
    try {
      if (stripe.verifyAccount) await stripe.verifyAccount();
      checkoutStage = 'customer_lookup';
      customerId = await store.getStripeCustomer(memberId);
      if (!customerId) {
        checkoutStage = 'customer_create';
        const customer = await stripe.request('POST', '/customers', {
          'metadata[soulanova_auth_uuid]': memberId
        }, `soulanova-customer-${memberId}`);
        if (typeof customer.id !== 'string' || !customer.id.startsWith('cus_')) throw new Error('stripe_customer_invalid');
        checkoutStage = 'customer_mapping';
        await store.setStripeCustomer(memberId, customer.id);
        customerId = await store.getStripeCustomer(memberId);
        if (customerId !== customer.id) throw new Error('stripe_customer_mapping_conflict');
      }
      checkoutStage = 'customer_verify';
      const mappedCustomer = await stripe.request('GET', `/customers/${encodeURIComponent(customerId)}`);
      if (mappedCustomer?.id !== customerId || mappedCustomer.deleted === true
        || mappedCustomer.metadata?.soulanova_auth_uuid !== memberId) throw Error('stripe_customer_identity_mismatch');
      checkoutStage = 'price_validation';
      const priceId = config.stripePriceIds[body.planKey];
      const price = await stripe.request('GET', `/prices/${encodeURIComponent(priceId)}`);
      if (price.id !== priceId || !assertApprovedStripePrice(price, body.planKey, live)) throw new Error('stripe_price_mismatch');
      checkoutStage = 'plan_mapping';
      const plan = await store.getEnabledPlan(priceId);
      if (!plan || plan.plan_key !== body.planKey) throw new Error('membership_price_not_enabled');
      checkoutStage = 'duplicate_check';
      const [subscriptions, sessions] = await Promise.all([
        stripe.request('GET', '/subscriptions', { customer: customerId, status: 'all', limit: 100 }),
        stripe.request('GET', '/checkout/sessions', { customer: customerId, status: 'open', limit: 100 })
      ]);
      const activeStatuses = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete']);
      if ((subscriptions.data || []).some(item => activeStatuses.has(item.status))) throw new Error('duplicate_stripe_subscription');
      if ((sessions.data || []).some(item => item.mode === 'subscription' && item.status === 'open')) throw new Error('stripe_checkout_already_open');
      const fields = {
        mode: 'subscription', customer: customerId, client_reference_id: memberId,
        integration_identifier: 'soulanova-web-membership-pmrdqvte',
        'line_items[0][price]': priceId, 'line_items[0][quantity]': 1,
        success_url: live ? `${config.appOrigin}/app?membership=success#all-access`
          : `${config.appOrigin}/membership-development/?membership=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: live ? `${config.appOrigin}/app?membership=cancelled#all-access`
          : `${config.appOrigin}/membership-development/?membership=cancelled`,
        'metadata[soulanova_auth_uuid]': memberId,
        'metadata[soulanova_plan_key]': body.planKey,
        'subscription_data[metadata][soulanova_auth_uuid]': memberId,
        'subscription_data[metadata][soulanova_plan_key]': body.planKey,
        // Stripe 2026-09-30.endive removed payment_method_types; use Dashboard methods.
      };
      if (offer !== 'friends_30') fields.allow_promotion_codes = false;
      if (offer === 'friends_30') {
        checkoutStage = 'friends_eligibility';
        if (await store.isFriendsEligible(memberId) !== true) throw new Error('friends_not_eligible');
        checkoutStage = 'friends_coupon_validation';
        const coupon = await stripe.request('GET', `/coupons/${encodeURIComponent(config.stripeFriendsCouponId)}`);
        const productId = typeof price.product === 'string' ? price.product : price.product?.id;
        const discount = validateFriendsCheckout({
          planKey: body.planKey, priceId, priceIds: config.stripePriceIds, couponId: config.stripeFriendsCouponId,
          coupon, productId, eligible: true, livemode: live
        });
        Object.assign(fields, discount, {
          'metadata[soulanova_offer]': 'friends_30',
          'subscription_data[metadata][soulanova_offer]': 'friends_30'
        });
      }
      if (config.stripeAutomaticTaxEnabled === true) fields['automatic_tax[enabled]'] = 'true';
      const idempotency = `soulanova-checkout-${createHash('sha256').update(`${memberId}:${body.planKey}:${requestHash}`).digest('hex')}`;
      checkoutStage = 'session_create';
      const session = await stripe.request('POST', '/checkout/sessions', fields, idempotency);
      if (!stripeModeMatches(session, live) || typeof session.id !== 'string' || !session.id.startsWith(live ? 'cs_live_' : 'cs_test_')
        || typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/')) throw new Error('stripe_checkout_response_invalid');
      checkoutStage = 'session_save';
      await store.setCheckoutSession(memberId, requestHash, session);
      return noStore(201, { version: 1, checkoutUrl: session.url, expiresAt: new Date(session.expires_at * 1000).toISOString(), reused: false });
    } catch (error) {
      try { await store.failCheckout(memberId, requestHash); } catch { /* preserve the original fail-closed result */ }
      if (['duplicate_stripe_subscription', 'stripe_checkout_already_open'].includes(error.message)) {
        return errorResponse(409, 'DUPLICATE_SUBSCRIPTION', 'This account already has a subscription or open checkout. Contact support if this seems incorrect.');
      }
      if (error.message === 'friends_not_eligible') return errorResponse(403, 'FRIENDS_OFFER_NOT_AVAILABLE', 'This invitation-only offer is not available for this account.');
      if (error.message === 'friends_offer_not_configured' || error.message === 'friends_coupon_not_configured'
        || error.message === 'friends_coupon_not_eligible' || error.message === 'invalid_plan') {
        return errorResponse(503, 'FRIENDS_OFFER_UNAVAILABLE', 'The Friends offer is temporarily unavailable.');
      }
      if (error.message === 'membership_price_not_enabled' || error.message === 'stripe_price_mismatch') {
        return errorResponse(503, 'PLAN_NOT_CONFIGURED', 'The requested membership plan is not configured.');
      }
      return checkoutFailure(checkoutStage, error);
    }
  };
}

function createVipAcceptanceHandler({ config, store, now = () => Date.now() } = {}) {
  return async request => {
    if (!config || !store || typeof store.acceptVipInvitation !== 'function') return noStore(503, { version: 1, error: { code: 'VIP_UNAVAILABLE', message: 'VIP acceptance is temporarily unavailable.' } });
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST to accept a VIP invitation.', { allow: 'POST' });
    const token = readBearerToken(request.headers.get('authorization'));
    if (!token) return errorResponse(401, 'AUTH_REQUIRED', 'Sign in before accepting an invitation.');
    let memberId;
    try { memberId = await store.verifiedUser(token); } catch { return errorResponse(401, 'INVALID_SESSION', 'The member session could not be verified.'); }
    let body;
    try { body = JSON.parse((await readBody(request)).toString('utf8')); } catch { return errorResponse(400, 'INVALID_REQUEST', 'A valid invitation request is required.'); }
    const invitationToken = body?.invitationToken;
    if (!body || Array.isArray(body) || typeof body !== 'object'
      || Object.keys(body).length !== 1 || typeof invitationToken !== 'string'
      || !/^[A-Za-z0-9_-]{32,128}$/.test(invitationToken)) {
      return errorResponse(400, 'INVALID_REQUEST', 'Provide a valid invitation token.');
    }
    const tokenSha256 = createHash('sha256').update(invitationToken).digest('hex');
    let result;
    try { result = await store.acceptVipInvitation(memberId, tokenSha256); }
    catch { return noStore(503, { version: 1, error: { code: 'VIP_UNAVAILABLE', message: 'VIP acceptance is temporarily unavailable.' } }); }
    if (result === 'accepted' || result === 'already_active') {
      return noStore(200, { version: 1, entitlementKey: ENTITLEMENT_KEY, source: 'soulanova_vip', state: 'active' });
    }
    if (result === 'expired' || result === 'revoked') return errorResponse(410, 'VIP_INVITATION_EXPIRED', 'This invitation is no longer available.');
    if (result === 'invalid' || result === 'member_mismatch') return errorResponse(404, 'VIP_INVITATION_INVALID', 'This invitation is not available for this account.');
    return noStore(503, { version: 1, error: { code: 'VIP_UNAVAILABLE', message: 'VIP acceptance is temporarily unavailable.' } });
  };
}

function createPromotionAdminHandler({ config, store } = {}) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return async request => {
    if (!config || !store || typeof store.hasPlatformAdmin !== 'function' || typeof store.managePromotion !== 'function') return noStore(503, { version: 1, error: { code: 'PROMOTION_ADMIN_UNAVAILABLE' } });
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST to manage membership invitations.', { allow: 'POST' });
    const bearer = readBearerToken(request.headers.get('authorization'));
    if (!bearer) return errorResponse(401, 'AUTH_REQUIRED', 'A verified platform administrator session is required.');
    let actorId;
    try { actorId = await store.verifiedUser(bearer); } catch { return errorResponse(401, 'INVALID_SESSION', 'The administrator session could not be verified.'); }
    let body;
    try { body = JSON.parse((await readBody(request)).toString('utf8')); } catch { return errorResponse(400, 'INVALID_REQUEST', 'A valid promotion action is required.'); }
    const actions = new Set(['friends_approve', 'friends_revoke', 'vip_invite', 'vip_revoke']);
    if (!body || Array.isArray(body) || typeof body !== 'object' || !actions.has(body.action)
      || (body.action === 'vip_revoke'
        ? Object.keys(body).sort().join(',') !== 'action,invitationId' || !uuid.test(body.invitationId || '')
        : Object.keys(body).sort().join(',') !== 'action,memberId' || !uuid.test(body.memberId || ''))) {
      return errorResponse(400, 'INVALID_REQUEST', 'The promotion action is incomplete.');
    }
    let admin = false;
    try { admin = await store.hasPlatformAdmin(actorId) === true; }
    catch { return noStore(503, { version: 1, error: { code: 'PROMOTION_ADMIN_UNAVAILABLE' } }); }
    if (!admin) return errorResponse(403, 'ADMIN_REQUIRED', 'Platform administrator access is required.');
    const token = body.action === 'vip_invite' ? randomBytes(32).toString('base64url') : null;
    let result;
    try {
      result = await store.managePromotion({ action: body.action, actorId, memberId: body.memberId,
        invitationId: body.invitationId, tokenSha256: token ? createHash('sha256').update(token).digest('hex') : null });
    } catch { return noStore(503, { version: 1, error: { code: 'PROMOTION_ADMIN_UNAVAILABLE' } }); }
    if (result?.result === 'unauthorized') return errorResponse(403, 'ADMIN_REQUIRED', 'Platform administrator access is required.');
    if (result?.result === 'not_found') return errorResponse(404, 'PROMOTION_NOT_FOUND', 'The invitation or eligibility record was not found.');
    if (result?.result === 'conflict') return errorResponse(409, 'PROMOTION_CONFLICT', 'This account already has a pending or active VIP invitation.');
    if (result?.result !== 'ok' || (body.action === 'vip_invite' && !uuid.test(result.invitation_id || ''))) return noStore(503, { version: 1, error: { code: 'PROMOTION_ADMIN_UNAVAILABLE' } });
    return noStore(200, { version: 1, action: body.action, ...(result.invitation_id ? { invitationId: result.invitation_id } : {}), ...(token ? { invitationToken: token } : {}) });
  };
}

const MEMBERSHIP_INVITATION_BENEFITS = Object.freeze({
  vip_six_months: 'VIP',
  friends_30: 'Friends'
});

function invitationOrigin(request, config) {
  const raw = request.headers.get('origin');
  if (typeof raw !== 'string') return null;
  try {
    const origin = new URL(raw);
    if (origin.origin !== raw || origin.protocol !== 'https:' || origin.username || origin.password
      || origin.port || origin.search || origin.hash || !config?.appOrigin
      || origin.origin !== config.appOrigin) return null;
    // Invitation callbacks must match the single configured Development
    // Preview origin. Supabase Auth's redirect allowlist remains an independent check.
    return origin.origin;
  } catch { return null; }
}

function isInvitationName(value) {
  if (typeof value !== 'string') return false;
  const name = value.trim();
  return name.length >= 1 && name.length <= 80
    && /^[\p{L}\p{M}][\p{L}\p{M}'’ .,-]*$/u.test(name);
}

function createMembershipInvitationAdminHandler({ config, store, fetchImpl = globalThis.fetch } = {}) {
  const uuid = UUID_RE;
  return async request => {
    if (!config || !store || typeof store.verifiedUserProfile !== 'function'
      || typeof store.hasPlatformAdmin !== 'function' || typeof store.createAccessInvitation !== 'function'
      || typeof store.finishAccessInvitationDelivery !== 'function' || typeof fetchImpl !== 'function') {
      return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } });
    }
    if (!['GET', 'POST'].includes(request.method)) return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use GET to check administrator access or POST to email an invitation.', { allow: 'GET, POST' });
    const bearer = readBearerToken(request.headers.get('authorization'));
    if (!bearer) return errorResponse(401, 'AUTH_REQUIRED', 'Sign in with a platform administrator account.');
    let actor;
    try { actor = await store.verifiedUserProfile(bearer); }
    catch { return errorResponse(401, 'INVALID_SESSION', 'The administrator session could not be verified.'); }
    if (!actor.emailConfirmedAt) return errorResponse(403, 'EMAIL_CONFIRMATION_REQUIRED', 'Confirm the administrator email address before continuing.');
    let admin = false;
    try { admin = await store.hasPlatformAdmin(actor.id) === true; }
    catch { return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } }); }
    if (request.method === 'GET') return noStore(200, { version: 1, isPlatformAdmin: admin });
    if (!admin) return errorResponse(403, 'ADMIN_REQUIRED', 'Platform administrator access is required.');
    const origin = invitationOrigin(request, config);
    if (!origin || config.mode !== 'sandbox' || config.supabaseOrigin !== `https://${DEVELOPMENT_PROJECT_REF}.supabase.co`) {
      return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } });
    }
    let body;
    try { body = JSON.parse((await readBody(request)).toString('utf8')); }
    catch { return errorResponse(400, 'INVALID_REQUEST', 'A complete invitation is required.'); }
    if (!body || Array.isArray(body) || typeof body !== 'object'
      || Object.keys(body).sort().join(',') !== 'benefit,email,firstName,lastName,requestId'
      || !uuid.test(body.requestId || '') || !['vip_six_months', 'friends_30'].includes(body.benefit)
      || typeof body.firstName !== 'string' || !isInvitationName(body.firstName)
      || typeof body.lastName !== 'string' || !isInvitationName(body.lastName)
      || typeof body.email !== 'string' || body.email.trim().length > 254
      || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(body.email.trim())) {
      return errorResponse(400, 'INVALID_REQUEST', 'Enter a first name, last name, valid email and membership offer.');
    }
    const invite = {
      actorId: actor.id, requestId: body.requestId,
      firstName: body.firstName.trim(), lastName: body.lastName.trim(),
      email: body.email.trim().toLowerCase(), benefitKey: body.benefit
    };
    let row;
    try { row = await store.createAccessInvitation(invite); }
    catch { return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } }); }
    if (row?.delivery_action === 'unauthorized') return errorResponse(403, 'ADMIN_REQUIRED', 'Platform administrator access is required.');
    if (row?.delivery_action === 'invalid') return errorResponse(400, 'INVALID_REQUEST', 'The invitation details are not valid.');
    if (row?.delivery_action === 'request_conflict') return errorResponse(409, 'INVITATION_REQUEST_CONFLICT', 'This invitation request ID was already used for different details.');
    if (!row || !uuid.test(row.invitation_id || '') || !['send', 'sent', 'in_progress', 'conflict'].includes(row.delivery_action)) {
      return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } });
    }
    if (row.delivery_action === 'conflict') return errorResponse(409, 'INVITATION_ALREADY_PENDING', 'An invitation is already pending for this email address.');
    if (row.delivery_action === 'sent') return noStore(200, { version: 1, benefit: row.benefit_key, emailStatus: 'sent', alreadySent: true });
    if (row.delivery_action === 'in_progress') return errorResponse(409, 'INVITATION_EMAIL_PENDING', 'The invitation email is being sent. Check the invitation status shortly.');
    const redirect = new URL('/membership-development/', origin);
    redirect.searchParams.set('invitation', row.invitation_id);
    let emailSent = false;
    try {
      const endpoint = new URL('/auth/v1/otp', config.supabaseOrigin);
      endpoint.searchParams.set('redirect_to', redirect.toString());
      const response = await fetchImpl(endpoint, {
        method: 'POST', redirect: 'error', cache: 'no-store',
        headers: { apikey: config.supabaseAnonKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          email: invite.email, create_user: true,
          data: {
            first_name: invite.firstName, last_name: invite.lastName,
            soulanova_membership_invitation_id: row.invitation_id,
            soulanova_membership_offer: invite.benefitKey
          }
        })
      });
      emailSent = response.ok;
    } catch { emailSent = false; }
    let deliveryResult;
    try { deliveryResult = await store.finishAccessInvitationDelivery({ actorId: actor.id, invitationId: row.invitation_id, succeeded: emailSent }); }
    catch { return noStore(503, { version: 1, error: { code: 'INVITATION_DELIVERY_STATUS_UNAVAILABLE' } }); }
    if (deliveryResult !== 'updated') return noStore(503, { version: 1, error: { code: 'INVITATION_DELIVERY_STATUS_UNAVAILABLE' } });
    if (!emailSent) return errorResponse(503, 'INVITATION_EMAIL_UNAVAILABLE', 'The invitation was saved but the email could not be confirmed. Retry this invitation using the same form.');
    return noStore(200, { version: 1, benefit: row.benefit_key, emailStatus: 'sent' });
  };
}

function createMembershipInvitationAcceptanceHandler({ config, store } = {}) {
  return async request => {
    if (!config || !store || typeof store.verifiedUserProfile !== 'function'
      || typeof store.acceptAccessInvitation !== 'function') return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } });
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST to accept an invitation.', { allow: 'POST' });
    const bearer = readBearerToken(request.headers.get('authorization'));
    if (!bearer) return errorResponse(401, 'AUTH_REQUIRED', 'Sign in from the invitation email to continue.');
    let member;
    try { member = await store.verifiedUserProfile(bearer); }
    catch { return errorResponse(401, 'INVALID_SESSION', 'The member session could not be verified.'); }
    if (!member.emailConfirmedAt) return errorResponse(403, 'EMAIL_CONFIRMATION_REQUIRED', 'Confirm the invited email address before accepting.');
    let body;
    try { body = JSON.parse((await readBody(request)).toString('utf8')); }
    catch { return errorResponse(400, 'INVALID_REQUEST', 'A valid invitation is required.'); }
    if (!body || Array.isArray(body) || typeof body !== 'object'
      || Object.keys(body).join(',') !== 'invitationId' || !UUID_RE.test(body.invitationId || '')) {
      return errorResponse(400, 'INVALID_REQUEST', 'A valid invitation is required.');
    }
    let result;
    try { result = await store.acceptAccessInvitation({ memberId: member.id, email: member.email, invitationId: body.invitationId }); }
    catch { return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } }); }
    const state = typeof result === 'string' ? result : result?.result;
    const benefit = typeof result === 'object' ? result?.benefit_key : null;
    const success = state === 'accepted' || state === 'already_accepted';
    if (success) {
      return noStore(200, { version: 1, state, benefit, benefitLabel: MEMBERSHIP_INVITATION_BENEFITS[benefit] || null });
    }
    if (state === 'expired' || state === 'revoked') return errorResponse(410, 'INVITATION_EXPIRED', 'This invitation has expired or was withdrawn.');
    if (state === 'email_mismatch' || state === 'invalid') return errorResponse(404, 'INVITATION_INVALID', 'This invitation is not available for this account.');
    if (state === 'member_has_access') return errorResponse(409, 'INVITATION_BENEFIT_ALREADY_USED', 'This account already has this active membership benefit.');
    return noStore(503, { version: 1, error: { code: 'INVITATION_UNAVAILABLE' } });
  };
}

// The Development and checkout-rehearsal projects share one Stripe test account.
// A signed event for a customer without a mapping in this project belongs outside
// its membership ledger. Local checkout creates and verifies the customer mapping
// before creating a subscription session. A lookup failure or mapping race retries.
async function acknowledgeUnownedStripeCustomer({store, event, payloadHash}) {
  const customer = event.data?.object?.customer;
  if (event.livemode !== false || typeof customer !== 'string' || !/^cus_[A-Za-z0-9]+$/.test(customer)) return null;
  if (await store.getStripeOwner(customer) !== null) return null;
  const prior = await store.getStripeEventHash(event.id);
  if (prior?.status === 'processed' || prior?.status === 'rejected') return noStore(200, {received:true, duplicate:true});
  // Historical attempts used the complete signed body. Reuse their existing
  // digest only to close an authenticated, unowned event; never grant access.
  const claimHash = prior?.payload_sha256 ?? payloadHash;
  if (!/^[a-f0-9]{64}$/.test(claimHash) || !(await store.claimStripeEvent(event.id, claimHash))) {
    return noStore(503, {received:false});
  }
  try {
    if (await store.getStripeOwner(customer) !== null) {
      await store.finishStripeEvent(event.id, 'retryable', 'customer_mapping_changed');
      return noStore(503, {received:false});
    }
    await store.finishStripeEvent(event.id, 'rejected', 'customer_outside_sandbox');
    if ((await store.getStripeEventHash(event.id))?.status !== 'rejected') return noStore(503, {received:false});
    return noStore(200, {received:true, ignored:true});
  } catch {
    try { await store.finishStripeEvent(event.id, 'retryable', 'sandbox_routing_failed'); } catch { /* retain retry */ }
    return noStore(503, {received:false});
  }
}

function stripeEventDigest(event) {
  // Stripe changes this delivery counter between attempts for the same event.
  const { pending_webhooks, ...payload } = event;
  const canonical = JSON.stringify(payload, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
  return createHash('sha256').update(canonical).digest('hex');
}

function createStripeCheckoutWebhookHandler({ config, store, stripe, revenueCatRequest, now = () => Date.now() } = {}) {
  const live = config?.mode === 'live';
  const serverNotifications = config?.revenueCatStripeImportMode === 'server_notifications';
  const serverNotificationsReady = serverNotifications && config.revenueCatServerNotificationsConfigured === true
    && config.revenueCatMetadataKey === 'soulanova_auth_uuid' && config.revenueCatPurchaseRecognition === 'paid_invoice';
  return async request => {
    if (!config || !store || !stripe || (serverNotifications ? !serverNotificationsReady : typeof revenueCatRequest !== 'function')) return noStore(503, { received: false });
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST for provider notifications.', { allow: 'POST' });
    let rawBody;
    try { rawBody = await readBody(request); } catch { return errorResponse(413, 'INVALID_REQUEST', 'Webhook payload is too large.'); }
    if (!verifyStripeSignature(rawBody, request.headers.get('stripe-signature'), config.stripeWebhookSecret, Math.floor(now() / 1000))) {
      return errorResponse(400, 'INVALID_PROVIDER_SIGNATURE', 'The provider signature is invalid.');
    }
    let event;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return errorResponse(400, 'INVALID_PROVIDER_EVENT', 'The provider notification is malformed.'); }
    if (!stripeModeMatches(event, live)) return errorResponse(400, live ? 'TEST_EVENT_FORBIDDEN' : 'LIVE_EVENT_FORBIDDEN', 'The Stripe event belongs to a different environment.');
    if (typeof event?.id !== 'string' || !event.id.startsWith('evt_') || !SUPPORTED_STRIPE_PURCHASE_EVENTS.has(event.type)) {
      return noStore(200, { received: true, ignored: true });
    }
    const payloadHash = stripeEventDigest(event);
    try {
      const foreign = await acknowledgeUnownedStripeCustomer({store, event, payloadHash});
      if (foreign) return foreign;
      if (!(await store.claimStripeEvent(event.id, payloadHash))) {
        const previous = await store.getStripeEventHash(event.id);
        if (!previous) return noStore(503, { received: false });
        const previousHash = previous.payload_sha256;
        const matchesLegacyHash = previousHash === createHash('sha256').update(rawBody).digest('hex');
        if (previousHash !== payloadHash && !matchesLegacyHash) {
          return errorResponse(400, 'EVENT_BODY_MISMATCH', 'The event ID was already received with different content.');
        }
        if (previous.status === 'processed' || previous.status === 'rejected') return noStore(200, { received: true, duplicate: true });
        // Existing rows may still have the original signed-body digest.
        if (previousHash === payloadHash || !(await store.claimStripeEvent(event.id, previousHash))) return noStore(503, { received: false });
      }
    } catch { return noStore(503, { received: false }); }
    try {
      const object = event.data?.object;
      const checkout = event.type.startsWith('checkout.session.');
      if (checkout && (object?.mode !== 'subscription' || object?.payment_status !== 'paid'
        || typeof object.subscription !== 'string' || typeof object.customer !== 'string')) {
        await store.finishStripeEvent(event.id, 'rejected', 'checkout_not_paid_or_subscription_missing');
        return noStore(200, { received: true, ignored: true });
      }
      const subscriptionId = checkout ? object.subscription : event.type.startsWith('customer.subscription.')
        ? object?.id : object?.subscription || object?.parent?.subscription_details?.subscription;
      if (typeof subscriptionId !== 'string' || !subscriptionId.startsWith('sub_') || typeof object?.customer !== 'string') throw new Error('stripe_subscription_identity_missing');
      if (live) await stripe.verifyAccount();
      const subscription = await stripe.request('GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
      if (!stripeModeMatches(subscription, live)) throw Error('stripe_subscription_mode_mismatch');
      const memberId = await store.getStripeOwner(object.customer);
      if (!isUuid(memberId) || subscription.customer !== object.customer
        || (checkout && (memberId !== object.client_reference_id || memberId !== object.metadata?.soulanova_auth_uuid))
        || (!checkout && memberId !== subscription.metadata?.soulanova_auth_uuid)) throw new Error('stripe_customer_identity_mismatch');
      if (subscription.trial_end || subscription.status === 'trialing') throw new Error('stripe_trial_forbidden');
      if (checkout && subscription.status !== 'active') throw new Error('stripe_subscription_not_paid_active');
      const item = subscription.items?.data?.length === 1 ? subscription.items.data[0] : null;
      const priceId = item?.price?.id;
      const plan = priceId ? await store.getEnabledPlan(priceId) : null;
      const expectedPlan = checkout ? object.metadata?.soulanova_plan_key : plan?.plan_key;
      if (!plan || plan.plan_key !== expectedPlan || !PLAN_KEYS.includes(expectedPlan) || !stripeModeMatches(item.price, live) || (live && priceId !== config.stripePriceIds[expectedPlan])) throw new Error('stripe_subscription_product_mismatch');
      if (checkout) {
        const invoiceId = typeof subscription.latest_invoice === 'string' ? subscription.latest_invoice : subscription.latest_invoice?.id;
        if (!invoiceId) throw new Error('stripe_invoice_missing');
        const invoice = await stripe.request('GET', `/invoices/${encodeURIComponent(invoiceId)}`);
        const baseAmount = PLAN_PRICES[expectedPlan].amount;
        const checkoutOffer = object.metadata?.soulanova_offer ?? null;
        if (checkoutOffer !== (subscription.metadata?.soulanova_offer ?? null)
          || !stripeModeMatches(invoice, live)
          || (live && invoice.customer !== subscription.customer)
          || !paidStripeInvoiceMatchesOffer(invoice, baseAmount, checkoutOffer)
          || (checkoutOffer === 'friends_30' && object.total_details?.amount_discount !== friendsDiscount(baseAmount))) {
          throw new Error('stripe_checkout_invoice_mismatch');
        }
      }
      // This registers a verified Stripe subscription with RevenueCat; it does
      // not write or directly grant a Soulanova entitlement.
      if (!serverNotifications) {
        await revenueCatRequest('/receipts', {
          stripeReceipt: true,
          body: { app_user_id: memberId, fetch_token: subscription.id }
        });
      }
      // In S2S mode Stripe delivers independently to RevenueCat's own endpoint.
      // This acknowledgment never proves that RevenueCat received/activated it.
      if (checkout) await store.markCheckoutComplete(object.id);
      await store.finishStripeEvent(event.id, 'processed');
      return noStore(200, serverNotifications
        ? { received: true, stripeVerified: true, synchronized: false, entitlementConfirmation: 'pending_signed_revenuecat_event' }
        : { received: true, synchronized: true });
    } catch {
      try { await store.finishStripeEvent(event.id, 'retryable', 'provider_reconciliation_failed'); } catch { /* Stripe retry remains the recovery path */ }
      return noStore(503, { received: false });
    }
  };
}

// Resolve legacy parent-product RevenueCat identifiers per signed event, never as
// a global product-to-plan alias (one parent can contain both approved prices).
function createStripeRevenueCatProductResolver({config, store, stripe} = {}) {
  const live = config?.mode === 'live';
  const correctOrigin = live ? config?.supabaseOrigin === productionOrigin
    : isSandboxSupabaseOrigin(config?.supabaseOrigin, config?.sandboxTarget);
  return async event => {
    if (!correctOrigin || !stripe || !store || event?.environment !== (live ? 'PRODUCTION' : 'SANDBOX')
      || event.store !== 'STRIPE' || !isUuid(event.app_user_id)
      || !(live ? /^(prod|price)_/ : /^prod_/).test(event.product_id || '')
      || !/^(?:sub|si)_[A-Za-z0-9]+$/.test(event.original_transaction_id || '')) throw Error('stripe_product_resolution_identity_required');
    await stripe.verifyAccount();
    let subscriptionId = event.original_transaction_id;
    let sourceSubscriptionItem = null;
    if (subscriptionId.startsWith('si_')) {
      sourceSubscriptionItem = await stripe.request('GET', `/subscription_items/${encodeURIComponent(subscriptionId)}`);
      subscriptionId = typeof sourceSubscriptionItem.subscription === 'string'
        ? sourceSubscriptionItem.subscription : sourceSubscriptionItem.subscription?.id;
      if (sourceSubscriptionItem.id !== event.original_transaction_id || sourceSubscriptionItem.quantity !== 1
        || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId || '')) throw Error('stripe_product_resolution_identity_required');
    }
    const subscription = await stripe.request('GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
    if (subscription.id !== subscriptionId || subscription.livemode !== live
      || typeof subscription.customer !== 'string' || !/^cus_[A-Za-z0-9]+$/.test(subscription.customer)
      || subscription.metadata?.soulanova_auth_uuid !== event.app_user_id
      || await store.getStripeOwner(subscription.customer) !== event.app_user_id
      || subscription.trial_end || subscription.status === 'trialing'
      || subscription.items?.data?.length !== 1 || subscription.items.data[0].quantity !== 1) throw Error('stripe_product_resolution_owner_mismatch');
    const item = subscription.items.data[0];
    if ((sourceSubscriptionItem && (item.id !== sourceSubscriptionItem.id
      || sourceSubscriptionItem.price?.id !== item.price?.id || sourceSubscriptionItem.quantity !== item.quantity))
      || (event.price_id != null && event.price_id !== item.price?.id)) throw Error('stripe_product_resolution_price_not_authorized');
    // Existing RevenueCat Edge secrets predate price-specific resolution and do
    // not include price IDs. These are the owner's already-approved TEST prices;
    // still require the exact enabled DB mapping and verify amount/interval below.
    const priceIds = live ? config.stripePriceIds : {
      soulanova_monthly: config.stripePriceIds?.soulanova_monthly || 'price_1UbqNpFCUvUKGbhsxyRl4tCk',
      soulanova_annual: config.stripePriceIds?.soulanova_annual || 'price_1UbqNsFCUvUKGbhsqrjMJq58'
    };
    const planKey = PLAN_KEYS.find(key => priceIds[key] === item.price?.id);
    if (!planKey || subscription.metadata?.soulanova_plan_key !== planKey) throw Error('stripe_product_resolution_price_not_authorized');
    const price = await stripe.request('GET', `/prices/${encodeURIComponent(item.price.id)}`);
    const parentId = typeof price.product === 'string' ? price.product : price.product?.id;
    const mapped = await store.getEnabledPlan(item.price.id);
    if (price.id !== item.price.id || price.livemode !== live
      || (parentId !== event.product_id && !(live && price.id === event.product_id))
      || !assertApprovedStripePrice(price, planKey, live) || mapped?.plan_key !== planKey) throw Error('stripe_product_resolution_mapping_mismatch');
    if (event.type === 'INITIAL_PURCHASE') {
      const invoiceId = typeof subscription.latest_invoice === 'string' ? subscription.latest_invoice : subscription.latest_invoice?.id;
      if (subscription.status !== 'active' || !/^in_[A-Za-z0-9]+$/.test(invoiceId || '')) throw Error('stripe_product_resolution_paid_invoice_required');
      const invoice = await stripe.request('GET', `/invoices/${encodeURIComponent(invoiceId)}`);
      if (invoice.customer !== subscription.customer || invoice.livemode !== live
        || !paidStripeInvoiceMatchesOffer(invoice, PLAN_PRICES[planKey].amount, subscription.metadata?.soulanova_offer ?? null)) {
        throw new Error('stripe_product_resolution_invoice_not_paid');
      }
    }
    return Object.freeze({enabled:true, entitlementKey:ENTITLEMENT_KEY, planKey, providerSubscriptionId:subscription.id});
  };
}

function createRevenueCatWebhookHandler({ config, store, getRevenueCatSubscriber, resolveStripeProduct, allowedStore, now = () => Date.now() } = {}) {
  const live = config?.mode === 'live';
  return async request => {
    if (!config || !store) return noStore(503, { received: false });
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST for provider notifications.', { allow: 'POST' });
    let rawBody;
    try { rawBody = await readBody(request); } catch { return errorResponse(413, 'INVALID_REQUEST', 'Webhook payload is too large.'); }
    if (!verifyRevenueCatSignature(rawBody, request.headers.get('x-revenuecat-webhook-signature'), config.revenueCatWebhookHmacSecret, Math.floor(now() / 1000))) {
      return errorResponse(400, 'INVALID_PROVIDER_SIGNATURE', 'The provider signature is invalid.');
    }
    let payload;
    try { payload = JSON.parse(rawBody.toString('utf8')); } catch { return errorResponse(400, 'INVALID_PROVIDER_EVENT', 'The provider notification is malformed.'); }
    const eventId = payload?.event?.id;
    if (typeof eventId !== 'string' || !eventId) return errorResponse(400, 'INVALID_PROVIDER_EVENT', 'The provider notification has no event ID.');
    const event = payload.event;
    if (allowedStore && mapRevenueCatStore(event.store) !== allowedStore) {
      return noStore(200, {received:true,ignored:true,reason:'provider_not_mapped_to_endpoint'});
    }
    let providerEnvironment = live ? 'PRODUCTION' : 'SANDBOX';
    let reviewExpiresAt = null;
    if (mapRevenueCatStore(event.store) === 'app_store') {
      if (!config.revenueCatAppleAppId || event.app_id !== config.revenueCatAppleAppId) {
        return noStore(200, {received:true,ignored:true,reason:'apple_app_not_mapped'});
      }
      // RevenueCat's dashboard TEST event uses sample user IDs and can omit
      // transaction IDs. It is signed but never represents a real purchase.
      if (event.type === 'TEST') return noStore(200, {received:true,ignored:true,reason:'provider_test_event'});
      if (!isUuid(event.app_user_id) || event.original_app_user_id !== event.app_user_id ||
        !/^\d{5,30}$/.test(event.original_transaction_id || '') || !/^\d{5,30}$/.test(event.transaction_id || '')) {
        return noStore(409,{received:false,error:'apple_subscription_identity_invalid'});
      }
      if (live && event.environment === 'SANDBOX') {
        if (config.appleReviewSandboxEnabled !== true || typeof store.appleReviewExpiry !== 'function') {
          return noStore(200,{received:true,ignored:true,reason:'apple_sandbox_not_enrolled'});
        }
        try { reviewExpiresAt = Date.parse(await store.appleReviewExpiry(event.app_user_id)); }
        catch { return noStore(503,{received:false,error:'apple_review_enrollment_unavailable'}); }
        if (!Number.isFinite(reviewExpiresAt) || reviewExpiresAt <= now()) {
          return noStore(200,{received:true,ignored:true,reason:'apple_sandbox_not_enrolled'});
        }
        providerEnvironment = 'SANDBOX';
      }
    }
    let productMap = await store.listEnabledProducts();
    let normalized = normalizeRevenueCatEvent(payload, productMap, now(), providerEnvironment);
    const resolveLiveStripe = live && (normalized.accepted
      || ['product_not_mapped','refund_requires_authoritative_reconciliation'].includes(normalized.reason));
    if ((resolveLiveStripe || normalized.reason === 'product_not_mapped') && payload.event.store === 'STRIPE'
      && (live ? /^(prod|price)_[A-Za-z0-9]+$/ : /^prod_[A-Za-z0-9]+$/).test(payload.event.product_id || '')
      && typeof resolveStripeProduct === 'function') {
      try {
        const resolved = await resolveStripeProduct(payload.event);
        productMap = {...productMap, [`stripe:${payload.event.product_id}`]:resolved};
        normalized = normalizeRevenueCatEvent(payload, productMap, now(), providerEnvironment);
      } catch { return noStore(503, {received:false, error:'stripe_product_resolution_unavailable'}); }
    }
    const requiresRefundReconciliation = normalized.reason === 'refund_requires_authoritative_reconciliation';
    if (!normalized.accepted && !requiresRefundReconciliation) {
      if (normalized.reason === 'account_transfer_requires_support' || normalized.reason === 'account_alias_requires_support') {
        return noStore(409, { received: false, error: normalized.reason });
      }
      return noStore(200, { received: true, ignored: true, reason: normalized.reason });
    }
    if (requiresRefundReconciliation && typeof getRevenueCatSubscriber !== 'function') {
      return noStore(503, { received: false, error: 'refund_reconciliation_unavailable' });
    }
    const rawHash = createHash('sha256').update(rawBody).digest('hex');
    let claimed;
    try { claimed = await store.claimRevenueCatEvent(eventId, rawHash); }
    catch { return noStore(503, { received: false }); }
    if (!claimed) {
      try {
        const previous = await store.getRevenueCatEventHash(eventId);
        if (previous && previous.payload_sha256 !== rawHash) return errorResponse(400, 'EVENT_BODY_MISMATCH', 'The event ID was already received with different content.');
        if (previous?.status === 'processed' || previous?.status === 'rejected') return noStore(200, { received: true, duplicate: true });
        return noStore(503, { received: false });
      } catch { return noStore(503, { received: false }); }
    }
    try {
      let record = normalized.record;
      if (requiresRefundReconciliation) {
        const subscriber = await getRevenueCatSubscriber(payload.event.app_user_id);
        const reconciled = reconcileRevenueCatRefund(payload, subscriber, productMap, now(), providerEnvironment);
        if (!reconciled.accepted) {
          await store.finishRevenueCatEvent(eventId, 'rejected', reconciled.reason);
          return noStore(409, { received: false, error: reconciled.reason });
        }
        record = reconciled.record;
      }
      if (reviewExpiresAt !== null) {
        record = {...record, providerSubscriptionId:`apple-sandbox:${record.providerSubscriptionId}`,
          accessUntil:new Date(Math.min(Date.parse(record.accessUntil),reviewExpiresAt)).toISOString()};
      }
      if (await store.applyEntitlement(record) !== true) throw new Error('entitlement_projection_not_applied');
      if (record.underlyingStore === 'app_store' && event.type === 'INITIAL_PURCHASE' &&
        typeof store.completeAppleCheckout === 'function') await store.completeAppleCheckout(record);
      await store.finishRevenueCatEvent(eventId);
      return noStore(200, { received: true, reconciled: true });
    } catch {
      try { await store.finishRevenueCatEvent(eventId, 'retryable', 'provider_reconciliation_failed'); } catch { /* provider retry remains the recovery path */ }
      return noStore(503, { received: false });
    }
  };
}

function createCustomerPortalHandler({ config, store, stripe } = {}) {
  return async request => {
    if (!config || !store || !stripe) return errorResponse(503, 'PORTAL_UNAVAILABLE', 'Subscription management is not configured.');
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST to open subscription management.', { allow: 'POST' });
    const token = readBearerToken(request.headers.get('authorization'));
    if (!token) return errorResponse(401, 'AUTH_REQUIRED', 'Sign in before managing a subscription.');
    let memberId;
    try { memberId = await store.verifiedUser(token); } catch { return errorResponse(401, 'INVALID_SESSION', 'The member session could not be verified.'); }
    let customerId;
    try { customerId = await store.getStripeCustomer(memberId); } catch { return errorResponse(503, 'PORTAL_UNAVAILABLE', 'Subscription management is unavailable.'); }
    if (!customerId) return errorResponse(404, 'SUBSCRIPTION_NOT_FOUND', 'No web subscription is linked to this account.');
    try {
      const live = config.mode === 'live';
      if (live) {
        await stripe.verifyAccount();
        if (!/^cus_[A-Za-z0-9]+$/.test(customerId) || !config.stripePortalConfigurationId) throw Error('stripe_customer_identity_mismatch');
        const customer = await stripe.request('GET', `/customers/${encodeURIComponent(customerId)}`);
        if (customer.id !== customerId || customer.deleted || customer.livemode !== true || customer.metadata?.soulanova_auth_uuid !== memberId) {
          throw Error('stripe_customer_identity_mismatch');
        }
      }
      const session = await stripe.request('POST', '/billing_portal/sessions', {
        customer: customerId,
        return_url: live ? `${config.appOrigin}/app#all-access` : `${config.appOrigin}/membership-development/`,
        ...(live?{configuration:config.stripePortalConfigurationId}:{})
      });
      const url = new URL(session.url);
      if (url.origin !== 'https://billing.stripe.com' || url.username || url.password || (live&&session.livemode!==true)) throw Error('stripe_portal_url_invalid');
      return noStore(200, { version: 1, portalUrl: session.url });
    } catch { return errorResponse(503, 'PORTAL_UNAVAILABLE', 'Subscription management is unavailable.'); }
  };
}

export default Object.freeze({
  DEVELOPMENT_PROJECT_REF,
  MAX_BODY_BYTES,
  PLAN_PRICES,
  SIGNATURE_TOLERANCE_SECONDS,
  assertApprovedStripePrice,
  createCheckoutHandler,
  createVipAcceptanceHandler,
  createPromotionAdminHandler,
  createMembershipInvitationAdminHandler,
  createMembershipInvitationAcceptanceHandler,
  createCustomerPortalHandler,
  createProviderClients,
  createRevenueCatWebhookHandler,
  createStripeRevenueCatProductResolver,
  createStripeCheckoutWebhookHandler,
  createStripeRestClient,
  createSupabaseMembershipStore,
  mapRevenueCatStore,
  normalizeRevenueCatEvent,
  reconcileRevenueCatRefund,
  readProductionConfig,
  readSandboxConfig,
  isRevenueCatStripeAppKey,
  verifyRevenueCatSignature,
  verifyStripeSignature
});
