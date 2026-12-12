import test from 'node:test';
import assert from 'node:assert/strict';
import {foodDiaryMealSections,SOULFUEL_MEAL_CATEGORIES} from '../foodDiaryPresentation.ts';
import {nutritionTotalsForDay} from '../dashboardNutrition.ts';
import {soulFuelDiaryStorageKey} from '../foodScoreDiary.ts';

test('empty diary shows no meal cards and identifies all four meals as empty',()=>{
 assert.deepEqual(SOULFUEL_MEAL_CATEGORIES,['Breakfast','Lunch','Dinner','Snack']);
 assert.deepEqual(foodDiaryMealSections([]),{populated:[],emptyMeals:['Breakfast','Lunch','Dinner','Snack']});
});

test('only meals with entries become cards, while other meal names remain a compact empty hint',()=>{
 const egg={id:'egg-1',name:'Egg, large',portion:'1 egg',day:'2026-11-10',meal:'Breakfast',calories:72,protein:6.3,carbs:0.4,fat:4.8};
 const result=foodDiaryMealSections([egg]);
 assert.deepEqual(result,{populated:[{meal:'Breakfast',entries:[egg]}],emptyMeals:['Lunch','Dinner','Snack']});
 assert.deepEqual(nutritionTotalsForDay([egg],'2026-11-10'),{calories:72,protein:6.3,carbs:0.4,fat:4.8,entryCount:1});
});

test('each existing meal identifier remains available and member-scoped diary keys are unchanged',()=>{
 const saved=SOULFUEL_MEAL_CATEGORIES.map(meal=>({meal}));
 assert.deepEqual(foodDiaryMealSections(saved).populated.map(section=>section.meal),['Breakfast','Lunch','Dinner','Snack']);
 assert.equal(soulFuelDiaryStorageKey('member-a'),'soulanova-soulfuel-diary-v2:member-a');
 assert.notEqual(soulFuelDiaryStorageKey('member-a'),soulFuelDiaryStorageKey('member-b'));
});
