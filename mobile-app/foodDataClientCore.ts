import type { FoodDataProduct } from './foodDataCore.ts';

export type FoodDataFailureCategory = 'not_configured' | 'unauthenticated' | 'entitlement_required' | 'rate_limited' | 'network_error' | 'provider_error';

export type FoodProviderSearchStatus = 'ok' | 'not_found' | FoodDataFailureCategory;
export type FoodProviderSearchStatuses = { openFoodFacts?: FoodProviderSearchStatus; usdaFoodDataCentral?: FoodProviderSearchStatus };

/** Accept records from the authenticated, rate-limited sources configured by the food-data function. */
export function filterMobileFoodProducts(products: readonly FoodDataProduct[]): FoodDataProduct[] {
  return products.filter(product => product.provider === 'USDA FoodData Central' || product.provider === 'Open Food Facts');
}

export function foodDataSources(products: readonly FoodDataProduct[]): string[] {
  return [...new Set(filterMobileFoodProducts(products).map(product => product.provider))];
}

/** Report only explicit provider failures; an ordinary provider not-found is not an outage. */
export function foodProviderSearchWarning(statuses: FoodProviderSearchStatuses): string | null {
  const failures: string[] = [];
  for (const [name, status] of [['USDA FoodData Central', statuses.usdaFoodDataCentral], ['Open Food Facts', statuses.openFoodFacts]] as const) {
    if (status === 'network_error') failures.push(`${name} could not be reached`);
    else if (status === 'provider_error') failures.push(`${name} returned an error`);
    else if (status === 'rate_limited') failures.push(`${name} is temporarily rate limited`);
    // An intentionally inactive provider did not receive this lookup; it is not a
    // transient failed request and should not create a customer-facing outage warning.
  }
  return failures.length ? `${failures.join('; ')}. Other sources may still have results.` : null;
}

export function foodCaloriesBasisLabel(perServingKcal: number | null, per100gKcal: number | null, format: (value: number) => string, preferredUnit: 'oz' | 'g' = 'g'): string {
  if (perServingKcal !== null) return `${format(perServingKcal)} kcal per serving`;
  if (per100gKcal !== null) return `${format(per100gKcal)} kcal / ${preferredUnit === 'oz' ? '3.5 oz (100 g)' : '100 g'}`;
  return 'Calories unavailable';
}

export function estimateServingNutrition(product: FoodDataProduct): FoodDataProduct['perServing'] | null {
  const size = product.servingSize?.trim() ?? '';
  const grams = Number((size.match(/^(\d+(?:\.\d+)?)\s*g$/i) ?? size.match(/\(\s*(\d+(?:\.\d+)?)\s*g\s*\)$/i))?.[1]);
  if (product.provider !== 'Open Food Facts' || !(grams > 0) ||
      Object.values(product.perServing).some(value => value !== null) ||
      Object.values(product.per100g).every(value => value === null)) return null;
  const ratio = grams / 100;
  const values = product.per100g;
  const scale = (value: number | null) => value === null ? null : value * ratio;
  return {
    caloriesKcal: scale(values.caloriesKcal), proteinG: scale(values.proteinG),
    carbohydratesG: scale(values.carbohydratesG), sugarsG: scale(values.sugarsG),
    fiberG: scale(values.fiberG), fatG: scale(values.fatG),
    saturatedFatG: scale(values.saturatedFatG), sodiumMg: scale(values.sodiumMg),
  };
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
  if (bodyStatus === 'entitlement_required') return 'entitlement_required';
  if (bodyStatus === 'not_configured') return 'not_configured';
  if (bodyStatus === 'network_error' || /fetch|network/i.test(errorName)) return 'network_error';
  if (status === 401 || status === 403 || bodyStatus === 'unauthenticated') return 'unauthenticated';
  if (status === 429 || bodyStatus === 'rate_limited') return 'rate_limited';
  return 'provider_error';
}
