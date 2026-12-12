export const NUTRITION_SUMMARY_PREFERENCE_PREFIX = 'soulanova-soulfuel-nutrition-summary-visible-v1:';
export type NutritionSummaryStorage = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<void> };

export function nutritionSummaryPreferenceKey(memberId: string | null): string {
  if (!memberId) throw new Error('Sign in to save Dashboard preferences.');
  return `${NUTRITION_SUMMARY_PREFERENCE_PREFIX}${memberId}`;
}

export async function loadNutritionSummaryVisible(storage: Pick<NutritionSummaryStorage, 'getItem'>, memberId: string): Promise<boolean> {
  const value = await storage.getItem(nutritionSummaryPreferenceKey(memberId));
  if (value === null) return true;
  try { const parsed: unknown = JSON.parse(value); return parsed === false ? false : true; }
  catch { return true; }
}

export async function saveNutritionSummaryVisible(storage: Pick<NutritionSummaryStorage, 'setItem'>, memberId: string, visible: boolean): Promise<void> {
  await storage.setItem(nutritionSummaryPreferenceKey(memberId), JSON.stringify(visible));
}
