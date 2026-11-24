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
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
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
    const numeric = ['calories', 'protein', 'carbs', 'fat', 'fiber'] as const;
    if (!name || !portion || numeric.some(key => item[key] !== null && (typeof item[key] !== 'number' || !Number.isFinite(item[key]) || (item[key] as number) < 0 || (item[key] as number) > 3000))) return null;
    if (typeof item.estimatedGrams !== 'number' || item.estimatedGrams < 1 || item.estimatedGrams > 2000) return null;
    if (!['low', 'medium', 'high'].includes(String(item.confidence))) return null;
    const nutrient = (key: typeof numeric[number]) => item[key] === null ? null : round(item[key] as number);
    estimates.push({ name, portion, estimatedGrams: Math.round(item.estimatedGrams), calories: nutrient('calories'), protein: nutrient('protein'), carbs: nutrient('carbs'), fat: nutrient('fat'), fiber: nutrient('fiber'), confidence: item.confidence as MealEstimate['confidence'] });
  }
  return estimates;
}

export type MealReview = { id: string; estimate: MealEstimate; name: string; grams: number };

export function scaleMealEstimate(estimate: MealEstimate, grams: number) {
  if (!Number.isFinite(grams) || grams < 1 || grams > 2000) throw new Error('Enter a portion from 1 to 2,000 grams.');
  const factor = grams / estimate.estimatedGrams;
  const scale = (value: number | null) => value === null ? null : round(value * factor);
  return { calories: scale(estimate.calories), protein: scale(estimate.protein), carbs: scale(estimate.carbs), fat: scale(estimate.fat), fiber: scale(estimate.fiber) };
}

export function canApplyMealRecognitionResult(requestMemberId: string, activeMemberId: string | null) {
  return Boolean(requestMemberId && activeMemberId === requestMemberId);
}

function requestEntryId(requestId: string, index: number) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) || index < 0 || index > MEAL_SCAN_MAX_LINES - 1) throw new Error('Invalid meal review identifier.');
  // Stable IDs make duplicate confirmation/retries idempotent in the existing diary upsert.
  return `${requestId.slice(0, 24)}${index.toString(16).padStart(12, '0')}`;
}

export function confirmedMealReviewsToDiaryEntries(rows: readonly MealReview[], requestId: string, day: string, meal: string) {
  if (!rows.length || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snacks'].includes(meal)) throw new Error('Choose a valid diary day and meal.');
  if (rows.length > MEAL_SCAN_MAX_LINES || rows.some(row => !row.name.trim() || !Number.isFinite(row.grams) || row.grams < 1 || row.grams > 2000)) throw new Error('Review every food name and portion before saving.');
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Remove duplicate food rows before saving.');
  return rows.map((row, index) => {
    const corrected = row.name.trim() !== row.estimate.name;
    const scaled = corrected ? null : scaleMealEstimate(row.estimate, row.grams);
    return { id: requestEntryId(requestId, index), name: row.name.trim(), day, meal: meal === 'Snacks' ? 'Snack' : meal, portion: `${Math.round(row.grams)} g`, quantity: Math.round(row.grams),
      calories: scaled?.calories ?? null, protein: scaled?.protein ?? null, carbs: scaled?.carbs ?? null, fat: scaled?.fat ?? null, fiber: scaled?.fiber ?? null,
      source: corrected ? 'Member-corrected photo label' : 'AI photo estimate', nutritionStatus: corrected ? 'incomplete' as const : 'member-confirmed-estimate' as const, syncStatus: 'pending' as const,
      sourceAttribution: corrected
        ? `Member corrected AI photo label (original estimate: ${row.estimate.name}); AI nutrients cleared because they may not describe the corrected food. Nutrition is unavailable until entered or matched to a verified source.`
        : `AI visual estimate, ${row.estimate.confidence} confidence; member-confirmed approximate ${Math.round(row.grams)} g portion. Not label-verified or medical advice.` };
  });
}

function round(value: number) { return Math.round(value * 10) / 10; }
