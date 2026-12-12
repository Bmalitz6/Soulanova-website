import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNutritionSummaryVisible, nutritionSummaryPreferenceKey, saveNutritionSummaryVisible } from '../soulfuel/nutritionSummaryPreference.ts';

const storage = () => { const values = new Map(); return { values, async getItem(key) { return values.get(key) ?? null; }, async setItem(key, value) { values.set(key, value); } }; };
test('dashboard nutrition card defaults visible and its show/hide choice is member-scoped', async () => {
  const db = storage(); assert.equal(await loadNutritionSummaryVisible(db, 'member-A'), true); await saveNutritionSummaryVisible(db, 'member-A', false); assert.equal(await loadNutritionSummaryVisible(db, 'member-A'), false); assert.equal(await loadNutritionSummaryVisible(db, 'member-B'), true); assert.notEqual(nutritionSummaryPreferenceKey('member-A'), nutritionSummaryPreferenceKey('member-B')); assert.throws(() => nutritionSummaryPreferenceKey(null), /Sign in/);
});
test('nutrition summary supports compact embedding and a visible collapsed state without touching Apple Health rings', () => {
  const component = readFileSync(new URL('../soulfuel/TodaysNutritionSummary.tsx', import.meta.url), 'utf8'); assert.match(component, /Today&apos;s Nutrition/); assert.match(component, /Calories/); assert.match(component, /Protein/); assert.match(component, /selectedGoalLabel/); assert.match(component, /onOpenSoulFuel/); assert.match(component, /onToggleVisibility/); assert.match(component, /embedded\??:\s*boolean/); assert.match(component, /embeddedValue/); assert.match(component, /embeddedLink/); assert.match(component, /Today&apos;s Nutrition is hidden/); assert.doesNotMatch(component, /ActivityRing|HealthKit|Apple Health/);
});
test('dashboard combines the rings and optional nutrition summary once before Steps and BPM cards', () => {
  const dashboard = readFileSync(new URL('../DashboardScreen.tsx', import.meta.url), 'utf8');
  const summaryCore = readFileSync(new URL('../soulfuel/memberNutritionSummary.ts', import.meta.url), 'utf8');
  const summaryHook = readFileSync(new URL('../soulfuel/useMemberNutritionSummary.ts', import.meta.url), 'utf8');
  assert.ok(dashboard.indexOf('<ActivityRings snapshot={snapshot} goals={goals}/>') < dashboard.indexOf('<TodaysNutritionSummary'));
  assert.equal((dashboard.match(/<ActivityRings snapshot=\{snapshot\} goals=\{goals\}\/>/g) ?? []).length, 1, 'Health rings render only once on My Dashboard');
  assert.match(dashboard, /dailyWellnessCard/);
  assert.match(dashboard, /<TodaysNutritionSummary embedded/);
  assert.ok(dashboard.indexOf('Daily Wellness') < dashboard.indexOf('<View style={styles.metricGrid}>'));
  assert.match(dashboard, /Edit Goals/);
  assert.match(dashboard, /\[goalEditorOpen,setGoalEditorOpen\]=useState\(false\)/);
  assert.match(dashboard, /\{id:'steps',label:'Steps'/);
  assert.match(dashboard, /\{id:'heartRate',label:'BPM'/);
  assert.match(summaryCore, /lose_weight:'Lose Weight',maintain:'Maintain',build_muscle:'Build Muscle'/);
  assert.match(summaryCore, /loadMemberNutritionSummary\(storage:NutritionSummaryStorage,memberId/);
  assert.match(summaryHook, /loadMemberNutritionSummary\(AsyncStorage,memberId\)/);
  assert.match(summaryHook, /saveNutritionSummaryVisible\(AsyncStorage,memberId,visible\)/);
  assert.match(dashboard, /memberNutritionGoals\?\.calories/);
  assert.match(dashboard, /memberNutrition\?\.calories/);
  assert.match(dashboard, /onOpenSoulFuel=\{onOpenSoulFuel\}/);
  const settings = readFileSync(new URL('../DashboardSettings.tsx', import.meta.url), 'utf8');
  assert.match(settings, /Show Today’s Nutrition card/);
});
