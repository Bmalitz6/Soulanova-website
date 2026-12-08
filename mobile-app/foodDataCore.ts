import { calculateFoodScore, type FoodScoreResult } from './foodScoreEngine.ts';

export type BarcodeKind = 'ean_8' | 'ean_13' | 'upc_a' | 'upc_e' | 'gtin_14';

export type NormalizedBarcode = {
  entered: string;
  kind: BarcodeKind;
  gtin14: string;
  providerCandidates: string[];
};

export function barcodeNeedsFormatChoice(value: string): boolean {
  return /^\d{8}$/.test(value.replace(/[\s-]/g, ''));
}

export function isOffProductSuccessStatus(status: unknown): boolean {
  return ['success', 'success_with_warnings', 1, '1'].includes(status as string | number);
}

export type FoodDataNutrients = {
  caloriesKcal: number | null;
  proteinG: number | null;
  carbohydratesG: number | null;
  sugarsG: number | null;
  fiberG: number | null;
  fatG: number | null;
  saturatedFatG: number | null;
  sodiumMg: number | null;
};

/** A provider-defined portion converted to a named, countable unit when weight is known. */
export type FoodProviderPortion = {
  id: string;
  label: string;
  unitLabel: string;
  gramsPerUnit: number;
};

export type FoodDataProduct = {
  id: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  servingSize: string | null;
  ingredients: string | null;
  imageUrl: string | null;
  per100g: FoodDataNutrients;
  perServing: FoodDataNutrients;
  /** USDA serving metadata. These are source facts, never inferred from the food name. */
  servingUnitCount?: number | null;
  servingUnitLabel?: string | null;
  servingGrams?: number | null;
  providerPortions?: FoodProviderPortion[];
  provider: 'Open Food Facts' | 'USDA FoodData Central';
  /** USDA catalog class (for example Foundation, SR Legacy, or Branded). */
  fdcDataType?: string | null;
  providerRecordId: string | null;
  novaGroup: number | null;
  nutriScore: string | null;
  score: FoodScoreResult;
  scoreEvidence?: 'USDA Foundation basic food record' | 'Open Food Facts reported ingredients and NOVA' | null;
  attribution: string;
  dataQuality: 'provider-reported' | 'incomplete';
  /** Distinguishes absent USDA values from provider values this parser did not map. */
  nutritionDataStatus?: 'available' | 'partial' | 'not-reported' | 'unmapped';
};

const emptyNutrients = (): FoodDataNutrients => ({
  caloriesKcal: null, proteinG: null, carbohydratesG: null, sugarsG: null,
  fiberG: null, fatG: null, saturatedFatG: null, sodiumMg: null,
});

function upcEToUpcA(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0];
  const [d1,d2,d3,d4,d5,d6,check] = code.slice(1);
  let data: string;
  if (Number(d6) <= 2) data = `${ns}${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') data = `${ns}${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') data = `${ns}${d1}${d2}${d3}${d4}00000${d5}`;
  else data = `${ns}${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  const expanded = `${data}${check}`;
  return hasValidGs1CheckDigit(expanded) ? expanded : null;
}

export function hasValidGs1CheckDigit(code: string): boolean {
  if (!/^\d+$/.test(code) || code.length < 2) return false;
  const data = code.slice(0, -1);
  let sum = 0;
  let weight = 3;
  for (let index = data.length - 1; index >= 0; index -= 1) {
    sum += Number(data[index]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10 === Number(code.at(-1));
}

export function normalizeBarcode(value: string, hintedKind?: BarcodeKind): NormalizedBarcode | null {
  const code = value.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code)) return null;
  let kind: BarcodeKind;
  let canonical: string;
  if (hintedKind === 'upc_e') {
    const expanded = upcEToUpcA(code);
    if (!expanded) return null;
    kind = 'upc_e';
    canonical = expanded;
  } else if (code.length === 8) {
    kind = 'ean_8';
    if (!hasValidGs1CheckDigit(code)) return null;
    canonical = code;
  } else if (code.length === 12) {
    kind = 'upc_a';
    if (!hasValidGs1CheckDigit(code)) return null;
    canonical = code;
  } else if (code.length === 13) {
    kind = 'ean_13';
    if (!hasValidGs1CheckDigit(code)) return null;
    canonical = code;
  } else if (code.length === 14) {
    kind = 'gtin_14';
    if (!hasValidGs1CheckDigit(code)) return null;
    canonical = code;
  } else return null;

  const gtin14 = canonical.padStart(14, '0');
  const candidates = new Set([code, canonical, gtin14]);
  if (canonical.length === 12) candidates.add(`0${canonical}`);
  if (canonical.length === 13 && canonical.startsWith('0')) candidates.add(canonical.slice(1));
  if (kind === 'upc_e') candidates.add(canonical);
  return { entered: code, kind, gtin14, providerCandidates: [...candidates] };
}

export function barcodeExactlyMatches(requested: NormalizedBarcode, candidate: unknown): boolean {
  if (typeof candidate !== 'string') return false;
  const normalized = normalizeBarcode(candidate, requested.kind === 'upc_e' && candidate.replace(/[\s-]/g, '').length === 8 ? 'upc_e' : undefined);
  return Boolean(normalized && normalized.gtin14 === requested.gtin14);
}

type NumericRecord = Record<string, unknown>;
const numberOrNull = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const textOrNull = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value.trim() : null;

function normalizeProviderPortions(raw: NumericRecord, fdcId: string | null): FoodProviderPortion[] {
  if (!Array.isArray(raw.foodPortions)) return [];
  return raw.foodPortions.flatMap((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const portion = item as NumericRecord;
    const gramWeight = numberOrNull(portion.gramWeight);
    if (gramWeight === null || gramWeight <= 0) return [];
    const descriptor = textOrNull(portion.portionDescription) || textOrNull(portion.modifier) || textOrNull(portion.measureUnitName);
    const amount = numberOrNull(portion.amount);
    const described = descriptor?.match(/^\s*(\d+(?:\.\d+)?)\s+(.+?)\s*$/);
    const count = described ? Number(described[1]) : amount && amount > 0 ? amount : 1;
    const unitLabel = described?.[2]?.trim() || descriptor || 'provider portion';
    if (!Number.isFinite(count) || count <= 0 || !unitLabel) return [];
    const normalizedUnit = unitLabel.replace(/\s+/g, ' ').trim();
    return [{
      id: `${fdcId || 'fdc'}:portion:${index}`,
      label: descriptor || `${count} ${normalizedUnit}`,
      unitLabel: normalizedUnit,
      gramsPerUnit: gramWeight / count,
    }];
  });
}

export function normalizeOffFoodProduct(raw: NumericRecord, expectedBarcode?: NormalizedBarcode): FoodDataProduct | null {
  const returnedCode = textOrNull(raw.code);
  if (expectedBarcode && (!returnedCode || !barcodeExactlyMatches(expectedBarcode, returnedCode))) return null;
  const rawNutrients = raw.nutriments && typeof raw.nutriments === 'object' ? raw.nutriments as NumericRecord : {};
  const nutrition = raw.nutrition as { aggregated_set?: {
    per?: unknown;
    preparation?: unknown;
    nutrients?: Record<string, { value?: unknown; unit?: unknown; source?: unknown; modifier?: unknown }>;
  } } | undefined;
  const aggregate = nutrition?.aggregated_set;
  const nutrient = (name: string, period: '_100g' | '_serving') => {
    const legacy = numberOrNull(rawNutrients[`${name}${period}`]);
    if (legacy !== null) return legacy;
    if (aggregate?.per !== period.slice(1) || aggregate.preparation !== 'as_sold') return null;
    const item = aggregate.nutrients?.[name];
    const unit = name === 'energy-kcal' ? 'kcal' : name === 'energy' ? 'kJ' : 'g';
    if (!item || item.unit !== unit || item.source === 'estimate' || item.modifier === '<' || item.modifier === '>') return null;
    return numberOrNull(item.value);
  };
  const energy = (period: '_100g' | '_serving') => {
    const kcal = nutrient('energy-kcal', period);
    const kj = nutrient('energy', period);
    return kcal ?? (kj === null ? null : kj / 4.184);
  };
  const sodium = (period: '_100g' | '_serving') => {
    const direct = nutrient('sodium', period);
    const salt = nutrient('salt', period);
    return direct !== null ? direct * 1000 : salt !== null ? salt / 2.5 * 1000 : null;
  };
  const mapNutrients = (period: '_100g' | '_serving'): FoodDataNutrients => ({
    caloriesKcal: energy(period), proteinG: nutrient('proteins', period),
    carbohydratesG: nutrient('carbohydrates', period), sugarsG: nutrient('sugars', period),
    fiberG: nutrient('fiber', period), fatG: nutrient('fat', period),
    saturatedFatG: nutrient('saturated-fat', period), sodiumMg: sodium(period),
  });
  const per100g = mapNutrients('_100g');
  const perServing = mapNutrients('_serving');
  const ingredients = textOrNull(raw.ingredients_text) || textOrNull(raw.ingredients_text_en);
  const nova = numberOrNull(raw.nova_group);
  const novaGroup = nova !== null && Number.isInteger(nova) && nova >= 1 && nova <= 4 ? nova : null;
  const score = calculateFoodScore({
    caloriesKcal100g: per100g.caloriesKcal, proteinG100g: per100g.proteinG,
    carbohydrateG100g: per100g.carbohydratesG, sugarsG100g: per100g.sugarsG,
    fiberG100g: per100g.fiberG, saturatedFatG100g: per100g.saturatedFatG,
    sodiumG100g: per100g.sodiumMg === null ? null : per100g.sodiumMg / 1000,
    ingredients, novaGroup,
  });
  const name = textOrNull(raw.product_name) || textOrNull(raw.product_name_en);
  if (!name) return null;
  const missingNutrition = Object.values(per100g).some(value => value === null);
  const product: FoodDataProduct = {
    id: returnedCode || `off:${name}`,
    barcode: returnedCode,
    name,
    brand: textOrNull(raw.brands),
    servingSize: textOrNull(raw.serving_size),
    ingredients,
    // Product images carry separate CC BY-SA terms; keep the licensed text/nutrient path data-only here.
    imageUrl: null,
    per100g, perServing,
    provider: 'Open Food Facts', providerRecordId: returnedCode,
    novaGroup, nutriScore: textOrNull(raw.nutriscore_grade)?.toUpperCase() ?? null,
    score, scoreEvidence: score.status === 'scored' ? 'Open Food Facts reported ingredients and NOVA' : null,
    attribution: 'Open Food Facts · database under ODbL; product contents under DbCL. Community-reported data may be incomplete or inaccurate.',
    dataQuality: missingNutrition ? 'incomplete' : 'provider-reported',
  };
  return product;
}

const FDC_NUTRIENTS: Record<string, string[]> = {
  caloriesKcal: ['1008', 'Energy'], proteinG: ['1003', 'Protein'], carbohydratesG: ['1005', 'Carbohydrate, by difference'],
  sugarsG: ['2000', 'Sugars, total including NLEA'], fiberG: ['1079', 'Fiber, total dietary'], fatG: ['1004', 'Total lipid (fat)'],
  saturatedFatG: ['1258', 'Fatty acids, total saturated'], sodiumMg: ['1093', 'Sodium, Na'],
};

const USDA_FOUNDATION_BASIC_FOODS = new Set([
  'bananas raw', 'apples raw with skin', 'blueberries raw', 'strawberries raw',
  'spinach raw', 'broccoli raw', 'carrots raw', 'cucumber with peel raw',
  'tomatoes red ripe raw year round average', 'avocados raw all commercial varieties',
]);

function isEligibleFoundationBasicFood(dataType: string | null, description: string): boolean {
  if (dataType?.trim().toLowerCase() !== 'foundation') return false;
  const canonical = description.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  return USDA_FOUNDATION_BASIC_FOODS.has(canonical);
}

/** Add the same formula's score for a narrow allowlist of USDA Foundation basic-food records.
 * The record type documents basic unprocessed/lightly processed foods; branded, FNDDS,
 * composites, other descriptions, incomplete nutrient sets, and guessed values stay unscored.
 */
export function scoreEligibleUsdaFoundationProduct(product: FoodDataProduct): FoodScoreResult {
  const inputs = {
    caloriesKcal100g: product.per100g.caloriesKcal,
    proteinG100g: product.per100g.proteinG,
    carbohydrateG100g: product.per100g.carbohydratesG,
    sugarsG100g: product.per100g.sugarsG,
    fiberG100g: product.per100g.fiberG,
    saturatedFatG100g: product.per100g.saturatedFatG,
    sodiumG100g: product.per100g.sodiumMg === null ? null : product.per100g.sodiumMg / 1000,
    ingredients: null,
    novaGroup: null as number | null,
  };
  if (product.provider !== 'USDA FoodData Central') return product.score ?? calculateFoodScore({ ...inputs, ingredients: product.ingredients, novaGroup: product.novaGroup });
  if (!isEligibleFoundationBasicFood(product.fdcDataType ?? null, product.name)) return calculateFoodScore({ ...inputs, ingredients: product.ingredients, novaGroup: product.novaGroup });
  return calculateFoodScore({ ...inputs, ingredients: null, novaGroup: 1, processingEvidence: 'usda-foundation-basic-food' });
}

/** Recalculate the app's displayed score from source fields, including older backend payloads. */
export function withVerifiedFoodScore(product: FoodDataProduct): FoodDataProduct {
  if (product.provider === 'USDA FoodData Central') {
    const score = scoreEligibleUsdaFoundationProduct(product);
    return {
      ...product,
      score,
      scoreEvidence: score.status === 'scored' && isEligibleFoundationBasicFood(product.fdcDataType ?? null, product.name)
        ? 'USDA Foundation basic food record' : null,
    };
  }
  if (product.provider === 'Open Food Facts') {
    const score = calculateFoodScore({
      caloriesKcal100g: product.per100g.caloriesKcal,
      proteinG100g: product.per100g.proteinG,
      carbohydrateG100g: product.per100g.carbohydratesG,
      sugarsG100g: product.per100g.sugarsG,
      fiberG100g: product.per100g.fiberG,
      saturatedFatG100g: product.per100g.saturatedFatG,
      sodiumG100g: product.per100g.sodiumMg === null ? null : product.per100g.sodiumMg / 1000,
      ingredients: product.ingredients,
      novaGroup: product.novaGroup,
      processingEvidence: 'open-food-facts-reported-nova',
    });
    return { ...product, score, scoreEvidence: score.status === 'scored' ? 'Open Food Facts reported ingredients and NOVA' : null };
  }
  return product.score ? product : { ...product, score: calculateFoodScore({
    caloriesKcal100g: product.per100g.caloriesKcal, proteinG100g: product.per100g.proteinG,
    carbohydrateG100g: product.per100g.carbohydratesG, sugarsG100g: product.per100g.sugarsG,
    fiberG100g: product.per100g.fiberG, saturatedFatG100g: product.per100g.saturatedFatG,
    sodiumG100g: product.per100g.sodiumMg === null ? null : product.per100g.sodiumMg / 1000,
    ingredients: product.ingredients, novaGroup: product.novaGroup,
  }) };
}

export function normalizeFdcFood(raw: NumericRecord, expectedBarcode?: NormalizedBarcode): FoodDataProduct | null {
  const fdcId = textOrNull(raw.fdcId?.toString?.());
  const gtin = textOrNull(raw.gtinUpc) || textOrNull(raw.gtinUPC) || textOrNull(raw.upcCode);
  if (expectedBarcode && !barcodeExactlyMatches(expectedBarcode, gtin)) return null;
  const nutrientItems = Array.isArray(raw.foodNutrients) ? raw.foodNutrients as NumericRecord[] : [];
  const nestedNutrient = (item: NumericRecord) => item.nutrient && typeof item.nutrient === 'object' && !Array.isArray(item.nutrient)
    ? item.nutrient as NumericRecord : {};
  const nutrientNumber = (item: NumericRecord) => String(item.nutrientNumber ?? item.number ?? nestedNutrient(item).number ?? '');
  const nutrientName = (item: NumericRecord) => item.nutrientName ?? item.name ?? nestedNutrient(item).name;
  const nutrientAmount = (item: NumericRecord) => numberOrNull(item?.value ?? item?.amount);
  const usableRawNutrients = nutrientItems.filter(item => nutrientAmount(item) !== null);
  const reportedNutrients = emptyNutrients();
  for (const [key, [number, name]] of Object.entries(FDC_NUTRIENTS)) {
    const item = nutrientItems.find(value => nutrientNumber(value) === number || nutrientName(value) === name);
    const amount = item ? nutrientAmount(item) : null;
    if (amount === null) continue;
    if (key === 'sodiumMg') reportedNutrients.sodiumMg = amount;
    else if (key === 'caloriesKcal') reportedNutrients.caloriesKcal = amount;
    else (reportedNutrients as unknown as Record<string, number | null>)[key] = amount;
  }
  const mappedNutrientCount = Object.values(reportedNutrients).filter(value => value !== null).length;
  const name = textOrNull(raw.description);
  if (!name) return null;
  const ingredients = textOrNull(raw.ingredients);
  const servingSize = numberOrNull(raw.servingSize);
  const servingUnit = textOrNull(raw.servingSizeUnit);
  const householdServing = textOrNull(raw.householdServingFullText);
  const isBranded = String(raw.dataType || '').toLowerCase().includes('branded');
  const servingUnitIsGrams = Boolean(servingUnit && /^(g|gram|grams)$/i.test(servingUnit.trim()));
  const gramsPerServing = servingUnitIsGrams ? servingSize : null;
  const householdCount = householdServing?.match(/^\s*(\d+(?:\.\d+)?)\s+(.+?)\s*$/);
  const servingCount = householdCount ? Number(householdCount[1]) : (!servingUnitIsGrams ? servingSize : null);
  const countableUnit = householdCount?.[2]?.trim() || (!servingUnitIsGrams ? servingUnit : null);
  const servingDescription = servingSize
    ? `${servingSize}${servingUnit ? ` ${servingUnit}` : ' g'}${householdServing ? ` (${householdServing})` : ''}`
    : householdServing || servingUnit;
  const per100g: FoodDataNutrients = isBranded
    ? gramsPerServing && gramsPerServing > 0
      ? Object.fromEntries(Object.entries(reportedNutrients).map(([key, value]) => [key, value === null ? null : value * 100 / gramsPerServing])) as FoodDataNutrients
      : emptyNutrients()
    : reportedNutrients;
  const perServing: FoodDataNutrients = isBranded ? reportedNutrients : emptyNutrients();
  const score = calculateFoodScore({
    caloriesKcal100g: per100g.caloriesKcal, proteinG100g: per100g.proteinG,
    carbohydrateG100g: per100g.carbohydratesG, sugarsG100g: per100g.sugarsG,
    fiberG100g: per100g.fiberG, saturatedFatG100g: per100g.saturatedFatG,
    sodiumG100g: per100g.sodiumMg === null ? null : per100g.sodiumMg / 1000,
    ingredients, novaGroup: null,
  });
  const brand = textOrNull(raw.brandOwner) || textOrNull(raw.brandName);
  const missing = Object.values(per100g).some(value => value === null);
  const nutritionDataStatus: NonNullable<FoodDataProduct['nutritionDataStatus']> = usableRawNutrients.length === 0
    ? 'not-reported'
    : mappedNutrientCount === 0
      ? 'unmapped'
      : mappedNutrientCount < Object.keys(reportedNutrients).length
        ? 'partial'
        : 'available';
  const product: FoodDataProduct = {
    id: fdcId ? `fdc:${fdcId}` : `fdc:${name}`,
    barcode: gtin, name, brand,
    servingSize: servingDescription,
    servingUnitCount: servingCount && servingCount > 0 ? servingCount : null,
    servingUnitLabel: countableUnit,
    servingGrams: gramsPerServing,
    providerPortions: normalizeProviderPortions(raw, fdcId),
    ingredients, imageUrl: null,
    per100g, perServing, provider: 'USDA FoodData Central', fdcDataType: textOrNull(raw.dataType), providerRecordId: fdcId,
    novaGroup: null, nutriScore: null, score,
    attribution: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov.',
    dataQuality: missing ? 'incomplete' : 'provider-reported', nutritionDataStatus,
  };
  return withVerifiedFoodScore(product);
}

export function scaleNutrition(nutrients: FoodDataNutrients, factor: number): FoodDataNutrients {
  if (!Number.isFinite(factor) || factor <= 0) throw new Error('Enter a portion amount greater than zero.');
  return Object.fromEntries(Object.entries(nutrients).map(([key, value]) => [key, value === null ? null : value * factor])) as FoodDataNutrients;
}

/** Prefer a complete scoreable exact product; otherwise keep the most reported facts. */
export function preferFoodProduct(products: readonly FoodDataProduct[]): FoodDataProduct | null {
  if (!products.length) return null;
  const completeness = (product: FoodDataProduct) => Object.values(product.per100g).filter(value => value !== null).length
    + (product.ingredients ? 1 : 0) + (product.novaGroup ? 1 : 0);
  return [...products].sort((a, b) => {
    const scorePriority = Number(b.score.status === 'scored') - Number(a.score.status === 'scored');
    if (scorePriority) return scorePriority;
    const factsPriority = completeness(b) - completeness(a);
    if (factsPriority) return factsPriority;
    return a.provider === 'Open Food Facts' ? -1 : b.provider === 'Open Food Facts' ? 1 : 0;
  })[0];
}
