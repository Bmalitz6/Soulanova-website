import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { legacyLocalDiaryEntries, makeRemoteDiaryPayload, mergeDiaryWithoutLegacyUpload, normalizeRemoteDiaryEntry, omitTombstonedDiaryEntries, parseLocalDiaryEntries, pendingDiaryEntries } from '../foodDiarySyncCore.ts';
import { calculateDiaryTotals, memberStorageKey, nextDayKey, previousDayKey, progressRatio, scaleEntryNutrients, SAVED_RECIPES_KEY_PREFIX, toggleSavedRecipeId, validateMemberEnteredGoals } from '../foodDiaryUiCore.ts';
import { makeMealPhotoFixtureEntries } from '../soulFuelTestFixtures.ts';

const entry=(overrides={})=>({id:'e1',day:'2026-11-19',meal:'Lunch',name:'Oats',portion:'1 cup',calories:150,protein:5,carbs:27,fat:3,fiber:4,water:null,source:'Manual entry',nutritionStatus:'user-supplied',syncStatus:'pending',...overrides});

test('only sourced nutrient values count; estimates stay excluded and incomplete product rows count known fields only',()=>{
  const values=[entry(),entry({id:'e2',nutritionStatus:'estimated',calories:900}),entry({id:'e3',nutritionStatus:'incomplete',calories:null,protein:null}),entry({id:'e4',nutritionStatus:'provider-reported',calories:null,protein:10}),entry({id:'e5',nutritionStatus:'incomplete',calories:40,protein:null})];
  const {totals,counts}=calculateDiaryTotals(values,'2026-11-19');
  assert.equal(totals.calories,190); assert.equal(totals.protein,15); assert.equal(totals.fiber,16); assert.equal(totals.water,0);
  assert.equal(counts.calories,2); assert.equal(calculateDiaryTotals(values,'2026-11-18').totals.calories,0);
});

test('member local keys are separate and old local entries are never silently queued for upload',()=>{
  assert.notEqual(memberStorageKey('soulfuel:', 'member-a'),memberStorageKey('soulfuel:', 'member-b'));
  const local=[entry({syncStatus:'local-only'}),entry({id:'legacy',syncStatus:undefined})];
  assert.equal(legacyLocalDiaryEntries(local).length,2); assert.equal(pendingDiaryEntries(local).length,0);
  assert.equal(mergeDiaryWithoutLegacyUpload(local,[]).length,2);
});

test('switching to an account with no local diary clears the prior account entries before remote merge',()=>{
  const memberA=[entry({id:'member-a-food'})];
  const memberB=parseLocalDiaryEntries(null);
  assert.deepEqual(memberB,[]);
  assert.notDeepEqual(memberB,memberA);
  assert.deepEqual(parseLocalDiaryEntries(JSON.stringify([entry({id:'member-b-food'})])).map(value=>value.id),['member-b-food']);
  assert.throws(()=>parseLocalDiaryEntries('{"not":"an array"}'),/invalid format/);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/setEntries\(parseLocalDiaryEntries\(raw\)\)/);
});

test('saved recipes toggle in separate member storage namespaces',async()=>{
  const storage=new Map();
  const save=async(member,id)=>{const key=memberStorageKey(SAVED_RECIPES_KEY_PREFIX,member);const ids=JSON.parse(storage.get(key)||'[]');storage.set(key,JSON.stringify(toggleSavedRecipeId(ids,id)));};
  await save('member-a','breakfast-01');await save('member-a','breakfast-01');await save('member-a','dinner-02');
  await save('member-b','snack-03');
  assert.deepEqual(JSON.parse(storage.get(memberStorageKey(SAVED_RECIPES_KEY_PREFIX,'member-a'))),['dinner-02']);
  assert.deepEqual(JSON.parse(storage.get(memberStorageKey(SAVED_RECIPES_KEY_PREFIX,'member-b'))),['snack-03']);
  assert.throws(()=>memberStorageKey(SAVED_RECIPES_KEY_PREFIX,null),/Sign in/);
  assert.throws(()=>toggleSavedRecipeId([],''),/Choose a recipe/);
});

test('manual daily goals reject invalid values and inconsistent complete macro totals without DRI targets',()=>{
  assert.deepEqual(validateMemberEnteredGoals({calories:2000,protein:100,carbs:250,fat:66.666}),{valid:true});
  assert.equal(validateMemberEnteredGoals({calories:0}).valid,false);
  assert.equal(validateMemberEnteredGoals({protein:-1}).valid,false);
  assert.equal(validateMemberEnteredGoals({calories:2000,protein:100,carbs:100,fat:100}).valid,false);
});

test('a remote row stays hidden while its durable deletion tombstone is pending',()=>{
  const remote=[entry({id:'deleted'}),entry({id:'visible'})];
  assert.deepEqual(omitTombstonedDiaryEntries(remote,['deleted']).map(value=>value.id),['visible']);
});

test('remote RPC derives identity by omission and preserves local calendar date for cross-device history',()=>{
  const payload=makeRemoteDiaryPayload(entry());
  assert.equal('p_user_id' in payload,false); assert.equal(payload.p_nutrients.local_day,'2026-11-19');
  assert.equal(payload.p_meal_type,'lunch'); assert.equal(payload.p_source,'manual');
  const remote=normalizeRemoteDiaryEntry({id:'e1',consumed_at:'2026-11-19T00:30:00.000Z',meal_type:'lunch',food_name:'Oats',quantity:1,serving_description:'1 cup',nutrients:{local_day:'2026-11-19',calories:150,nutrition_status:'user-supplied'},source:'manual',barcode:null});
  assert.equal(remote.day,'2026-11-19'); assert.equal(remote.syncStatus,'synced');
});

test('verified FoodScore and evidence survive the account diary round trip',()=>{
 const scored=entry({source:'USDA FoodData Central',score:91,scoreBand:'Excellent',scoreMethod:'soulanova-provisional-v1',scoreEvidence:'USDA Foundation basic food record'});
 const payload=makeRemoteDiaryPayload(scored);
 assert.equal(payload.p_nutrients.food_score,91);
 assert.equal(payload.p_nutrients.food_score_band,'Excellent');
 assert.equal(payload.p_nutrients.food_score_method,'soulanova-provisional-v1');
 const restored=normalizeRemoteDiaryEntry({id:'e1',consumed_at:'2026-11-19T12:00:00.000Z',meal_type:'lunch',food_name:'Oats',quantity:1,serving_description:'1 cup',nutrients:payload.p_nutrients,source:'barcode',barcode:null});
 assert.equal(restored.score,91);assert.equal(restored.scoreBand,'Excellent');assert.equal(restored.scoreMethod,'soulanova-provisional-v1');assert.equal(restored.scoreEvidence,'USDA Foundation basic food record');
});

test('confirmed photo estimates persist with account-scoped RPC metadata and remain identifiable after reload',()=>{
  const photo=entry({id:'11111111-1111-4111-8111-000000000000',name:'Cooked rice',meal:'Dinner',source:'AI photo estimate',nutritionStatus:'member-confirmed-estimate',sourceAttribution:'AI visual estimate, medium confidence; member-confirmed approximate 158 g portion.'});
  const payload=makeRemoteDiaryPayload(photo);
  assert.equal(payload.p_meal_type,'dinner'); assert.equal(payload.p_source,'custom'); assert.equal(payload.p_nutrients.nutrition_status,'member-confirmed-estimate');
  const restored=normalizeRemoteDiaryEntry({id:photo.id,consumed_at:'2026-11-19T12:00:00.000Z',meal_type:'dinner',food_name:'Cooked rice',quantity:158,serving_description:'158 g',nutrients:payload.p_nutrients,source:'custom',barcode:null});
  assert.equal(restored.nutritionStatus,'member-confirmed-estimate'); assert.match(restored.sourceAttribution,/AI visual estimate/); assert.equal(restored.syncStatus,'synced');
});

test('portion edits scale known values only, retain unknown nutrients, and reject invalid portions',()=>{
  const scaled=scaleEntryNutrients(entry({water:250}),2,1);
  assert.equal(scaled.calories,300); assert.equal(scaled.fiber,8); assert.equal(scaled.water,500);
  assert.equal(scaleEntryNutrients(entry({protein:null}),2,1).protein,null);
  assert.throws(()=>scaleEntryNutrients(entry(),0,1),/serving amount/);
});

test('date navigation respects calendar boundaries and goal bars require an entered goal',()=>{
  assert.equal(previousDayKey('2026-03-01'),'2026-02-28'); assert.equal(nextDayKey('2026-12-31'),'2027-01-01');
  assert.equal(progressRatio(100,undefined),null); assert.equal(progressRatio(50,100),.5); assert.equal(progressRatio(150,100),1);
});

test('multi-food development photo fixture is synthetic and records remain estimated',()=>{
  const lines=makeMealPhotoFixtureEntries('2026-11-19','Dinner',()=>`id-${Math.random()}`);
  assert.equal(lines.length,3); assert.ok(lines.every(line=>line.nutritionStatus==='estimated'));
  assert.ok(lines.every(line=>line.sourceAttribution.includes('not derived from a user photo')));
  assert.equal(calculateDiaryTotals(lines,'2026-11-19').totals.calories,0);
});

test('session guards prevent sync or camera sample code from claiming provider processing',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/loadedForKey!==diaryKey/);
  assert.match(screen,/memberIdRef\.current!==ownerAtStart/);
  assert.match(screen,/Older device-only entries are preserved and are not uploaded automatically/);
  assert.match(screen,/I agree to send this meal photo to OpenAI/);
  assert.doesNotMatch(screen,/AI recognition is not enabled in this Development build/);
  assert.doesNotMatch(screen,/DEVELOPMENT MOCK — NOT PHOTO RECOGNITION/);
  assert.match(screen,/will sync automatically when account services are available/);
  assert.match(screen,/Saved Recipes/);assert.match(screen,/Save Recipe/);
  assert.doesNotMatch(screen,/from '\.\/soulfuel\/dri'/);
});

test('review RPC derives owner from auth.uid and revokes anonymous/public execution',()=>{
  const sql=readFileSync(resolve('../supabase/review/20261119_soulfuel_diary_sync_rpcs.sql'),'utf8');
  assert.match(sql,/security invoker/); assert.match(sql,/auth\.uid\(\)/);
  assert.match(sql,/revoke all on function public\.soulfuel_diary_upsert/);
  assert.doesNotMatch(sql,/p_user_id|service_role/i);
});
