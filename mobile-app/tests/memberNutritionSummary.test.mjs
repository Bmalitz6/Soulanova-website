import test from 'node:test';
import assert from 'node:assert/strict';
import {loadMemberNutritionSummary} from '../soulfuel/memberNutritionSummary.ts';
import {GOAL_PROFILE_KEY_PREFIX,GOALS_KEY_PREFIX,memberStorageKey} from '../foodDiaryUiCore.ts';
import {soulFuelDiaryStorageKey} from '../foodScoreDiary.ts';
import {nutritionSummaryPreferenceKey,saveNutritionSummaryVisible} from '../soulfuel/nutritionSummaryPreference.ts';

const storage=()=>{const values=new Map();return{values,async getItem(key){return values.get(key)??null;},async setItem(key,value){values.set(key,value);}};};

test('Home and Dashboard shared reader uses only saved member goals and that member daily diary',async()=>{
 const db=storage(),now=new Date(2026,10,25,12);
 await db.setItem(memberStorageKey(GOALS_KEY_PREFIX,'member-a'),JSON.stringify({calories:1900,protein:105,carbs:220,fat:65,fiber:28}));
 await db.setItem(memberStorageKey(GOAL_PROFILE_KEY_PREFIX,'member-a'),JSON.stringify({goal:'lose_weight',calculated:{calories:2200}}));
 await db.setItem(soulFuelDiaryStorageKey('member-a'),JSON.stringify([{day:'2026-11-25',calories:460,protein:31},{day:'2026-11-24',calories:900,protein:55}]));
 await saveNutritionSummaryVisible(db,'member-a',false);
 const a=await loadMemberNutritionSummary(db,'member-a',now);
 assert.deepEqual(a.totals,{calories:460,protein:31,carbs:null,fat:null,entryCount:1});
 assert.equal(a.goals.calories,1900);assert.equal(a.goals.protein,105);assert.equal(a.goalLabel,'Saved active goal · Lose Weight');assert.equal(a.visible,false);
 const b=await loadMemberNutritionSummary(db,'member-b',now);
 assert.equal(b.goals.calories,undefined);assert.equal(b.totals,null);assert.equal(b.goalLabel,'No saved active goal');assert.equal(b.visible,true);
});

test('shared reader reflects diary and visibility updates after reload without changing saved goals',async()=>{
 const db=storage(),now=new Date(2026,10,25,12),goalsKey=memberStorageKey(GOALS_KEY_PREFIX,'member-a');
 await db.setItem(goalsKey,JSON.stringify({calories:2000,protein:120}));
 await db.setItem(soulFuelDiaryStorageKey('member-a'),JSON.stringify([{day:'2026-11-25',calories:300,protein:20}]));
 const first=await loadMemberNutritionSummary(db,'member-a',now);assert.equal(first.totals?.calories,300);assert.equal(first.visible,true);
 await db.setItem(soulFuelDiaryStorageKey('member-a'),JSON.stringify([{day:'2026-11-25',calories:620,protein:42}]));await saveNutritionSummaryVisible(db,'member-a',false);
 const afterRestart=await loadMemberNutritionSummary(db,'member-a',now);assert.equal(afterRestart.totals?.calories,620);assert.equal(afterRestart.totals?.protein,42);assert.equal(afterRestart.visible,false);assert.equal(db.values.get(goalsKey),'{"calories":2000,"protein":120}');
});

test('no-goal/no-diary state stays honest and rejects missing member identity',async()=>{
 const db=storage();const value=await loadMemberNutritionSummary(db,'member-c',new Date(2026,10,25,12));assert.equal(value.goalLabel,'No saved active goal');assert.equal(value.totals,null);assert.equal(value.diaryReadAt!==null,true);await assert.rejects(()=>loadMemberNutritionSummary(db,'',new Date()),/Sign in/);assert.ok(nutritionSummaryPreferenceKey('member-c').endsWith('member-c'));
});
