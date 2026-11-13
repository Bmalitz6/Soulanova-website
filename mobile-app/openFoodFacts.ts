import { calculateFoodScore, type FoodScoreInputs, type FoodScoreResult } from './foodScoreEngine.ts';

export type FoodProduct = {
  barcode: string;
  name: string | null;
  brand: string | null;
  imageUrl: string | null;
  servingSize: string | null;
  per100g: { caloriesKcal: number | null; proteinG: number | null; carbohydratesG: number | null; sugarsG: number | null; fiberG: number | null; saturatedFatG: number | null; sodiumMg: number | null };
  perServing: { caloriesKcal: number | null; proteinG: number | null; carbohydratesG: number | null; sugarsG: number | null; fiberG: number | null; saturatedFatG: number | null; sodiumMg: number | null };
  ingredients: string | null;
  nutriScore: string | null;
  novaGroup: number | null;
  score: FoodScoreResult;
  source: 'Open Food Facts';
};

type RawProduct = Record<string, unknown> & { nutriments?: Record<string, unknown> };
const numeric = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const str = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value.trim() : null;
const field = (n: Record<string, unknown>, key: string) => numeric(n[key]);
const macro = (n: Record<string, unknown>, nutrient: string, suffix: '_100g' | '_serving') => {
  const direct = field(n, `${nutrient}${suffix}`);
  if (direct !== null) return direct;
  return nutrient === 'energy-kcal' ? null : null;
};

function readNutrition(n: Record<string, unknown>, suffix: '_100g' | '_serving') {
  const sodium = macro(n, 'sodium', suffix);
  const salt = macro(n, 'salt', suffix);
  let calories = macro(n, 'energy-kcal', suffix);
  const kilojoules = macro(n, 'energy', suffix);
  if (calories === null && kilojoules !== null) calories = kilojoules / 4.184;
  return {
    caloriesKcal: calories,
    proteinG: macro(n, 'proteins', suffix),
    carbohydratesG: macro(n, 'carbohydrates', suffix),
    sugarsG: macro(n, 'sugars', suffix),
    fiberG: macro(n, 'fiber', suffix),
    saturatedFatG: macro(n, 'saturated-fat', suffix),
    sodiumMg: sodium !== null ? sodium * 1000 : salt !== null ? salt / 2.5 * 1000 : null,
  };
}

export function normalizeOpenFoodFactsProduct(barcode: string, raw: RawProduct): FoodProduct {
  const n = raw.nutriments && typeof raw.nutriments === 'object' ? raw.nutriments : {};
  const per100g = readNutrition(n, '_100g');
  const perServing = readNutrition(n, '_serving');
  const novaRaw = numeric(raw.nova_group);
  const ingredientText = str(raw.ingredients_text) || str(raw.ingredients_text_en);
  const inputs: FoodScoreInputs = {
    caloriesKcal100g: per100g.caloriesKcal, proteinG100g: per100g.proteinG,
    carbohydrateG100g: per100g.carbohydratesG, sugarsG100g: per100g.sugarsG,
    fiberG100g: per100g.fiberG, saturatedFatG100g: per100g.saturatedFatG,
    sodiumG100g: per100g.sodiumMg === null ? null : per100g.sodiumMg / 1000,
    ingredients: ingredientText, novaGroup: novaRaw !== null && Number.isInteger(novaRaw) ? novaRaw : null,
  };
  return {
    barcode: str(raw.code) || barcode,
    name: str(raw.product_name) || str(raw.product_name_en),
    brand: str(raw.brands), imageUrl: str(raw.image_front_url) || str(raw.image_url),
    servingSize: str(raw.serving_size), per100g, perServing,
    ingredients: inputs.ingredients, nutriScore: str(raw.nutriscore_grade)?.toUpperCase() ?? null,
    novaGroup: inputs.novaGroup, score: calculateFoodScore(inputs), source: 'Open Food Facts',
  };
}

export function normalizeBarcode(value: string): string | null {
  const code = value.replace(/\s+/g, '');
  return /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code) ? code : null;
}

function isDevelopmentFoodDataEnvironment(): boolean {
  if (typeof __DEV__ !== 'undefined' && __DEV__) return true;
  // `expo export` is compiled with production runtime flags even when fed the
  // Development environment. Tie offline/exported Development bundles to the
  // configured Supabase project so they cannot silently query the public host.
  try {
    return new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').hostname.toLowerCase() === 'rhkaerduobytsmezllpe.supabase.co';
  } catch {
    return false;
  }
}

export async function lookupFoodByBarcode(
  barcodeInput: string,
  fetcher: typeof fetch = fetch,
  environment: 'development' | 'production' = isDevelopmentFoodDataEnvironment() ? 'development' : 'production',
): Promise<FoodProduct | null> {
  const barcode = normalizeBarcode(barcodeInput);
  if (!barcode) throw new Error('Enter a valid 8, 12, 13, or 14 digit barcode.');
  const fields = 'code,product_name,product_name_en,brands,image_front_url,image_url,serving_size,nutriments,ingredients_text,ingredients_text_en,nutriscore_grade,nova_group';
  const host = environment === 'development' ? 'world.openfoodfacts.net' : 'world.openfoodfacts.org';
  const url = `https://${host}/api/v3/product/${barcode}.json?fields=${encodeURIComponent(fields)}`;
  const headers: Record<string, string> = { 'User-Agent': 'Soulanova-FoodScore/1.0 (https://soulanova.com/contact)' };
  // OFF documents the public off:off Basic Auth credentials for its non-production staging API.
  if (environment === 'development') headers.Authorization = 'Basic b2ZmOm9mZg==';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let response: Response;
  try {
    response = await fetcher(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(response.status === 429 ? 'Open Food Facts rate limit reached. Please try again later.' : 'Food lookup is temporarily unavailable. Please try again.');
  const payload = await response.json() as { status?: number | string; product?: RawProduct };
  if (!(payload.status === 1 || payload.status === 'success') || !payload.product) return null;
  return normalizeOpenFoodFactsProduct(barcode, payload.product);
}
