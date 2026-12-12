export const SOULFUEL_MEAL_CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;
export type SoulFuelMealCategory = typeof SOULFUEL_MEAL_CATEGORIES[number];

export type FoodDiaryPresentationEntry = { meal?: unknown };

/** Show meal cards only when they contain today's entries; keep empty meals as a compact hint. */
export function foodDiaryMealSections<T extends FoodDiaryPresentationEntry>(entries: readonly T[]) {
  const populated = SOULFUEL_MEAL_CATEGORIES.flatMap(meal => {
    const foods = entries.filter(entry => entry.meal === meal);
    return foods.length ? [{ meal, entries: foods }] : [];
  });
  const emptyMeals = SOULFUEL_MEAL_CATEGORIES.filter(meal => !entries.some(entry => entry.meal === meal));
  return { populated, emptyMeals };
}
