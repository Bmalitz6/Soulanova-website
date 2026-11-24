import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { legacyLocalDiaryEntries, makeRemoteDiaryPayload, mergeDiaryWithoutLegacyUpload, normalizeRemoteDiaryEntry, omitTombstonedDiaryEntries, pendingDiaryEntries } from '../foodDiarySyncCore.ts';
import { calculateDiaryTotals, memberStorageKey, nextDayKey, previousDayKey, progressRatio, scaleEntryNutrients } from '../foodDiaryUiCore.ts';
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
  assert.match(screen,/not uploaded or analyzed in this preview/);
  assert.match(screen,/Synced to your signed-in Soulanova account/);
  assert.match(screen,/Choose from photo library/);
  assert.doesNotMatch(screen,/recognizeMealPhoto/);
});

test('review RPC derives owner from auth.uid and revokes anonymous/public execution',()=>{
  const sql=readFileSync(resolve('../supabase/review/20261119_soulfuel_diary_sync_rpcs.sql'),'utf8');
  assert.match(sql,/security invoker/); assert.match(sql,/auth\.uid\(\)/);
  assert.match(sql,/revoke all on function public\.soulfuel_diary_upsert/);
  assert.doesNotMatch(sql,/p_user_id|service_role/i);
});
