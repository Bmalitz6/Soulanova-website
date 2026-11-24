import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { validateMealRecognitionInput, validateMealEstimates, mealEstimatesToDiaryEntries, MEAL_SCAN_MAX_IMAGE_BYTES } from '../soulFuelMealRecognitionCore.ts';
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

test('AI outputs must be complete, finite, bounded and contain at most six foods',()=>{
  assert.equal(validateMealEstimates(estimate).length,1);
  assert.equal(validateMealEstimates({foods:[]}),null);
  assert.equal(validateMealEstimates({foods:[{...estimate.foods[0],calories:Infinity}]}),null);
  assert.equal(validateMealEstimates({foods:[{...estimate.foods[0],estimatedGrams:5000}]}),null);
  assert.equal(validateMealEstimates({foods:Array.from({length:7},(_,i)=>({...estimate.foods[0],name:`food ${i}`}))}),null);
});

test('AI nutrition remains estimated until member confirms, then enters daily totals with attribution preserved',()=>{
  const [entry]=mealEstimatesToDiaryEntries(validateMealEstimates(estimate),'2026-11-23','Dinner',()=> 'photo-entry');
  assert.equal(entry.nutritionStatus,'estimated');
  assert.equal(calculateDiaryTotals([entry],'2026-11-23').totals.calories,0);
  const confirmed={...entry,nutritionStatus:'member-confirmed-estimate'};
  assert.equal(calculateDiaryTotals([confirmed],'2026-11-23').totals.calories,205);
  assert.match(confirmed.sourceAttribution,/AI estimate.*member review required/);
});

test('real photo recognition remains hard-disabled in the mobile client',()=>{
  const client=readFileSync(resolve('mealRecognitionClient.ts'),'utf8');
  assert.match(client,/export const SOULFUEL_MEAL_SCAN_ENABLED = false/);
  assert.match(client,/if \(!SOULFUEL_MEAL_SCAN_ENABLED\) throw/);
  assert.doesNotMatch(client,/SOULFUEL_MEAL_SCAN_ENABLED\s*=\s*true/);
});

test('mobile submits only after explicit opt-in and never submits a member-supplied identity',()=>{
  const client=readFileSync(resolve('mealRecognitionClient.ts'),'utf8');
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(client,/export const SOULFUEL_MEAL_SCAN_ENABLED = false/);
  assert.match(client,/supabase\.auth\.getUser\(\)/);
  assert.match(client,/data\.user\.id !== expectedMemberId/);
  assert.match(client,/functions\.invoke\('soulfuel-meal-recognition'/);
  assert.doesNotMatch(client,/user_id:|member_id:/);
  assert.doesNotMatch(screen,/I agree to send this photo to OpenAI|recognizeMealPhoto/);
  assert.match(screen,/takePictureAsync\(\{quality:0\.45,base64:false,exif:false\}\)/);
  assert.match(screen,/launchImageLibraryAsync\(\{mediaTypes:\['images'\].*base64:false\}\)/);
  assert.match(screen,/EXPO_PUBLIC_SOULFUEL_INTERNAL_FIXTURES === 'true'[\s\S]*EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST === 'true'/);
  assert.match(screen,/Load synthetic candidates — no API call/);
  assert.match(screen,/The image is not uploaded/);
  assert.match(screen,/Search USDA for this label/);
  assert.match(screen,/member-confirmed-estimate/);
  const automaticMock=screen.match(/const runDevelopmentPhotoMock=.*?;/)?.[0]||'';
  assert.doesNotMatch(automaticMock,/searchFoodDatabase/);
});
