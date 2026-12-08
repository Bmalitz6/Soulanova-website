import { supabase } from './supabase';
import { validateBarcodeLookupResponse, type FoodLookupResult, type FoodProduct } from './openFoodFacts';
import { normalizeBarcode, withVerifiedFoodScore, type BarcodeKind } from './foodDataCore';
import { categorizeFoodFunctionFailure, filterMobileFoodProducts, foodDataSources, type FoodDataFailureCategory, type FoodProviderSearchStatuses, type FoodProviderSearchStatus } from './foodDataClientCore';

export class FoodDataServiceError extends Error {
  constructor(readonly category: FoodDataFailureCategory) {
    super(category === 'not_configured' ? 'Food database service is not configured.'
      : category === 'entitlement_required' ? 'Food database lookup is unavailable for this account. You can still enter nutrition manually.'
      : category === 'unauthenticated' ? 'Sign in again to search food databases.'
      : category === 'rate_limited' ? 'Food lookup limit reached. Wait a moment and try again.'
      : category === 'network_error' ? 'Food databases could not be reached. Check your connection and try again.'
      : 'A food data provider returned an error. Your diary has not changed.');
    this.name = 'FoodDataServiceError';
  }
}

async function invoke(action: 'barcode' | 'search', input: { barcode?: string; query?: string; kind?: BarcodeKind }): Promise<Record<string, unknown>> {
  if (!supabase) throw new FoodDataServiceError('not_configured');
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.access_token) throw new FoodDataServiceError('unauthenticated');
  const { data, error } = await supabase.functions.invoke('soulfuel-food-data', { body: { action, ...input } });
  if (error) {
    const status = Number((error as { context?: { status?: number } }).context?.status);
    const context=(error as {context?:unknown}).context;
    let bodyStatus:unknown=null;
    if(context instanceof Response){try{const body=await context.clone().json() as {status?:unknown};bodyStatus=body?.status}catch{/* Do not expose or log raw provider response bodies. */}}
    throw new FoodDataServiceError(categorizeFoodFunctionFailure(status,bodyStatus,error.name||''));
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new FoodDataServiceError('provider_error');
  return data as Record<string, unknown>;
}

export async function lookupFoodByBarcode(barcode: string, kind?: BarcodeKind): Promise<FoodLookupResult> {
  if (!normalizeBarcode(barcode, kind)) throw new Error('Enter a valid barcode with a correct check digit.');
  try {
    return validateBarcodeLookupResponse(barcode, await invoke('barcode', { barcode, kind }), kind);
  } catch (error) {
    if (error instanceof FoodDataServiceError) return { status: error.category, message: error.message };
    throw error;
  }
}

export async function searchFoodDatabase(query: string): Promise<{ products: FoodProduct[]; sources: string[]; partial: boolean; providerStatus?: FoodProviderSearchStatuses }> {
  const clean = query.trim();
  if (clean.length < 2 || clean.length > 80) throw new Error('Enter 2–80 characters to search.');
  const data = await invoke('search', { query: clean });
  if (data.status === 'provider_error' || data.status === 'network_error' || data.status === 'not_configured' || data.status === 'rate_limited' || data.status === 'entitlement_required' || data.status === 'unauthenticated') {
    throw new FoodDataServiceError(data.status as FoodDataServiceError['category']);
  }
  const readProviderStatuses = (): FoodProviderSearchStatuses | undefined => {
    if (!data.providerStatus || typeof data.providerStatus !== 'object' || Array.isArray(data.providerStatus)) return undefined;
    const raw = data.providerStatus as Record<string, unknown>;
    const accepted = new Set<FoodProviderSearchStatus>(['ok', 'not_found', 'network_error', 'provider_error', 'rate_limited', 'not_configured', 'unauthenticated']);
    const result: FoodProviderSearchStatuses = {};
    if (typeof raw.openFoodFacts === 'string' && accepted.has(raw.openFoodFacts as FoodProviderSearchStatus)) result.openFoodFacts = raw.openFoodFacts as FoodProviderSearchStatus;
    if (typeof raw.usdaFoodDataCentral === 'string' && accepted.has(raw.usdaFoodDataCentral as FoodProviderSearchStatus)) result.usdaFoodDataCentral = raw.usdaFoodDataCentral as FoodProviderSearchStatus;
    return Object.keys(result).length ? result : undefined;
  };
  const providerStatus = readProviderStatuses();
  if (data.status === 'not_found') return { products: [], sources: [], partial: false, providerStatus };
  if (data.status !== 'found' || !Array.isArray(data.products)) throw new FoodDataServiceError('provider_error');
  const validProducts = data.products.filter((item): item is FoodProduct => Boolean(item && typeof item === 'object' && (item as FoodProduct).name && (item as FoodProduct).per100g && (item as FoodProduct).perServing));
  const products = filterMobileFoodProducts(validProducts).map(withVerifiedFoodScore);
  const failedStatuses = new Set(['network_error', 'provider_error', 'rate_limited', 'not_configured']);
  const partial = Boolean(providerStatus && [providerStatus.usdaFoodDataCentral, providerStatus.openFoodFacts].some(status => status && failedStatuses.has(status)));
  const sources = foodDataSources(products);
  return { products, sources, partial, providerStatus };
}
