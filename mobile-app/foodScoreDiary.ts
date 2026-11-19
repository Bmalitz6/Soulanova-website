import type { FoodProduct } from './openFoodFacts.ts';

export type FoodDiaryStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type ScannedFoodDiaryEntry = {
  id: string; barcode: string | null; name: string; brand: string | null; portion: string;
  calories: number | null; protein: number | null; carbs: number | null; sugar: number | null;
  fiber: number | null; saturatedFat: number | null; sodiumMg: number | null;
  score: number | null; scoreBand: string | null; source: 'Open Food Facts' | 'USDA FoodData Central';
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
    portion: servingDescription,
    calories: servingNutrition.caloriesKcal, protein: servingNutrition.proteinG,
    carbs: servingNutrition.carbohydratesG, sugar: servingNutrition.sugarsG,
    fiber: servingNutrition.fiberG, saturatedFat: servingNutrition.saturatedFatG,
    sodiumMg: servingNutrition.sodiumMg,
    score: product.score.status === 'scored' ? product.score.score : null,
    scoreBand: product.score.status === 'scored' ? product.score.band : null,
    source: product.provider, sourceAttribution: product.attribution, providerRecordId: product.providerRecordId,
    nutritionStatus: product.dataQuality === 'incomplete' ? 'incomplete' : 'provider-reported',
    syncStatus: 'pending',
    sourceUrl: product.provider === 'Open Food Facts' && product.barcode ? `https://world.openfoodfacts.org/product/${product.barcode}` : null,
    day, meal,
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
