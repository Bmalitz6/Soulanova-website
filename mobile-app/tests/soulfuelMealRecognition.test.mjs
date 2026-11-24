import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { validateMealRecognitionInput, validateMealEstimates, confirmedMealReviewsToDiaryEntries, scaleMealEstimate, canApplyMealRecognitionResult, MEAL_SCAN_MAX_IMAGE_BYTES } from '../soulFuelMealRecognitionCore.ts';
import { calculateDiaryTotals } from '../foodDiaryUiCore.ts';

const image = Buffer.from(Array.from({length:128},(_,i)=>i%251)).toString('base64');
const input = (overrides={}) => ({ requestId:'11111111-1111-4111-8111-111111111111', imageMimeType:'image/jpeg', imageBase64:image, processingConsent:true, ...overrides });
const estimate = { foods:[{name:'Cooked rice',portion:'about 1 cup',estimatedGrams:158,calories:205,protein:4.3,carbs:44.5,fat:.4,fiber:.6,confidence:'medium'}] };

test('photo analysis requires explicit consent, valid media, bounded size and rejects identity fields',()=>{
  assert.ok(validateMealRecognitionInput(input()));
  assert.equal(validateMealRecognitionInput(input({processingConsent:false})),null);
  assert.equal(validateMealRecognitionInput(input({user_id:'another-member'})),null);
  assert.equal(validateMealRecognitionInput(input({imageMimeType:'image/svg+xml'})),null);
  assert.equal(validateMealRecognitionInput(input({imageBase64:'not base64'.repeat(30)})),null);
  assert.equal(validateMealRecognitionInput(input({imageBase64:Buffer.alloc(MEAL_SCAN_MAX_IMAGE_BYTES+1,1).toString('base64')})),null);
});

test('AI outputs validate names, portions and bounds while preserving unavailable nutrients as null',()=>{
  assert.equal(validateMealEstimates(estimate).length,1);
  assert.equal(validateMealEstimates({foods:[]}),null);
  assert.equal(validateMealEstimates({foods:[{...estimate.foods[0],calories:Infinity}]}),null);
  assert.equal(validateMealEstimates({foods:[{...estimate.foods[0],estimatedGrams:5000}]}),null);
  const partial=validateMealEstimates({foods:[{...estimate.foods[0],protein:null,fiber:null}]});
  assert.equal(partial[0].protein,null); assert.equal(partial[0].fiber,null);
  assert.equal(validateMealEstimates({foods:Array.from({length:7},(_,i)=>({...estimate.foods[0],name:`food ${i}`}))}),null);
});

test('edited grams scale each available nutrient and the member-confirmed estimate enters daily totals',()=>{
  const [entry]=confirmedMealReviewsToDiaryEntries([{id:'food-1',estimate:validateMealEstimates(estimate)[0],name:'Cooked rice',grams:316}],'11111111-1111-4111-8111-111111111111','2026-11-23','Dinner');
  assert.equal(entry.nutritionStatus,'member-confirmed-estimate'); assert.equal(entry.calories,410); assert.equal(entry.protein,8.6); assert.equal(entry.portion,'316 g');
  assert.equal(calculateDiaryTotals([entry],'2026-11-23').totals.calories,410);
  assert.match(entry.sourceAttribution,/member-confirmed approximate 316 g portion/);
  assert.equal(scaleMealEstimate({...estimate.foods[0],protein:null},158).protein,null);
});

test('correcting a recognized food never carries over the original food nutrition',()=>{
  const [entry]=confirmedMealReviewsToDiaryEntries([{id:'food-1',estimate:validateMealEstimates(estimate)[0],name:'Brown rice',grams:158}],'11111111-1111-4111-8111-111111111111','2026-11-23','Lunch');
  assert.equal(entry.name,'Brown rice'); assert.equal(entry.calories,null); assert.equal(entry.protein,null); assert.equal(entry.nutritionStatus,'incomplete');
  assert.match(entry.sourceAttribution,/nutrients cleared/);
});

test('duplicate confirm uses stable entry IDs and account-switch results are rejected',()=>{
  const row={id:'photo-0',estimate:validateMealEstimates(estimate)[0],name:'Cooked rice',grams:158};
  const a=confirmedMealReviewsToDiaryEntries([row],'11111111-1111-4111-8111-111111111111','2026-11-23','Snack');
  const duplicate=confirmedMealReviewsToDiaryEntries([row],'11111111-1111-4111-8111-111111111111','2026-11-23','Snack');
  assert.equal(a[0].id,duplicate[0].id); assert.equal(a[0].meal,'Snack');
  assert.equal(canApplyMealRecognitionResult('member-a','member-a'),true);
  assert.equal(canApplyMealRecognitionResult('member-a','member-b'),false);
  assert.equal(canApplyMealRecognitionResult('member-a',null),false);
  assert.throws(()=>confirmedMealReviewsToDiaryEntries([{...row,id:'same'},{...row,id:'same'}],'11111111-1111-4111-8111-111111111111','2026-11-23','Dinner'),/duplicate/);
});

test('mobile recognition stays disabled pending independent backend and privacy approval',()=>{
  const client=readFileSync(resolve('mealRecognitionClient.ts'),'utf8');
  assert.match(client,/export const SOULFUEL_MEAL_SCAN_ENABLED = false/);
  assert.match(client,/if \(!SOULFUEL_MEAL_SCAN_ENABLED\) throw new MealRecognitionError\('not_configured'\)/);
  assert.ok(client.indexOf("if (!SOULFUEL_MEAL_SCAN_ENABLED)")<client.indexOf("supabase.functions.invoke('soulfuel-meal-recognition'"));
  assert.match(client,/supabase\.auth\.getUser\(\)/);
  assert.match(client,/data\.user\.id !== expectedMemberId/);
  assert.doesNotMatch(client,/user_id:|member_id:/);
});

test('mobile recognition uses the real secured function only after explicit consent and stays off by default',()=>{
  const client=readFileSync(resolve('mealRecognitionClient.ts'),'utf8');
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(client,/export const SOULFUEL_MEAL_SCAN_ENABLED = false/);
  assert.match(client,/supabase\.auth\.getUser\(\)/);
  assert.match(client,/data\.user\.id !== expectedMemberId/);
  assert.match(client,/functions\.invoke\('soulfuel-meal-recognition'/);
  assert.doesNotMatch(client,/user_id:|member_id:/);
  assert.match(screen,/I agree to send this meal photo to OpenAI/);
  assert.match(screen,/recognizeMealPhoto\(owner,requestId,mealPhotoMimeType,mealPhotoBase64,true\)/);
  assert.match(screen,/takePictureAsync\(\{quality:0\.45,base64:true,exif:false\}\)/);
  assert.match(screen,/mealOwnerRef.current!==memberId/);
  assert.match(screen,/It is sent only if recognition is enabled and you check the consent box/);
  assert.doesNotMatch(screen,/DEVELOPMENT MOCK|Load synthetic candidates|runDevelopmentPhotoMock/);
  assert.match(screen,/member-confirmed-estimate/);
});
