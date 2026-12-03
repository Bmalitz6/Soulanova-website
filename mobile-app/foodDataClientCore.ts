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

export function foodCaloriesBasisLabel(perServingKcal: number | null, per100gKcal: number | null, format: (value: number) => string, preferredUnit: 'oz' | 'g' = 'g'): string {
  if (perServingKcal !== null) return `${format(perServingKcal)} kcal per serving`;
  if (per100gKcal !== null) return `${format(per100gKcal)} kcal / ${preferredUnit === 'oz' ? '3.5 oz (100 g)' : '100 g'}`;
  return 'Calories unavailable';
}

export function nutritionDataAvailabilityMessage(status: FoodDataProduct['nutritionDataStatus'], hasAnyReportedValues = false): string | null {
  if (status === 'not-reported') return 'USDA has no usable nutrient values for this record. Use the package label to enter them manually.';
  if (status === 'unmapped') return 'USDA returned nutrient fields this app cannot interpret yet. Values are withheld rather than guessed.';
  if (status === 'partial') return 'Some nutrient values are missing from this USDA record.';
  if (status === undefined && !hasAnyReportedValues) return 'No usable nutrient values are included in this response; the response does not identify whether USDA omitted them or they could not be mapped.';
  if (status === undefined && hasAnyReportedValues) return 'Some nutrient values are missing from this response.';
  return null;
}

export function foodScoreUnavailableMessage(missing: readonly string[]): string {
  if (missing.length === 0) return 'A reliable score cannot be calculated from the available verified data.';
  const shown = missing.slice(0, 2).join(', ');
  const remainder = missing.length > 2 ? `, +${missing.length - 2} more` : '';
  return `FoodScore unavailable · ${missing.length} required data ${missing.length === 1 ? 'field' : 'fields'} missing (${shown}${remainder}).`;
}

export function formatNutrientValue(value: number | null, unit: string): string {
  return value === null ? 'Unavailable' : `${Number(value.toFixed(1)).toLocaleString()} ${unit}`;
}

export function categorizeFoodFunctionFailure(status: number, bodyStatus: unknown, errorName = ''): FoodDataFailureCategory {
  if (bodyStatus === 'not_configured') return 'not_configured';
  if (bodyStatus === 'network_error' || /fetch|network/i.test(errorName)) return 'network_error';
  if (status === 401 || status === 403 || bodyStatus === 'unauthenticated') return 'unauthenticated';
  if (status === 429 || bodyStatus === 'rate_limited') return 'rate_limited';
  return 'provider_error';
}
