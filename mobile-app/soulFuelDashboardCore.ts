import { calculateDiaryTotals, type MemberNutritionGoals } from './foodDiaryUiCore.ts';

export const SOULFUEL_WATER_ML_PER_FL_OZ = 29.5735295625;

export type SoulFuelDashboardEntry = {
  id: string;
  name: string;
  portion: string;
  day: string;
  meal: string;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber?: number | null;
  water?: number | null;
  nutritionStatus?: 'verified' | 'provider-reported' | 'user-supplied' | 'estimated' | 'member-confirmed-estimate' | 'incomplete';
};

export function calculateSoulFuelDashboard(entries: readonly SoulFuelDashboardEntry[], day: string, goals: MemberNutritionGoals = {}) {
  const dayEntries = entries.filter(entry => entry.day === day);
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

function hasIncompleteNutrition(entry: SoulFuelDashboardEntry) {
  return entry.nutritionStatus === 'incomplete' || [entry.calories, entry.protein, entry.carbs, entry.fat, entry.fiber].some(value => typeof value !== 'number' || !Number.isFinite(value));
}
