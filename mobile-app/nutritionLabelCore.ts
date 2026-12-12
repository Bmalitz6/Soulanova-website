import { validateMealScanAllowance, type MealScanAllowance } from './soulFuelMealRecognitionCore.ts';

export const NUTRITION_LABEL_FIELD_KEYS = ['caloriesKcal','totalFatG','saturatedFatG','transFatG','cholesterolMg','sodiumMg','totalCarbohydratesG','dietaryFiberG','totalSugarsG','addedSugarsG','proteinG'] as const;
export type NutritionLabelFieldKey = typeof NUTRITION_LABEL_FIELD_KEYS[number];
export type NutritionLabelValue = { value: number | null; printedText: string | null; confidence: number | null };
export type NutritionLabelTranscription = {
  productName: string | null;
  servingSizeText: string | null;
  servingSizeGrams: number | null;
  servingsPerContainerText: string | null;
  nutrientsPerServing: Record<NutritionLabelFieldKey, NutritionLabelValue>;
  scanAllowance?: MealScanAllowance;
  disclaimer: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
function parseLabelValue(value: unknown): NutritionLabelValue | null {
  if (value === null || value === undefined) return { value: null, printedText: null, confidence: null };
  const field = typeof value === 'number' ? { value, printedText: null, confidence: null } : value;
  if (!isRecord(field)) return null;
  const numeric = field.value;
  if (numeric !== null && (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric < 0 || numeric > 100000)) return null;
  const printedText = field.printedText === undefined || field.printedText === null ? null : typeof field.printedText === 'string' && field.printedText.length <= 40 ? field.printedText : undefined;
  const confidence = field.confidence === undefined || field.confidence === null ? null : typeof field.confidence === 'number' && Number.isFinite(field.confidence) && field.confidence >= 0 && field.confidence <= 1 ? field.confidence : undefined;
  if (printedText === undefined || confidence === undefined) return null;
  return { value: numeric as number | null, printedText, confidence };
}

/** Strict, nullable parser for OCR that may only transcribe what the panel shows. */
export function validateNutritionLabelTranscription(value: unknown): NutritionLabelTranscription | null {
  if (!isRecord(value) || value.status !== 'label_transcribed' || !isRecord(value.label)) return null;
  const label = value.label;
  const textField = (item: unknown, max: number) => item === null || item === undefined ? null : typeof item === 'string' && item.trim().length > 0 && item.length <= max ? item.trim() : undefined;
  const productName = textField(label.productName, 120);
  const servingSizeText = textField(label.servingSizeText, 80);
  const servingsPerContainerText = textField(label.servingsPerContainerText, 40);
  const servingSizeGrams = label.servingSizeGrams === null || label.servingSizeGrams === undefined ? null : typeof label.servingSizeGrams === 'number' && Number.isFinite(label.servingSizeGrams) && label.servingSizeGrams > 0 && label.servingSizeGrams <= 2000 ? label.servingSizeGrams : undefined;
  if (productName === undefined || servingSizeText === undefined || servingsPerContainerText === undefined || servingSizeGrams === undefined || !isRecord(label.nutrientsPerServing)) return null;
  const sourceNutrients = label.nutrientsPerServing as Record<string, unknown>;
  const nutrients = Object.fromEntries(NUTRITION_LABEL_FIELD_KEYS.map(key => [key, parseLabelValue(sourceNutrients[key])])) as NutritionLabelTranscription['nutrientsPerServing'];
  if (NUTRITION_LABEL_FIELD_KEYS.some(key => nutrients[key] === null) ||
      !NUTRITION_LABEL_FIELD_KEYS.some(key => nutrients[key].value !== null || nutrients[key].printedText !== null)) return null;
  const disclaimer = typeof value.disclaimer === 'string' && value.disclaimer.length <= 500 ? value.disclaimer : 'Values were transcribed from the visible package label. Review and correct them before saving.';
  const scanAllowance = validateMealScanAllowance(value.scanAllowance) || undefined;
  return { productName, servingSizeText, servingSizeGrams, servingsPerContainerText, nutrientsPerServing: nutrients, scanAllowance, disclaimer };
}

export function nutritionLabelValues(transcription: NutritionLabelTranscription): Record<NutritionLabelFieldKey, number | null> {
  return Object.fromEntries(NUTRITION_LABEL_FIELD_KEYS.map(key => [key, transcription.nutrientsPerServing[key].value])) as Record<NutritionLabelFieldKey, number | null>;
}

export function nutritionLabelConfidence(transcription: NutritionLabelTranscription): Record<NutritionLabelFieldKey, number | null> {
  return Object.fromEntries(NUTRITION_LABEL_FIELD_KEYS.map(key => [key, transcription.nutrientsPerServing[key].confidence])) as Record<NutritionLabelFieldKey, number | null>;
}

/** Maps the member-reviewed form values back to the label's complete field set. */
export function reviewedNutritionLabelValues(values: Record<string, string>): Record<NutritionLabelFieldKey, number | null> {
  const formKeys: Record<NutritionLabelFieldKey, string> = {
    caloriesKcal: 'calories', totalFatG: 'fat', saturatedFatG: 'saturatedFat', transFatG: 'transFat',
    cholesterolMg: 'cholesterol', sodiumMg: 'sodium', totalCarbohydratesG: 'carbs', dietaryFiberG: 'fiber',
    totalSugarsG: 'sugar', addedSugarsG: 'addedSugar', proteinG: 'protein',
  };
  return Object.fromEntries(NUTRITION_LABEL_FIELD_KEYS.map(key => {
    const text = (values[formKeys[key]] || '').trim();
    if (!text) return [key, null];
    const parsed = Number(text);
    return [key, Number.isFinite(parsed) && parsed >= 0 && parsed <= 100000 ? parsed : null];
  })) as Record<NutritionLabelFieldKey, number | null>;
}

/** Keep OCR confidence only for values the member left unchanged. */
export function reviewedNutritionLabelConfidence(original: NutritionLabelTranscription, reviewed: Record<NutritionLabelFieldKey, number | null>): Record<NutritionLabelFieldKey, number | null> {
  return Object.fromEntries(NUTRITION_LABEL_FIELD_KEYS.map(key => {
    const originalValue = original.nutrientsPerServing[key];
    return [key, originalValue.value === reviewed[key] ? originalValue.confidence : null];
  })) as Record<NutritionLabelFieldKey, number | null>;
}
