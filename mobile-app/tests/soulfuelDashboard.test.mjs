import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSoulFuelDashboard, resolveDiaryNutritionFromUsda, SOULFUEL_WATER_ML_PER_FL_OZ } from '../soulFuelDashboardCore.ts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let id=0;
const entry=(overrides={})=>({id:`entry-${id++}`,name:'Test food',portion:'1 serving',day:'2026-12-03',meal:'Dinner',calories:400,protein:30,carbs:20,fat:15,fiber:4,water:null,nutritionStatus:'member-confirmed-estimate',...overrides});

test('daily summary derives calorie remaining, macro totals, fl oz water, and meal breakdown from saved diary rows',()=>{
  const rows=[entry(),entry({id:'breakfast',meal:'Breakfast',calories:250,protein:12,carbs:32,fat:7,fiber:5,water:473.176}),entry({id:'unknown-side',meal:'Dinner',calories:null,protein:null,carbs:null,fat:null,fiber:null,water:null,nutritionStatus:'incomplete'})];
  const summary=calculateSoulFuelDashboard(rows,'2026-12-03',{calories:2000,protein:100,carbs:220,fat:70,fiber:25,water:1892.352});
  assert.equal(summary.totals.calories,650);
  assert.equal(summary.caloriesRemaining,1350);
  assert.equal(summary.totals.protein,42);
  assert.equal(summary.waterFlOz,16);
  assert.equal(summary.waterGoalFlOz,64);
  assert.deepEqual(summary.meals.map(m=>[m.meal,m.calories,m.itemCount]),[['Breakfast',250,1],['Lunch',null,0],['Dinner',400,2],['Snack',null,0]]);
  assert.equal(summary.meals[2].incompleteCount,1);
  assert.equal(summary.incompleteCount,1);
  assert.equal(SOULFUEL_WATER_ML_PER_FL_OZ,29.5735295625);
});

test('dashboard changes with the selected day and never treats missing nutrients as zero-filled data',()=>{
  const rows=[entry(),entry({day:'2026-12-02',meal:'Lunch',calories:100,protein:null,carbs:null,fat:null,fiber:null,nutritionStatus:'incomplete'})];
  const prior=calculateSoulFuelDashboard(rows,'2026-12-02',{calories:1800});
  assert.equal(prior.totals.calories,100);
  assert.equal(prior.counts.protein,0);
  assert.equal(prior.incompleteCount,1);
  assert.equal(prior.caloriesRemaining,1700);
  assert.equal(prior.meals[1].itemCount,1);
});

test('saved photo nutrition is re-derived from verified USDA provenance without rewriting storage',()=>{
  const stale={...entry({name:'Sliced steak',portion:'8.8 oz',quantity:249,calories:795,protein:8,carbs:77,fat:19,fiber:null,source:'AI photo estimate',nutritionStatus:'member-confirmed-estimate',providerRecordId:'12345',nutritionSource:'USDA FoodData Central',nutritionBasis:'per_100g',nutritionDataType:'SR Legacy',nutritionRecordName:'Beef, steak, cooked',nutritionBasisValues:{caloriesKcal:255,proteinG:25,carbohydratesG:0,fatG:17,fiberG:null}})};
  const untouched=structuredClone(stale);
  const resolved=resolveDiaryNutritionFromUsda(stale);
  assert.deepEqual([resolved.calories,resolved.protein,resolved.carbs,resolved.fat,resolved.fiber],[635,62.3,0,42.3,null]);
  assert.deepEqual(stale,untouched);
  const dashboard=calculateSoulFuelDashboard([stale],'2026-12-03',{calories:2000});
  assert.equal(dashboard.totals.protein,62.3);
  assert.equal(dashboard.totals.carbs,0);
  const contradictory={...stale,nutritionRecordName:'Sauce, tomato-based, steak sauce',nutritionBasisValues:{caloriesKcal:210,proteinG:3.2,carbohydratesG:31,fatG:8,fiberG:null}};
  const guarded=calculateSoulFuelDashboard([contradictory],'2026-12-03');
  assert.equal(guarded.counts.calories,0);
  assert.equal(guarded.counts.protein,0);
  assert.equal(guarded.incompleteCount,1);
});

test('premium dashboard exposes day navigation, meal details, progress ring, water, and incomplete-data warning',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  const component=readFileSync(resolve('SoulFuelNutritionSummary.tsx'),'utf8');
  assert.match(screen,/calculateSoulFuelDashboard\(readyEntries as Entry\[\],selectedDay,ownedGoals\)/);
  assert.match(screen,/onPrevious=\{\(\)=>setSelectedDay\(previousDayKey\(selectedDay\)\)\}/);
  assert.match(screen,/onMealPress=\{mealName=>\{setMeal\(mealName\);setSection\('diary'\)\}\}/);
  assert.match(component,/caloriesRemaining/);
  assert.match(component,/styles\.ring/);
  assert.match(screen,/label:'Carbohydrates'/);
  for (const label of ['Protein','Fat','Fiber']) assert.match(screen,new RegExp(`label:'${label}'`));
  assert.match(component,/waterFlOz/);
  assert.match(component,/Tap for details/);
  assert.match(component,/incomplete nutrition/);
});

test('the bottom navigation opens SoulFuel and returns existing program exits to the Home tab',()=>{
  const app=readFileSync(resolve('App.tsx'),'utf8');
  assert.match(app,/\['fuel','SoulFuel','nutrition-outline'\]/);
  assert.doesNotMatch(app,/\['programs','Programs',/);
  assert.match(app,/activeTab=screen==='programs'\|\|screen==='dashboard'\?'home':screen/);
  assert.match(app,/if \(screen === 'fuel'\) return frame\(<SoulFuelScreen[^\n]+,'SoulFuel'\)/);
});
