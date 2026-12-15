import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyRecommendedGoalSet, loadMemberNutritionGoals, macroEnergyDifference, memberStorageKey, prefillGoalDraft, saveMemberNutritionGoals, validateMemberGoalValues } from '../foodDiaryUiCore.ts';
import { calculateCalorieBasedGoals, calculatePersonalizedMacroGoals, recalculateMacroGoals } from '../soulfuel/personalizedMacroGoals.ts';

const targets = { calories: 2231, protein: 105, carbs: 294, fat: 72, fiber: 31 };
const memoryStorage = () => { const values = new Map(); return { values, async getItem(key) { return values.has(key) ? values.get(key) : null; }, async setItem(key, value) { values.set(key, value); } }; };

test('calculated recommendation prefills every editable field rather than stale saved values', () => {
  assert.deepEqual(prefillGoalDraft(targets), { calories: '2231', protein: '105', carbs: '294', fat: '72', fiber: '31' });
});
test('recommendations replace all five targets together only when explicitly applied and preserve manual water', () => {
  const saved = { calories: 1850, protein: 90, carbs: 200, fat: 60, fiber: 24, water: 2100 }, unchanged = { ...saved };
  assert.deepEqual(applyRecommendedGoalSet(saved, targets), { ...targets, water: 2100 }); assert.deepEqual(saved, unchanged);
});
test('editing calories keeps protein and recalculates dependent carbohydrate and fat values', () => {
  const values = recalculateMacroGoals(2231, 105, 31); assert.ok(values); assert.equal(values.calories, 2231); assert.equal(values.protein, 105); assert.equal(values.fiber, 31); assert.ok(values.carbs > 0 && values.fat > 0); assert.equal(recalculateMacroGoals(10, 105), null);
});
test('a calorie goal alone generates editable adult macro and fiber targets', () => {
  assert.deepEqual(calculateCalorieBasedGoals(1700), { calories: 1700, protein: 85, carbs: 213, fat: 57, fiber: 24 });
  assert.deepEqual(calculateCalorieBasedGoals(2000), { calories: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28 });
  for (const input of [NaN, Infinity, 0, 170, 50001]) assert.equal(calculateCalorieBasedGoals(input), null);
});
test('custom macro difference is informative, not a validation error for reasonable member values', () => {
  const custom = { calories: 2000, protein: 120, carbs: 210, fat: 72, fiber: 28 };
  assert.equal(validateMemberGoalValues(custom).valid, true); assert.equal(macroEnergyDifference(custom), -32); assert.equal(macroEnergyDifference({ calories: 2000, protein: 120 }), null); assert.equal(validateMemberGoalValues({ calories: 0 }).valid, false);
});
test('goal values persist after reload under the correct member key and remain account-isolated', async () => {
  const storage = memoryStorage(); await saveMemberNutritionGoals(storage, 'member-A', targets); assert.deepEqual(await loadMemberNutritionGoals(storage, 'member-A'), targets); assert.deepEqual(await loadMemberNutritionGoals(storage, 'member-B'), {}); assert.equal(memberStorageKey('soulanova-soulfuel-goals-v1:', 'member-A'), 'soulanova-soulfuel-goals-v1:member-A'); assert.throws(() => memberStorageKey('soulanova-soulfuel-goals-v1:', null), /Sign in/);
});
test('planner and host screen preserve explicit confirmation, draft-only edits and keyboard/small-screen behavior', () => {
  const planner = readFileSync(new URL('../soulfuel/PersonalizedGoalsPlanner.tsx', import.meta.url), 'utf8'), screen = readFileSync(new URL('../SoulFuelScreen.tsx', import.meta.url), 'utf8');
  assert.match(planner, /setGoalDraft\(targetDraft\(\{ \.\.\.savedGoals, \.\.\.next\.targets \}\)\)/); assert.match(planner, /Use Recommended Goals|Save Recommended Goals/); assert.match(planner, /Keep Current Goals/); assert.match(planner, /Save Custom Goals/); assert.match(planner, /UNSAVED CUSTOM EDITS/); assert.match(planner, /onSaveCustom\(/);
  assert.match(screen, /Replace current goals\?/); assert.match(screen, /Replace with recommended goals/); assert.match(screen, /KeyboardAvoidingView/); assert.match(screen, /keyboardDismissMode="on-drag"/); assert.match(screen, /automaticallyAdjustKeyboardInsets/); assert.match(planner, /Dismiss numeric keyboard/); assert.match(planner, /flexWrap: 'wrap'/);
});
test('estimate calculations shown in the editor remain deterministic', () => {
  const result = calculatePersonalizedMacroGoals({ unitSystem: 'metric', ageYears: 35, estimationSex: 'female_equation', heightCm: 165, weightKg: 65, activityLevel: 'moderate', goal: 'maintain' }); assert.equal(result.status, 'ready'); assert.equal(result.targets.calories, result.maintenanceCaloriesKcal);
});
