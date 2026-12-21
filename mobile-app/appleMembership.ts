import { Platform } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesStoreProduct } from 'react-native-purchases';
import { supabase } from './supabase';
import {
  appleCustomerMatches, canShowFriendsWebsiteOffer, isMemberUuid, matchesApplePlan, parseAppleCheckout,
  type AppleCheckout, type ApplePlan,
} from './appleMembershipContract';

const sdkKey = process.env.EXPO_PUBLIC_REVENUECAT_APPLE_API_KEY;
export const appleMembershipEnabled = Platform.OS === 'ios' && !!supabase &&
  process.env.EXPO_PUBLIC_APPLE_MEMBERSHIP_ENABLED === 'true' &&
  typeof sdkKey === 'string' && /^appl_[A-Za-z0-9]+$/.test(sdkKey);

export type ApplePurchaseOption = ApplePlan & { price: string; currency: string; amount: number };
export type AppleMembershipView = {
  checkout: AppleCheckout;
  options: ApplePurchaseOption[];
  awaitingAccess: boolean;
  appleSubscription: boolean;
  friendsWebsiteOffer: boolean;
};
export type ApplePurchaseOutcome = 'pending' | 'cancelled' | 'restored' | 'nothing-to-restore';

const entitlement = 'soulanova_all_access';
const membershipUnavailable = 'We couldn’t verify your membership right now. Please try again.';
const accountChanged = 'Your account changed. Sign in again to manage your purchases.';
const subscriptionConflict = 'This Apple purchase is linked to another Soulanova account. Please contact Support.';

// RevenueCat uses a process-wide native instance. Keep identification and all
// purchase operations serialized, including when the member switches accounts.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(action: () => Promise<T>): Promise<T> {
  const result = queue.then(action, action);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function assertMember(memberId: string) {
  if (!appleMembershipEnabled || !supabase || !isMemberUuid(memberId)) throw Error(membershipUnavailable);
  const {data, error} = await supabase.auth.getUser();
  const user = data.user;
  if (error || user?.id !== memberId || user.is_anonymous || !user.email_confirmed_at) throw Error(accountChanged);
  return supabase;
}

async function identify(memberId: string): Promise<CustomerInfo> {
  await assertMember(memberId);
  if (!await Purchases.isConfigured()) {
    Purchases.configure({apiKey:sdkKey!, appUserID:memberId, automaticDeviceIdentifierCollectionEnabled:false,
      shouldShowInAppMessagesAutomatically:false});
  } else if (await Purchases.getAppUserID() !== memberId) {
    // Switch directly between known UUIDs. SDK logOut creates an anonymous ID,
    // which can merge receipts when a different member signs in later.
    await Purchases.logIn(memberId);
  }
  await Purchases.invalidateCustomerInfoCache();
  const info = await Purchases.getCustomerInfo();
  await checkCustomer(memberId, info);
  return info;
}

async function checkCustomer(memberId: string, info: CustomerInfo) {
  await assertMember(memberId);
  if (!appleCustomerMatches(memberId, info.originalAppUserId, await Purchases.getAppUserID())) {
    throw Error(subscriptionConflict);
  }
}

function hasSubscription(info: CustomerInfo) {
  return !!info.entitlements.active[entitlement] || info.activeSubscriptions.length > 0;
}

export async function readAppleCheckout(memberId: string): Promise<AppleCheckout> {
  const client = await assertMember(memberId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const {data, error} = await client.rpc('soulanova_get_my_apple_checkout').abortSignal(controller.signal);
    const checkout = error ? null : parseAppleCheckout(data, memberId);
    await assertMember(memberId);
    if (!checkout) throw Error(membershipUnavailable);
    return checkout;
  } finally { clearTimeout(timeout); }
}

async function getProducts(checkout: AppleCheckout): Promise<{plan:ApplePlan;product:PurchasesStoreProduct}[]> {
  if (checkout.active || checkout.openCheckout || checkout.products.length !== 2 || !await Purchases.canMakePayments()) return [];
  const products = await Purchases.getProducts(checkout.products.map(plan => plan.productId), Purchases.PRODUCT_CATEGORY.SUBSCRIPTION);
  const results = checkout.products.map(plan => {
    const matching = products.filter(product => matchesApplePlan(plan, product));
    if (matching.length !== 1) throw Error('Apple’s subscription plans are temporarily unavailable. Please try again.');
    return {plan, product:matching[0]};
  });
  return results;
}

export function loadAppleMembership(memberId: string): Promise<AppleMembershipView> {
  return serialized(async () => {
    const checkout = await readAppleCheckout(memberId);
    // Keep active web/VIP members able to see their membership even if Apple
    // cannot currently be reached. The backend remains the access authority.
    const info = await identify(memberId).catch(error => {
      if (checkout.active) return null;
      throw error;
    });
    const awaitingAccess = !checkout.active && (checkout.openCheckout === 'app_store' || !!info && hasSubscription(info));
    const products = !awaitingAccess && !checkout.active && info ? await getProducts(checkout) : [];
    const storefront = checkout.friendsEligible && info && !checkout.active && !awaitingAccess
      ? await Purchases.getStorefront().catch(()=>null) : null;
    await assertMember(memberId);
    const options = products.map(({plan,product})=>({...plan,price:product.priceString,currency:product.currencyCode,amount:product.price}));
    return {checkout, options, awaitingAccess,
      appleSubscription:info?.entitlements.active[entitlement]?.store === 'APP_STORE',
      friendsWebsiteOffer:canShowFriendsWebsiteOffer(checkout.friendsEligible,storefront?.countryCode)};
  });
}

function attemptId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  // This is an idempotency identifier. The database derives ownership from Auth.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const value = Math.floor(Math.random()*16);
    return (c === 'x' ? value : (value&3)|8).toString(16);
  });
}

async function finishClaim(memberId: string, id: string, outcome: 'cancelled'|'pending') {
  try {
    const client = await assertMember(memberId);
    await client.rpc('soulanova_finish_apple_checkout', {p_attempt_id:id,p_outcome:outcome});
  } catch { /* The original expiring claim protects an uncertain checkout. */ }
}

function purchaseErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) return String(error.code);
  return null;
}

export function purchaseAppleMembership(memberId: string, option: ApplePurchaseOption): Promise<ApplePurchaseOutcome> {
  return serialized(async () => {
    const checkout = await readAppleCheckout(memberId);
    if (checkout.active) return 'restored';
    const info = await identify(memberId);
    if (hasSubscription(info) || checkout.openCheckout === 'app_store') return 'pending';
    if (checkout.openCheckout) throw Error('A website checkout is already open for this account. Complete it or try again later.');
    const match = (await getProducts(checkout)).find(({plan})=>plan.productId===option.productId && plan.planKey===option.planKey);
    if (!match || match.product.priceString !== option.price || match.product.currencyCode !== option.currency ||
        match.product.price !== option.amount) throw Error('Subscription details changed. Refresh the plans and choose again.');

    const client = await assertMember(memberId);
    const id = attemptId();
    const {data,error} = await client.rpc('soulanova_claim_apple_checkout', {p_product_id:match.plan.productId,p_attempt_id:id});
    if (error) throw Error(membershipUnavailable);
    if (data === 'active') return 'restored';
    if (data !== 'claimed') throw Error(data === 'busy' ? 'A checkout is already open for this account. Refresh membership in a moment.' : membershipUnavailable);
    try {
      // Until the native operation finishes, the SDK stays bound to this UUID.
      await assertMember(memberId);
      if (await Purchases.getAppUserID() !== memberId) throw Error(accountChanged);
      const result = await Purchases.purchaseStoreProduct(match.product);
      await checkCustomer(memberId, result.customerInfo);
      await finishClaim(memberId,id,'pending');
      return 'pending';
    } catch (error) {
      const code = purchaseErrorCode(error);
      if (code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
        await finishClaim(memberId,id,'cancelled');
        return 'cancelled';
      }
      await finishClaim(memberId,id,'pending');
      if (code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR || code === Purchases.PURCHASES_ERROR_CODE.PRODUCT_ALREADY_PURCHASED_ERROR) return 'pending';
      if (code === Purchases.PURCHASES_ERROR_CODE.RECEIPT_ALREADY_IN_USE_ERROR) throw Error(subscriptionConflict);
      throw Error('Apple could not confirm the purchase. Refresh membership or use Restore Apple purchases before trying again.');
    }
  });
}

export function restoreAppleMembership(memberId: string): Promise<ApplePurchaseOutcome> {
  return serialized(async () => {
    await identify(memberId);
    const result = await Purchases.restorePurchases();
    await checkCustomer(memberId,result);
    if (!hasSubscription(result)) return 'nothing-to-restore';
    return (await readAppleCheckout(memberId)).active ? 'restored' : 'pending';
  });
}

export function manageAppleMembership(memberId: string): Promise<void> {
  return serialized(async () => {
    await assertMember(memberId);
    await identify(memberId);
    await Purchases.showManageSubscriptions();
  });
}
