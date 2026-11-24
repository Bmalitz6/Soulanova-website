import type { LocalDiarySyncEntry } from './foodDiarySyncCore';

export const MEAL_SCAN_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MEAL_SCAN_MAX_LINES = 6;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type MealRecognitionInput = {
  requestId: string;
  imageMimeType: string;
  imageBase64: string;
  processingConsent: boolean;
};

export type MealEstimate = {
  name: string;
  portion: string;
  estimatedGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  confidence: 'low' | 'medium' | 'high';
};

export function validateMealRecognitionInput(value: unknown): MealRecognitionInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (Object.keys(item).some(key => !['requestId', 'imageMimeType', 'imageBase64', 'processingConsent'].includes(key))) return null;
  if (item.processingConsent !== true || typeof item.requestId !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(item.requestId)) return null;
  if (typeof item.imageMimeType !== 'string' || !imageTypes.has(item.imageMimeType)) return null;
  if (typeof item.imageBase64 !== 'string' || item.imageBase64.length < 64 || item.imageBase64.length > Math.ceil(MEAL_SCAN_MAX_IMAGE_BYTES * 4 / 3) + 8) return null;
  const base64 = item.imageBase64.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, '');
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return null;
  const bytes = Math.floor(base64.length * 3 / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (bytes < 32 || bytes > MEAL_SCAN_MAX_IMAGE_BYTES) return null;
  return { requestId: item.requestId, imageMimeType: item.imageMimeType, imageBase64: base64, processingConsent: true };
}

export function validateMealEstimates(value: unknown): MealEstimate[] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const foods = (value as Record<string, unknown>).foods;
  if (!Array.isArray(foods) || foods.length < 1 || foods.length > MEAL_SCAN_MAX_LINES) return null;
  const estimates: MealEstimate[] = [];
  for (const row of foods) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    const item = row as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '';
    const portion = typeof item.portion === 'string' ? item.portion.trim().slice(0, 80) : '';
    const numeric = ['estimatedGrams', 'calories', 'protein', 'carbs', 'fat', 'fiber'] as const;
    if (!name || !portion || numeric.some(key => typeof item[key] !== 'number' || !Number.isFinite(item[key]) || (item[key] as number) < 0 || (item[key] as number) > 3000)) return null;
    if (typeof item.estimatedGrams !== 'number' || item.estimatedGrams < 1 || item.estimatedGrams > 2000) return null;
    if (!['low', 'medium', 'high'].includes(String(item.confidence))) return null;
    estimates.push({ name, portion, estimatedGrams: Math.round(item.estimatedGrams), calories: round(item.calories as number), protein: round(item.protein as number), carbs: round(item.carbs as number), fat: round(item.fat as number), fiber: round(item.fiber as number), confidence: item.confidence as MealEstimate['confidence'] });
  }
  return estimates;
}

export function mealEstimatesToDiaryEntries(estimates: readonly MealEstimate[], day: string, meal: string, idFactory: () => string): LocalDiarySyncEntry[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snacks'].includes(meal)) throw new Error('Choose a valid diary day and meal.');
  return estimates.map(item => ({ id: idFactory(), name: item.name, day, meal: meal === 'Snacks' ? 'Snack' : meal, portion: item.portion, quantity: 1,
    calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat, fiber: item.fiber,
    source: 'AI photo estimate', nutritionStatus: 'estimated', syncStatus: 'local-only',
    sourceAttribution: `AI estimate, ${item.confidence} visual confidence; member review required. Approximate ${item.estimatedGrams} g portion. Not label-verified or medical advice.` }));
}

function round(value: number) { return Math.round(value * 10) / 10; }
