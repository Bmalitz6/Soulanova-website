export type PortionUnit = 'oz' | 'g';

export const GRAMS_PER_OUNCE = 28.349523125;

export function defaultMealPortionUnit(locale = Intl.DateTimeFormat().resolvedOptions().locale): PortionUnit {
  return /(?:^|[-_])US(?:$|[-_])/i.test(locale) || /^en-US$/i.test(locale) ? 'oz' : 'g';
}

export function gramsToPortion(valueInGrams: number, unit: PortionUnit): number {
  if (!Number.isFinite(valueInGrams) || valueInGrams < 0) throw new Error('Portion must be a non-negative number.');
  return unit === 'oz' ? valueInGrams / GRAMS_PER_OUNCE : valueInGrams;
}

export function portionToGrams(value: number, unit: PortionUnit): number {
  if (!Number.isFinite(value) || value < 0) throw new Error('Portion must be a non-negative number.');
  return unit === 'oz' ? value * GRAMS_PER_OUNCE : value;
}

export function parsePortionDescription(value: string): { amount: number; unit: PortionUnit } | null {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(g|grams?|oz|ounces?)$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 2000) return null;
  return { amount, unit: /^g/i.test(match[2]) ? 'g' : 'oz' };
}

export function diaryPortionWeightGrams(portion: string, fallbackQuantity?: number): number | null {
  const parsed = parsePortionDescription(portion);
  const describedGrams = parsed ? portionToGrams(parsed.amount, parsed.unit) : null;
  const canonicalGrams = typeof fallbackQuantity === 'number' && Number.isFinite(fallbackQuantity) && fallbackQuantity >= 1 && fallbackQuantity <= 2000 ? fallbackQuantity : null;
  // Rounded labels (for example 8.8 oz) can differ slightly from the exact gram
  // quantity stored for nutrient math. Keep that canonical quantity when it fits
  // the label's display-rounding window.
  const tolerance = parsed?.unit === 'oz' ? GRAMS_PER_OUNCE * 0.05 : 0.5;
  const grams = describedGrams !== null && canonicalGrams !== null && Math.abs(describedGrams - canonicalGrams) <= tolerance
    ? canonicalGrams
    : describedGrams ?? canonicalGrams;
  return typeof grams === 'number' && Number.isFinite(grams) && grams >= 1 && grams <= 2000 ? grams : null;
}

export function displayDiaryPortion(portion: string, locale?: string): string {
  const parsed = parsePortionDescription(portion);
  return parsed ? formatPortion(portionToGrams(parsed.amount, parsed.unit), defaultMealPortionUnit(locale)) : portion;
}

export function formatPortion(valueInGrams: number, unit: PortionUnit): string {
  const amount = gramsToPortion(valueInGrams, unit);
  return `${Number(amount.toFixed(unit === 'oz' ? 1 : 0)).toLocaleString()} ${unit}`;
}
