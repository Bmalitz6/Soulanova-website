import type { FoodProduct } from './openFoodFacts.ts';
import type { LocalDiarySyncEntry } from './foodDiarySyncCore.ts';
import { scaleNutrition } from './foodDataCore.ts';

export type DevelopmentMealCandidate = { id: string; name: string; estimatedGrams: number };
export type DevelopmentMealReviewRow = DevelopmentMealCandidate & {
  product: FoodProduct | null;
  message: string | null;
};

/** Synthetic names and portions only. These are never represented as detected from a photo. */
export const DEVELOPMENT_MEAL_MOCK_CANDIDATES: readonly DevelopmentMealCandidate[] = [
  { id: 'dev-meal-banana', name: 'Banana, raw', estimatedGrams: 100 },
  { id: 'dev-meal-oats', name: 'Oats, cooked', estimatedGrams: 150 },
  { id: 'dev-meal-brown-rice', name: 'Brown rice, cooked', estimatedGrams: 120 },
];

export function createDevelopmentMealReviewRows(): DevelopmentMealReviewRow[] {
  return DEVELOPMENT_MEAL_MOCK_CANDIDATES.map(candidate => ({
    ...candidate, product: null, message: 'Review or correct the label, then search USDA. No provider call has been made.',
  }));
}

export function createDevelopmentMealReviewRow(id: string): DevelopmentMealReviewRow {
  return { id, name: '', estimatedGrams: 100, product: null, message: 'Enter a food label, then search USDA.' };
}

function foodWords(value: string): string[] {
  return value.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    .map(word => word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word);
}

/** Accept only a meaningfully similar generic USDA food; never use an unrelated branded fallback. */
export function selectDevelopmentUsdaMatch(query: string, products: readonly FoodProduct[]): FoodProduct | null {
  const queryWords = [...new Set(foodWords(query))];
  if (!queryWords.length) return null;
  const matches = products.filter(product => product.provider === 'USDA FoodData Central'
    && !String(product.fdcDataType || '').toLowerCase().includes('branded'))
    .map(product => {
      const nameWords = new Set(foodWords(product.name));
      const overlap = queryWords.filter(word => nameWords.has(word)).length / queryWords.length;
      const genericRank = /foundation/i.test(product.fdcDataType || '') ? 3
        : /sr legacy/i.test(product.fdcDataType || '') ? 2
          : /survey|fndds/i.test(product.fdcDataType || '') ? 1 : 0;
      return { product, overlap, genericRank };
    })
    .filter(item => item.overlap >= 0.5)
    .sort((a, b) => b.overlap - a.overlap || b.genericRank - a.genericRank);
  return matches[0]?.product ?? null;
}

export function scaleDevelopmentUsdaEstimate(product: FoodProduct, grams: number): Omit<LocalDiarySyncEntry, 'id' | 'day' | 'meal' | 'syncStatus'> {
  if (product.provider !== 'USDA FoodData Central') throw new Error('Development photo estimates require a USDA FoodData Central match.');
  if (!Number.isFinite(grams) || grams < 1 || grams > 2000) throw new Error('Enter an estimated portion from 1 to 2,000 grams.');
  const scaled = scaleNutrition(product.per100g, grams / 100);
  return {
    name: product.name,
    portion: `${round(grams)} g estimated portion`,
    calories: roundNullable(scaled.caloriesKcal),
    protein: roundNullable(scaled.proteinG),
    carbs: roundNullable(scaled.carbohydratesG),
    fat: roundNullable(scaled.fatG),
    sugar: roundNullable(scaled.sugarsG),
    fiber: roundNullable(scaled.fiberG),
    sodiumMg: roundNullable(scaled.sodiumMg),
    source: 'USDA FoodData Central',
    nutritionStatus: 'estimated',
    sourceAttribution: `${product.attribution} Development mock portion estimate (${round(grams)} g); nutrition is scaled from provider-reported per-100 g values and remains an estimate.`,
    providerRecordId: product.providerRecordId,
    quantity: 1,
  };
}

function round(value: number): number { return Math.round(value * 10) / 10; }
function roundNullable(value: number | null): number | null { return value === null ? null : round(value); }
