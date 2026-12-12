import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculatePersonalizedMacroGoals,
  estimateMifflinStJeorRestingEnergy,
  normalizeImperialMeasurements,
  normalizeMetricMeasurements,
  PERSONALIZED_MACRO_METHOD,
  recalculateMacroGoals,
  updateGoalsAfterCalorieEdit,
  validatePersonalizedGoalTargets,
} from '../soulfuel/personalizedMacroGoals.ts';
import { validateMemberEnteredGoals } from '../foodDiaryUiCore.ts';

const adult = {
  unitSystem: 'metric', ageYears: 35, estimationSex: 'female_equation', heightCm: 165, weightKg: 65,
  activityLevel: 'moderate', goal: 'maintain',
};

test('uses the documented Mifflin–St Jeor equation and deterministic activity estimate', () => {
  const resting = estimateMifflinStJeorRestingEnergy(adult);
  assert.equal(resting.selectedKcal, 1345.25);
  assert.equal(resting.rangeKcal, null);
  const result = calculatePersonalizedMacroGoals(adult);
  assert.equal(result.status, 'ready');
  assert.equal(result.methodologyVersion, PERSONALIZED_MACRO_METHOD);
  assert.equal(result.maintenanceCaloriesKcal, Math.round(1345.25 * 1.55));
  assert.equal(result.targets.calories, result.maintenanceCaloriesKcal);
});

test('imperial feet/inches and pounds normalize to the same metric profile', () => {
  const imperial = normalizeImperialMeasurements({ heightFeet: 5, heightInches: 5, weightLb: 143.3, targetWeightLb: 135 });
  const metric = normalizeMetricMeasurements({ heightCm: 165.1, weightKg: 143.3 / 2.2046226218, targetWeightKg: 135 / 2.2046226218 });
  assert.deepEqual(imperial, metric);
  assert.equal(normalizeImperialMeasurements({ heightFeet: 5, heightInches: 12, weightLb: 143.3 }), null);
});

test('not-provided sex input shows both equation outcomes and uses only their midpoint', () => {
  const result = calculatePersonalizedMacroGoals({ ...adult, estimationSex: 'not_provided' });
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.maintenanceRangeKcal, [Math.round((10 * 65 + 6.25 * 165 - 5 * 35 - 161) * 1.55), Math.round((10 * 65 + 6.25 * 165 - 5 * 35 + 5) * 1.55)]);
  assert.ok(result.notes.some(note => note.includes('midpoint')));
});

test('weight loss offers adjustable conservative deficits and enforces the app guardrail', () => {
  const tenPercent = calculatePersonalizedMacroGoals({ ...adult, goal: 'lose_weight', lossDeficitPercent: 10 });
  const fifteenPercent = calculatePersonalizedMacroGoals({ ...adult, goal: 'lose_weight', lossDeficitPercent: 15 });
  assert.equal(tenPercent.status, 'ready');
  assert.equal(fifteenPercent.status, 'ready');
  assert.ok(fifteenPercent.targets.calories < tenPercent.targets.calories);
  assert.ok(tenPercent.calorieAdjustmentDescription.includes('capped at a 500 kcal deficit'));
  const tooLow = calculatePersonalizedMacroGoals({ ...adult, activityLevel: 'sedentary', weightKg: 40, goal: 'lose_weight', lossDeficitPercent: 20 });
  assert.equal(tooLow.status, 'needs_guidance');
  assert.match(tooLow.message, /guardrail/);
});

test('muscle goal uses a capped modest surplus and higher explicit protein starting estimate', () => {
  const maintain = calculatePersonalizedMacroGoals(adult);
  const build = calculatePersonalizedMacroGoals({ ...adult, goal: 'build_muscle' });
  assert.equal(build.status, 'ready');
  assert.equal(build.targets.calories - maintain.targets.calories, Math.min(Math.round(maintain.targets.calories * 0.05), 250));
  assert.ok(build.targets.protein > maintain.targets.protein);
  assert.match(build.proteinBasis, /1.6 g\/kg/);
});

test('custom target is respected and macros use 4/4/9 with harmless integer-rounding tolerance', () => {
  const result = calculatePersonalizedMacroGoals({ ...adult, goal: 'custom', customCaloriesKcal: 2017 });
  assert.equal(result.status, 'ready');
  assert.equal(result.targets.calories, 2017);
  const kcal = result.targets.protein * 4 + result.targets.carbs * 4 + result.targets.fat * 9;
  assert.equal(kcal, result.macroCaloriesKcal);
  assert.ok(Math.abs(kcal - 2017) <= 15);
  assert.equal(validatePersonalizedGoalTargets(result.targets).valid, true);
  assert.equal(result.targets.fiber, Math.round(2017 / 1000 * 14));
});

test('edited calorie target recalculates carbohydrate and fat while retaining protein', () => {
  const changed = recalculateMacroGoals(2200, 100, 31);
  assert.equal(changed.protein, 100);
  assert.equal(changed.calories, 2200);
  assert.equal(changed.fiber, 31);
  assert.ok(Math.abs(changed.protein * 4 + changed.carbs * 4 + changed.fat * 9 - 2200) <= 15);
  assert.equal(recalculateMacroGoals(100, 40), null);
  assert.deepEqual(updateGoalsAfterCalorieEdit({}, 2000), { calories: 2000 });
  const fromProfile = updateGoalsAfterCalorieEdit({}, 2000, { weightKg: 70, goal: 'build_muscle' });
  assert.equal(fromProfile.protein, Math.round(70 * 1.6));
  assert.ok(fromProfile.carbs > 0 && fromProfile.fat > 0);
});

test('automated estimates stop for age outside equation population and health-guidance flags', () => {
  assert.equal(calculatePersonalizedMacroGoals({ ...adult, ageYears: 18 }).status, 'needs_guidance');
  assert.equal(calculatePersonalizedMacroGoals({ ...adult, ageYears: 79 }).status, 'needs_guidance');
  assert.equal(calculatePersonalizedMacroGoals({ ...adult, requiresProfessionalGuidance: true }).status, 'needs_guidance');
});

test('profile validation rejects impossible measurements and invalid custom calories', () => {
  assert.equal(calculatePersonalizedMacroGoals({ ...adult, heightCm: 10 }).status, 'invalid');
  assert.equal(calculatePersonalizedMacroGoals({ ...adult, weightKg: 0 }).status, 'invalid');
  assert.equal(calculatePersonalizedMacroGoals({ ...adult, goal: 'custom', customCaloriesKcal: NaN }).status, 'invalid');
});

test('legacy manual goal validation accepts ordinary whole-gram rounding, still rejects large mismatch', () => {
  assert.equal(validateMemberEnteredGoals({ calories: 2000, protein: 100, carbs: 251, fat: 67 }).valid, true);
  assert.equal(validateMemberEnteredGoals({ calories: 2000, protein: 100, carbs: 100, fat: 100 }).valid, false);
});

test('member UI keeps old DRI release gate separate and only persists after explicit apply', () => {
  const screen = readFileSync(new URL('../SoulFuelScreen.tsx', import.meta.url), 'utf8');
  const core = readFileSync(new URL('../foodDiaryUiCore.ts', import.meta.url), 'utf8');
  const planner = readFileSync(new URL('../soulfuel/PersonalizedGoalsPlanner.tsx', import.meta.url), 'utf8');
  assert.match(core, /soulanova-soulfuel-goal-profile-v1:/);
  assert.match(screen, /GOAL_PROFILE_KEY_PREFIX/);
  assert.match(screen, /Replace current goals\?/);
  assert.match(screen, /memberStorageKey\(GOALS_KEY_PREFIX,owner\)/);
  assert.match(screen, /memberStorageKey\(GOAL_PROFILE_KEY_PREFIX,owner\)/);
  assert.match(planner, /Calculation assumptions/);
  assert.match(planner, /Use Recommended Goals|Save Recommended Goals/);
  assert.match(planner, /accessibilityRole="checkbox"/);
});
