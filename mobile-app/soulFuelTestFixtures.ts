import type { LocalDiarySyncEntry } from './foodDiarySyncCore';

export type MealPhotoFixtureLine = {
  id: string;
  name: string;
  portion: string;
  estimate: { calories: number; protein: number; carbs: number; fat: number; fiber: number };
  confidence: 'sample';
};

/** Test-only illustrative plate. It is never represented as analysis of a camera photo. */
export const SOULFUEL_MEAL_PHOTO_FIXTURE: MealPhotoFixtureLine[] = [
  { id: 'fixture-chickpea-salad', name: 'Chickpea salad', portion: '1 sample cup', estimate: { calories: 230, protein: 10, carbs: 34, fat: 7, fiber: 9 }, confidence: 'sample' },
  { id: 'fixture-grilled-chicken', name: 'Grilled chicken', portion: '1 sample palm-size portion', estimate: { calories: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0 }, confidence: 'sample' },
  { id: 'fixture-brown-rice', name: 'Brown rice', portion: '1 sample half-cup', estimate: { calories: 108, protein: 2.5, carbs: 22.5, fat: 0.9, fiber: 1.8 }, confidence: 'sample' },
];

export function makeMealPhotoFixtureEntries(day: string, meal: string, idFactory: () => string): LocalDiarySyncEntry[] {
  return SOULFUEL_MEAL_PHOTO_FIXTURE.map(line => ({
    id: idFactory(), name: line.name, day, meal, portion: line.portion,
    calories: line.estimate.calories, protein: line.estimate.protein, carbs: line.estimate.carbs,
    fat: line.estimate.fat, fiber: line.estimate.fiber, source: 'Development sample estimate',
    nutritionStatus: 'estimated', sourceAttribution: 'Illustrative development fixture; not derived from a user photo or USDA label.',
    syncStatus: 'local-only',
  }));
}
