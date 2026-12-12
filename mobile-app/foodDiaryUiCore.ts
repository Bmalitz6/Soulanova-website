import type { LocalDiarySyncEntry } from './foodDiarySyncCore.ts';

export const FAVORITES_KEY_PREFIX = 'soulanova-soulfuel-favorites-v1:';
export const SAVED_MEALS_KEY_PREFIX = 'soulanova-soulfuel-saved-meals-v1:';
export const SAVED_RECIPES_KEY_PREFIX = 'soulanova-soulfuel-saved-recipes-v1:';
export const GOALS_KEY_PREFIX = 'soulanova-soulfuel-goals-v1:';
export const GOAL_PROFILE_KEY_PREFIX = 'soulanova-soulfuel-goal-profile-v1:';

export function toggleSavedRecipeId(recipeIds: readonly string[], recipeId: string): string[] {
  if (!recipeId.trim()) throw new Error('Choose a recipe to save.');
  const current = [...new Set(recipeIds.filter(id => typeof id === 'string' && id.trim()))];
  return current.includes(recipeId) ? current.filter(id => id !== recipeId) : [recipeId, ...current];
}

export function memberStorageKey(prefix: string, memberId: string | null): string {
  if (!memberId) throw new Error('Sign in to save this to your member account.');
  return `${prefix}${memberId}`;
}

export type MemberNutritionGoals = Partial<Record<'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'water', number>>;
type GoalStorage = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<void> };
export async function loadMemberNutritionGoals(storage: Pick<GoalStorage, 'getItem'>, memberId: string): Promise<MemberNutritionGoals> {
  const raw = await storage.getItem(memberStorageKey(GOALS_KEY_PREFIX, memberId));
  if (!raw) return {};
  try { const parsed = JSON.parse(raw) as MemberNutritionGoals; return validateMemberGoalValues(parsed).valid ? parsed : {}; }
  catch { return {}; }
}
export async function saveMemberNutritionGoals(storage: Pick<GoalStorage, 'setItem'>, memberId: string, goals: MemberNutritionGoals): Promise<void> {
  const validation = validateMemberGoalValues(goals);
  if (!validation.valid) throw new Error(validation.message);
  await storage.setItem(memberStorageKey(GOALS_KEY_PREFIX, memberId), JSON.stringify(goals));
}
export function applyRecommendedGoalSet(current: MemberNutritionGoals, recommended: Required<Pick<MemberNutritionGoals, 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber'>>): MemberNutritionGoals {
  return { ...current, ...recommended };
}
export function prefillGoalDraft(targets: Partial<MemberNutritionGoals>): Record<'calories' | 'protein' | 'carbs' | 'fat' | 'fiber', string> {
  return Object.fromEntries((['calories', 'protein', 'carbs', 'fat', 'fiber'] as const).map(key => [key, targets[key] == null ? '' : String(targets[key])])) as Record<'calories' | 'protein' | 'carbs' | 'fat' | 'fiber', string>;
}

export type TrackedNutrients = 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'water';
export function validateMemberEnteredGoals(goals: Partial<Record<TrackedNutrients, number>>) {
  const limits: Record<TrackedNutrients, number> = { calories: 50000, protein: 10000, carbs: 10000, fat: 10000, fiber: 10000, water: 100000 };
  for (const [key, value] of Object.entries(goals) as [TrackedNutrients, number][]) {
    if (!['calories', 'protein', 'carbs', 'fat', 'fiber', 'water'].includes(key) || !Number.isFinite(value) || value < 0 || value > limits[key] || (key === 'calories' && value === 0)) {
      return { valid: false as const, message: 'Enter nonnegative daily targets within the input limits. A calorie target must be greater than zero.' };
    }
  }
  const { calories, protein, carbs, fat } = goals;
  if (calories !== undefined && protein !== undefined && carbs !== undefined && fat !== undefined) {
    const macroCalories = protein * 4 + carbs * 4 + fat * 9;
    // Whole-gram rounding in 4/4/9 macro targets can create a small difference.
    // Accept ordinary rounding while still rejecting materially inconsistent targets.
    if (Math.abs(macroCalories - calories) > Math.max(15, calories * 0.01)) {
      return { valid: false as const, message: 'Calories do not reconcile with the entered protein, carbohydrate and fat values. Adjust them or leave a macro blank.' };
    }
  }
  return { valid: true as const };
}

/** Input validity is independent of 4/4/9 rounding and personal recommendations. */
export function validateMemberGoalValues(goals: Partial<Record<TrackedNutrients, number>>) {
  const limits: Record<TrackedNutrients, number> = { calories: 50000, protein: 10000, carbs: 10000, fat: 10000, fiber: 10000, water: 100000 };
  for (const [key, value] of Object.entries(goals) as [TrackedNutrients, number][]) {
    if (!['calories', 'protein', 'carbs', 'fat', 'fiber', 'water'].includes(key) || !Number.isFinite(value) || value < 0 || value > limits[key] || (key === 'calories' && value === 0)) {
      return { valid: false as const, message: 'Enter nonnegative daily targets within the input limits. A calorie target must be greater than zero.' };
    }
  }
  return { valid: true as const };
}

export function macroEnergyDifference(goals: Partial<Record<TrackedNutrients, number>>) {
  if (goals.calories === undefined || goals.protein === undefined || goals.carbs === undefined || goals.fat === undefined) return null;
  return Math.round(goals.protein * 4 + goals.carbs * 4 + goals.fat * 9 - goals.calories);
}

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
