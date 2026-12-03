import { calculateDiaryTotals, type MemberNutritionGoals } from './foodDiaryUiCore.ts';
import { foodNutritionCategoryMatches, foodNutritionValuesMatch, scaleUsdaNutrition } from './soulFuelMealRecognitionCore.ts';
import { diaryPortionWeightGrams } from './mealPortionUnits.ts';

export const SOULFUEL_WATER_ML_PER_FL_OZ = 29.5735295625;

export type SoulFuelDashboardEntry = {
  id: string;
  name: string;
  portion: string;
  day: string;
  meal: string;
  quantity?: number;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber?: number | null;
  water?: number | null;
  nutritionStatus?: 'verified' | 'provider-reported' | 'user-supplied' | 'estimated' | 'member-confirmed-estimate' | 'incomplete';
  source?: string;
  providerRecordId?: string | null;
  nutritionSource?: string | null;
  nutritionBasis?: string | null;
  nutritionDataType?: string | null;
  nutritionRecordName?: string | null;
  nutritionBasisValues?: Record<string, number | null> | null;
};

export function calculateSoulFuelDashboard(entries: readonly SoulFuelDashboardEntry[], day: string, goals: MemberNutritionGoals = {}) {
  const dayEntries = entries.filter(entry => entry.day === day).map(resolveDiaryNutritionFromUsda);
  const { totals, counts } = calculateDiaryTotals(dayEntries, day);
  const meals = (['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const).map(meal => {
    const items = dayEntries.filter(entry => entry.meal === meal);
    const calories = items.reduce((sum, entry) => sum + (typeof entry.calories === 'number' && Number.isFinite(entry.calories) ? entry.calories : 0), 0);
    return {
      meal,
      calories: items.some(entry => typeof entry.calories === 'number' && Number.isFinite(entry.calories)) ? Math.round(calories) : null,
      itemCount: items.length,
      incompleteCount: items.filter(hasIncompleteNutrition).length,
    };
  });
  const waterMl = totals.water;
  return {
    totals,
    counts,
    meals,
    incompleteCount: dayEntries.filter(hasIncompleteNutrition).length,
    caloriesRemaining: typeof goals.calories === 'number' ? Math.round(goals.calories - totals.calories) : null,
    waterMl,
    waterFlOz: Math.round((waterMl / SOULFUEL_WATER_ML_PER_FL_OZ) * 10) / 10,
    waterGoalFlOz: typeof goals.water === 'number' ? Math.round((goals.water / SOULFUEL_WATER_ML_PER_FL_OZ) * 10) / 10 : null,
  };
}

/** Recompute existing photo rows from retained USDA provenance without mutating storage. */
export function resolveDiaryNutritionFromUsda<T extends SoulFuelDashboardEntry>(entry: T): T {
  if (entry.source !== 'AI photo estimate' || !entry.providerRecordId || entry.nutritionSource !== 'USDA FoodData Central') return entry;
  const recordName = entry.nutritionRecordName;
  const basis = entry.nutritionBasisValues;
  const grams = diaryPortionWeightGrams(entry.portion, Number(entry.quantity));
  const validType = ['Foundation', 'SR Legacy', 'Survey (FNDDS)'].includes(String(entry.nutritionDataType));
  const validBasis = Boolean(basis && ['caloriesKcal', 'proteinG', 'carbohydratesG', 'fatG', 'fiberG'].every(key => basis[key] === null || (typeof basis[key] === 'number' && Number.isFinite(basis[key]) && basis[key]! >= 0)) && Object.values(basis).some(value => typeof value === 'number'));
  const categoryMatch = typeof recordName === 'string' && foodNutritionCategoryMatches(entry.name, recordName);
  const valuesMatch = validBasis && foodNutritionValuesMatch(entry.name, { proteinG: typeof basis?.proteinG === 'number' ? basis.proteinG : null, carbohydratesG: typeof basis?.carbohydratesG === 'number' ? basis.carbohydratesG : null });
  if (!validType || !validBasis || !categoryMatch || !valuesMatch || grams === null) {
    return { ...entry, calories: null, protein: null, carbs: null, fat: null, fiber: null, nutritionStatus: 'incomplete' };
  }
  const nutrition = {
    status: 'usda_matched' as const, source: 'USDA FoodData Central' as const, foodId: entry.providerRecordId,
    recordName, dataType: entry.nutritionDataType as 'Foundation' | 'SR Legacy' | 'Survey (FNDDS)',
    basis: 'per_100g' as const, estimatedPortionGrams: Math.round(grams),
    nutrientsPer100g: {
      caloriesKcal: basis!.caloriesKcal ?? null, proteinG: basis!.proteinG ?? null,
      carbohydratesG: basis!.carbohydratesG ?? null, fatG: basis!.fatG ?? null, fiberG: basis!.fiberG ?? null,
    },
  };
  const scaled = scaleUsdaNutrition(nutrition, grams);
  return { ...entry, ...scaled };
}

function hasIncompleteNutrition(entry: SoulFuelDashboardEntry) {
  return entry.nutritionStatus === 'incomplete' || [entry.calories, entry.protein, entry.carbs, entry.fat, entry.fiber].some(value => typeof value !== 'number' || !Number.isFinite(value));
}
