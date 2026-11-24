import type { LocalDiarySyncEntry } from './foodDiarySyncCore.ts';

export const FAVORITES_KEY_PREFIX = 'soulanova-soulfuel-favorites-v1:';
export const SAVED_MEALS_KEY_PREFIX = 'soulanova-soulfuel-saved-meals-v1:';
export const GOALS_KEY_PREFIX = 'soulanova-soulfuel-goals-v1:';

export function memberStorageKey(prefix: string, memberId: string | null): string {
  if (!memberId) throw new Error('Sign in to save this to your member account.');
  return `${prefix}${memberId}`;
}

export type TrackedNutrients = 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'water';
export function calculateDiaryTotals(entries: readonly LocalDiarySyncEntry[], day: string) {
  const totals: Record<TrackedNutrients, number> = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, water: 0 };
  const counts: Record<TrackedNutrients, number> = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, water: 0 };
  for (const entry of entries) {
    if (entry.day !== day || !['verified', 'provider-reported', 'user-supplied', 'member-confirmed-estimate', 'incomplete'].includes(String(entry.nutritionStatus))) continue;
    for (const key of Object.keys(totals) as TrackedNutrients[]) {
      const amount = entry[key];
      if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0) {
        totals[key] += amount;
        counts[key] += 1;
      }
    }
  }
  return { totals, counts };
}

export function progressRatio(value: number, goal: number | null | undefined): number | null {
  if (!Number.isFinite(value) || value < 0 || typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0) return null;
  return Math.min(1, value / goal);
}

export function previousDayKey(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() - 1);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function nextDayKey(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + 1);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function makeFoodEntryId(random = Math.random): string {
  const hex = (size: number) => Array.from({ length: size }, () => Math.floor(random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
}

export function scaleEntryNutrients<T extends LocalDiarySyncEntry>(entry: T, nextQuantity: number, currentQuantity = 1): T {
  if (!Number.isFinite(nextQuantity) || nextQuantity <= 0 || !Number.isFinite(currentQuantity) || currentQuantity <= 0) throw new Error('Enter a serving amount greater than zero.');
  const factor = nextQuantity / currentQuantity;
  return {
    ...entry,
    calories: entry.calories === null ? null : entry.calories * factor,
    protein: entry.protein === null ? null : entry.protein * factor,
    carbs: entry.carbs === null ? null : entry.carbs * factor,
    fat: entry.fat === null ? null : entry.fat * factor,
    sugar: entry.sugar === null || entry.sugar === undefined ? entry.sugar : entry.sugar * factor,
    fiber: entry.fiber === null || entry.fiber === undefined ? entry.fiber : entry.fiber * factor,
    sodiumMg: entry.sodiumMg === null || entry.sodiumMg === undefined ? entry.sodiumMg : entry.sodiumMg * factor,
    water: entry.water === null || entry.water === undefined ? entry.water : entry.water * factor,
    quantity: nextQuantity,
    syncStatus: 'pending',
  } as T;
}
