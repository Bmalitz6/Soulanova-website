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

export function formatPortion(valueInGrams: number, unit: PortionUnit): string {
  const amount = gramsToPortion(valueInGrams, unit);
  return `${Number(amount.toFixed(unit === 'oz' ? 1 : 0)).toLocaleString()} ${unit}`;
}
