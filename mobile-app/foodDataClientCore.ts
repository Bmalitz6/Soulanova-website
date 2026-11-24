import type { FoodDataProduct } from './foodDataCore.ts';

export type FoodDataFailureCategory = 'not_configured' | 'unauthenticated' | 'rate_limited' | 'network_error' | 'provider_error';

export type FoodProviderSearchStatus = 'ok' | 'not_found' | FoodDataFailureCategory;
export type FoodProviderSearchStatuses = { openFoodFacts?: FoodProviderSearchStatus; usdaFoodDataCentral?: FoodProviderSearchStatus };

/** The owner-approved mobile catalog only displays USDA records. */
export function filterMobileFoodProducts(products: readonly FoodDataProduct[]): FoodDataProduct[] {
  return products.filter(product => product.provider === 'USDA FoodData Central');
}

/** Ignore inactive-provider failures when describing the approved USDA search path. */
export function foodProviderSearchWarning(statuses: FoodProviderSearchStatuses): string | null {
  const status = statuses.usdaFoodDataCentral;
  if (status === 'not_configured') return 'USDA FoodData Central is not configured for this environment.';
  if (status === 'network_error') return 'USDA FoodData Central could not be reached. Check your connection.';
  if (status === 'rate_limited') return 'USDA FoodData Central is temporarily rate limited. Try again later.';
  if (status === 'provider_error') return 'USDA FoodData Central returned an error. Try again later.';
  return null;
}

export function foodCaloriesBasisLabel(perServingKcal: number | null, per100gKcal: number | null, format: (value: number) => string): string {
  if (perServingKcal !== null) return `${format(perServingKcal)} kcal per serving`;
  if (per100gKcal !== null) return `${format(per100gKcal)} kcal / 100 g`;
  return 'Calories unavailable';
}

export function categorizeFoodFunctionFailure(status: number, bodyStatus: unknown, errorName = ''): FoodDataFailureCategory {
  if (bodyStatus === 'not_configured') return 'not_configured';
  if (bodyStatus === 'network_error' || /fetch|network/i.test(errorName)) return 'network_error';
  if (status === 401 || status === 403 || bodyStatus === 'unauthenticated') return 'unauthenticated';
  if (status === 429 || bodyStatus === 'rate_limited') return 'rate_limited';
  return 'provider_error';
}
