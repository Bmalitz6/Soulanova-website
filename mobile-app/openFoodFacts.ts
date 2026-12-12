import { normalizeOffFoodProduct, normalizeBarcode, withVerifiedFoodScore, type FoodDataProduct, type NormalizedBarcode } from './foodDataCore.ts';

/** Kept as a compatibility alias while the UI and tests use the provider-neutral model. */
export type FoodProduct = FoodDataProduct;
export { normalizeBarcode, normalizeOffFoodProduct };

export function normalizeOpenFoodFactsProduct(barcode: string, raw: Record<string, unknown>): FoodProduct {
  const normalized = normalizeBarcode(barcode);
  if (!normalized) throw new Error('Enter a valid barcode before normalizing product data.');
  const product = normalizeOffFoodProduct(raw, normalized);
  if (!product) throw new Error('Open Food Facts returned a different barcode. This product was not accepted.');
  return product;
}

export type FoodLookupFailure = 'not_found' | 'network_error' | 'provider_error' | 'not_configured' | 'unauthenticated' | 'entitlement_required' | 'rate_limited';
export type FoodLookupResult = { status: 'found'; product: FoodProduct } | { status: FoodLookupFailure; message: string };

/** Providers accepted by the mobile barcode result validator. OFF results remain source-attributed and exact-GTIN-bound. */
export type FoodBarcodeProvider = FoodProduct['provider'];
export const DEFAULT_FOOD_BARCODE_PROVIDERS: readonly FoodBarcodeProvider[] = ['USDA FoodData Central', 'Open Food Facts'];

/**
 * Resolves a provider response after the authenticated server has queried both
 * providers. The app intentionally contains no direct provider API call or API key.
 */
export function validateBarcodeLookupResponse(
  input: string,
  response: unknown,
  kind?: Parameters<typeof normalizeBarcode>[1],
  allowedProviders: readonly FoodBarcodeProvider[] = DEFAULT_FOOD_BARCODE_PROVIDERS,
): FoodLookupResult {
  const requested = normalizeBarcode(input, kind);
  if (!requested) throw new Error('Enter a valid barcode with a correct check digit.');
  if (!response || typeof response !== 'object') return { status: 'provider_error', message: 'Food lookup returned an unreadable response.' };
  const payload = response as Record<string, unknown>;
  if (payload.status === 'not_found') return { status: 'not_found', message: 'No exact product match was found. Try searching by name or enter nutrition manually.' };
  if (payload.status !== 'found' || !payload.product || typeof payload.product !== 'object') {
    const status = payload.status;
    if (status === 'network_error') return { status, message: 'Food databases could not be reached. Check your connection and try again.' };
    if (status === 'not_configured') return { status, message: 'Food database lookup is not configured for this environment yet.' };
    if (status === 'entitlement_required') return { status, message: 'Food database lookup is unavailable for this account. You can still enter nutrition manually.' };
    if (status === 'unauthenticated') return { status, message: 'Sign in again before looking up food.' };
    if (status === 'rate_limited') return { status, message: 'Food lookup limit reached. Wait a moment and try again.' };
    return { status: 'provider_error', message: 'A food data provider returned an error. Your diary has not changed.' };
  }
  const rawProduct = payload.product as FoodProduct;
  const product = withVerifiedFoodScore(rawProduct);
  if (!product.name || !product.provider || !product.per100g || !product.perServing) return { status: 'provider_error', message: 'Food lookup returned incomplete product details.' };
  if (!allowedProviders.includes(product.provider)) return { status: 'not_found', message: 'No exact product match was returned by an enabled food data provider. Search by product name or enter the package nutrition manually; the product was not accepted.' };
  if (!product.barcode || !barcodeMatches(product.barcode, requested)) {
    return { status: 'provider_error', message: 'The provider result did not match the scanned barcode exactly. It was not accepted.' };
  }
  return { status: 'found', product };
}

export function barcodeMatches(candidate: string, requested: NormalizedBarcode): boolean {
  const normalized = normalizeBarcode(candidate);
  return Boolean(normalized && normalized.gtin14 === requested.gtin14);
}
