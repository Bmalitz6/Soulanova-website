import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNutritionSummaryVisible, nutritionSummaryPreferenceKey, saveNutritionSummaryVisible } from '../soulfuel/nutritionSummaryPreference.ts';

const storage = () => { const values = new Map(); return { values, async getItem(key) { return values.get(key) ?? null; }, async setItem(key, value) { values.set(key, value); } }; };
test('dashboard nutrition card defaults visible and its show/hide choice is member-scoped', async () => {
  const db = storage(); assert.equal(await loadNutritionSummaryVisible(db, 'member-A'), true); await saveNutritionSummaryVisible(db, 'member-A', false); assert.equal(await loadNutritionSummaryVisible(db, 'member-A'), false); assert.equal(await loadNutritionSummaryVisible(db, 'member-B'), true); assert.notEqual(nutritionSummaryPreferenceKey('member-A'), nutritionSummaryPreferenceKey('member-B')); assert.throws(() => nutritionSummaryPreferenceKey(null), /Sign in/);
});
test('nutrition summary presents calories, protein, selected goal and link without touching Apple Health rings', () => {
  const component = readFileSync(new URL('../soulfuel/TodaysNutritionSummary.tsx', import.meta.url), 'utf8'); assert.match(component, /Today&apos;s Nutrition/); assert.match(component, /Calories/); assert.match(component, /Protein/); assert.match(component, /selectedGoalLabel/); assert.match(component, /onOpenSoulFuel/); assert.match(component, /onToggleVisibility/); assert.doesNotMatch(component, /ActivityRing|HealthKit|Apple Health/);
});
test('dashboard mounts the card after the Health rings and reads only member-scoped saved goals', () => {
  const dashboard = readFileSync(new URL('../DashboardScreen.tsx', import.meta.url), 'utf8');
  assert.ok(dashboard.indexOf('<ActivityRings snapshot={snapshot} goals={goals}/>') < dashboard.indexOf('<TodaysNutritionSummary'));
  assert.match(dashboard, /loadMemberNutritionGoals\(AsyncStorage,userId\)/);
  assert.match(dashboard, /loadNutritionSummaryVisible\(AsyncStorage,userId\)/);
  assert.match(dashboard, /saveNutritionSummaryVisible\(AsyncStorage,userId,next\)/);
  assert.match(dashboard, /memberNutritionGoals\?\.calories/);
  assert.match(dashboard, /memberNutrition\?\.calories/);
  assert.match(dashboard, /onOpenSoulFuel=\{onOpenSoulFuel\}/);
  const settings = readFileSync(new URL('../DashboardSettings.tsx', import.meta.url), 'utf8');
  assert.match(settings, /Show Today’s Nutrition card/);
});
