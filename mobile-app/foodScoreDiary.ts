import type { FoodProduct } from './openFoodFacts.ts';
import type { CalculatedFoodPortion } from './foodPortionCore.ts';
import { FOOD_SCORE_METHOD_ID } from './foodScoreEngine.ts';

export type FoodDiaryStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type ScannedFoodDiaryEntry = {
  id: string; barcode: string | null; name: string; brand: string | null; portion: string;
  quantity: number;
  calories: number | null; protein: number | null; carbs: number | null; sugar: number | null;
  fiber: number | null; saturatedFat: number | null; sodiumMg: number | null;
  score: number | null; scoreBand: string | null; scoreMethod: string | null; scoreEvidence: string | null; source: 'Open Food Facts' | 'USDA FoodData Central';
  sourceAttribution: string; providerRecordId: string | null; nutritionStatus: 'provider-reported' | 'incomplete';
  syncStatus: 'pending' | 'local-only'; sourceUrl: string | null; day: string; meal: string;
};

export const soulFuelDiaryStorageKey = (memberId: string | null) => memberId ? `soulanova-soulfuel-diary-v2:${memberId}` : 'soulanova-soulfuel-diary-v1';
export const scannedFoodEntryId = (barcode: string, scanId: string) => `foodscore:${barcode}:${scanId}`;

export function makeScannedFoodEntry(product: FoodProduct, scanId: string, day: string, meal: string): ScannedFoodDiaryEntry {
  const hasServingNutrition = Object.values(product.perServing).some(value => value !== null);
  const servingNutrition = hasServingNutrition ? product.perServing : product.per100g;
  const servingDescription = product.servingSize || (hasServingNutrition ? 'Serving size unavailable' : '100 g');
  return {
    id: scanId, barcode: product.barcode,
    name: product.name || `Food ${product.barcode || ''}`.trim(), brand: product.brand,
    portion: servingDescription, quantity: 1,
    calories: servingNutrition.caloriesKcal, protein: servingNutrition.proteinG,
    carbs: servingNutrition.carbohydratesG, sugar: servingNutrition.sugarsG,
    fiber: servingNutrition.fiberG, saturatedFat: servingNutrition.saturatedFatG,
    sodiumMg: servingNutrition.sodiumMg,
    score: product.score.status === 'scored' ? product.score.score : null,
    scoreBand: product.score.status === 'scored' ? product.score.band : null,
    scoreMethod: product.score.status === 'scored' ? FOOD_SCORE_METHOD_ID : null,
    scoreEvidence: product.score.status === 'scored' ? product.scoreEvidence ?? null : null,
    source: product.provider, sourceAttribution: product.attribution, providerRecordId: product.providerRecordId,
    nutritionStatus: product.dataQuality === 'incomplete' ? 'incomplete' : 'provider-reported',
    syncStatus: 'pending',
    sourceUrl: product.provider === 'Open Food Facts' && product.barcode ? `https://world.openfoodfacts.org/product/${product.barcode}` : null,
    day, meal,
  };
}

/** Save a serving count when serving calories exist; otherwise scale only reported per-100 g nutrients. */
export function makeScannedFoodEntryForAmount(product: FoodProduct, scanId: string, day: string, meal: string, amount: number): ScannedFoodDiaryEntry {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 5000) throw new Error('Enter a valid serving count or gram amount.');
  const servingAvailable = product.perServing.caloriesKcal !== null;
  const nutrients = servingAvailable ? product.perServing : product.per100g;
  const factor = servingAvailable ? amount : amount / 100;
  const scaled = Object.fromEntries(Object.entries(nutrients).map(([key, value]) => [key, value === null ? null : value * factor])) as typeof nutrients;
  return {
    ...makeScannedFoodEntry(product, scanId, day, meal),
    portion: servingAvailable ? `${amount} × ${product.servingSize || 'serving'}` : `${amount} g`,
    quantity: amount,
    calories: scaled.caloriesKcal,
    protein: scaled.proteinG,
    carbs: scaled.carbohydratesG,
    sugar: scaled.sugarsG,
    fiber: scaled.fiberG,
    saturatedFat: scaled.saturatedFatG,
    sodiumMg: scaled.sodiumMg,
  };
}

/** Save exactly the selected quantity/unit calculation, preserving unavailable nutrients. */
export function makeScannedFoodEntryForPortion(product: FoodProduct, scanId: string, day: string, meal: string, portion: CalculatedFoodPortion): ScannedFoodDiaryEntry {
  return {
    ...makeScannedFoodEntry(product, scanId, day, meal),
    portion: portion.description,
    quantity: portion.amount,
    calories: portion.nutrients.caloriesKcal,
    protein: portion.nutrients.proteinG,
    carbs: portion.nutrients.carbohydratesG,
    sugar: portion.nutrients.sugarsG,
    fiber: portion.nutrients.fiberG,
    saturatedFat: portion.nutrients.saturatedFatG,
    sodiumMg: portion.nutrients.sodiumMg,
  };
}

export async function saveScannedFoodOnce(storage: FoodDiaryStorage, memberId: string | null, entry: ScannedFoodDiaryEntry): Promise<{ saved: boolean; entries: Record<string, unknown>[] }> {
  const key = soulFuelDiaryStorageKey(memberId);
  const raw = await storage.getItem(key);
  const current: Record<string, unknown>[] = raw ? JSON.parse(raw) as Record<string, unknown>[] : [];
  if (!Array.isArray(current)) throw new Error('Food diary data is invalid; it was not overwritten.');
  if (current.some(item => item.id === entry.id)) return { saved: false, entries: current };
  const next = [...current, entry as unknown as Record<string, unknown>];
  await storage.setItem(key, JSON.stringify(next));
  return { saved: true, entries: next };
}
