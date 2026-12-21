export const APPLE_MEMBERSHIP_PRODUCTS = {
  soulanova_monthly: 'com.soulanova.wellness.allaccess.monthly',
  soulanova_annual: 'com.soulanova.wellness.allaccess.annual',
} as const;

export type ApplePlanKey = keyof typeof APPLE_MEMBERSHIP_PRODUCTS;
export type ApplePlan = { planKey: ApplePlanKey; productId: string };
export type AppleCheckout = {
  active: boolean;
  friendsEligible: boolean;
  openCheckout: 'stripe' | 'app_store' | null;
  products: ApplePlan[];
};

const planKeys = Object.keys(APPLE_MEMBERSHIP_PRODUCTS) as ApplePlanKey[];
export const isMemberUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

/** Purchase buttons are offered only for exact, enabled server mappings. */
export function parseAppleCheckout(value: unknown, memberId: string): AppleCheckout | null {
  if (!isMemberUuid(memberId) || !value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (row.schemaVersion !== 1 || row.memberId !== memberId || typeof row.active !== 'boolean' ||
      typeof row.friendsEligible !== 'boolean' || ![null, 'stripe', 'app_store'].includes(row.openCheckout as string | null) ||
      !Array.isArray(row.products)) return null;
  const products: ApplePlan[] = [];
  for (const product of row.products) {
    const planKey = product?.planKey as ApplePlanKey;
    if (!planKeys.includes(planKey) || product?.productId !== APPLE_MEMBERSHIP_PRODUCTS[planKey] ||
        products.some(item => item.planKey === planKey)) return null;
    products.push({planKey, productId: product.productId});
  }
  return {active:row.active, friendsEligible:row.friendsEligible,
    openCheckout:row.openCheckout as AppleCheckout['openCheckout'],
    products:planKeys.flatMap(key=>products.filter(product=>product.planKey===key))};
}

/** StoreKit supplies the actual localized price and subscription interval. */
export function matchesApplePlan(plan: ApplePlan, product: {
  identifier: string; subscriptionPeriod: string | null;
  productCategory: string | null; productType: string; priceString: string; price: number;
}): boolean {
  return product.identifier === plan.productId &&
    product.subscriptionPeriod === (plan.planKey === 'soulanova_monthly' ? 'P1M' : 'P1Y') &&
    product.productCategory === 'SUBSCRIPTION' &&
    ['AUTO_RENEWABLE_SUBSCRIPTION','UNKNOWN'].includes(product.productType) &&
    typeof product.priceString === 'string' && product.priceString.trim().length > 0 &&
    Number.isFinite(product.price) && product.price > 0;
}

export function appleCustomerMatches(memberId: string, originalAppUserId: string, currentAppUserId: string): boolean {
  return isMemberUuid(memberId) && originalAppUserId === memberId && currentAppUserId === memberId;
}

export function canShowFriendsWebsiteOffer(friendsEligible: boolean, storefrontCountryCode: string | null | undefined): boolean {
  return friendsEligible && storefrontCountryCode?.toUpperCase() === 'USA';
}
