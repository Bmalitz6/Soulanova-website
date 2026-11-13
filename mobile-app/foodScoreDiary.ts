import type { FoodProduct } from './openFoodFacts.ts';

export type FoodDiaryStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type ScannedFoodDiaryEntry = {
  id: string; barcode: string; name: string; brand: string | null; portion: string;
  calories: number | null; protein: number | null; carbs: number | null; sugar: number | null;
  fiber: number | null; saturatedFat: number | null; sodiumMg: number | null;
  score: number | null; scoreBand: string | null; source: 'Open Food Facts'; sourceUrl: string; day: string; meal: string;
};

export const soulFuelDiaryStorageKey = (memberId: string | null) => memberId ? `soulanova-soulfuel-diary-v2:${memberId}` : 'soulanova-soulfuel-diary-v1';
export const scannedFoodEntryId = (barcode: string, scanId: string) => `foodscore:${barcode}:${scanId}`;

export function makeScannedFoodEntry(product: FoodProduct, scanId: string, day: string, meal: string): ScannedFoodDiaryEntry {
  return {
    id: scannedFoodEntryId(product.barcode, scanId), barcode: product.barcode,
    name: product.name || `Food ${product.barcode}`, brand: product.brand,
    portion: product.servingSize || 'Serving size unavailable',
    calories: product.perServing.caloriesKcal, protein: product.perServing.proteinG,
    carbs: product.perServing.carbohydratesG, sugar: product.perServing.sugarsG,
    fiber: product.perServing.fiberG, saturatedFat: product.perServing.saturatedFatG,
    sodiumMg: product.perServing.sodiumMg,
    score: product.score.status === 'scored' ? product.score.score : null,
    scoreBand: product.score.status === 'scored' ? product.score.band : null,
    source: 'Open Food Facts', sourceUrl: `https://world.openfoodfacts.org/product/${product.barcode}`,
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
