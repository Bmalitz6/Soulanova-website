import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { validateMealRecognitionInput, mealImageSignatureMatches, validateMealRecognitionResponse, confirmedMealReviewsToDiaryEntries, scaleMealEstimate, canApplyMealRecognitionResult, createUncertainMealReviewRows, editUncertainMealReview, mealRecognitionFailureCategory, isOwnerFieldDevelopmentMealRecognitionEnabled, reserveMealScanAttempt, utcMealScanDayKey, SOULFUEL_MEAL_SCAN_DAILY_LIMIT, MEAL_SCAN_MAX_IMAGE_BYTES } from '../soulFuelMealRecognitionCore.ts';
import { calculateDiaryTotals } from '../foodDiaryUiCore.ts';
import { makeRemoteDiaryPayload, normalizeRemoteDiaryEntry } from '../foodDiarySyncCore.ts';

const image = Buffer.concat([Buffer.from([0xff,0xd8,0xff]),Buffer.from(Array.from({length:125},(_,i)=>i%251))]).toString('base64');
const input = (overrides={}) => ({ requestId:'11111111-1111-4111-8111-111111111111', imageMimeType:'image/jpeg', imageBase64:image, processingConsent:true, ...overrides });
const matchedNutrition = {status:'usda_matched',recordMatch:'unique_category_label',portionStatus:'visual_estimate',reviewRequired:true,source:'USDA FoodData Central',foodId:'12345',recordName:'Cooked rice',dataType:'SR Legacy',basis:'per_100g',estimatedPortionGrams:158,nutrientsPer100g:{caloriesKcal:130,proteinG:2.7,carbohydratesG:28.2,fatG:.3,fiberG:.4}};
const unavailableNutrition = {status:'unavailable',source:null,foodId:null,recordName:null,dataType:null,basis:null,estimatedPortionGrams:158,nutrientsPer100g:null};
const row = (overrides={}) => ({name:'Cooked rice',portion:'about one cup',estimatedGrams:158,calories:205,protein:4.3,carbs:44.5,fat:.4,fiber:.6,confidence:'medium',uncertainty:'Serving size is estimated from the image.',nutrition:matchedNutrition,...overrides});
const estimated = (foods=[row()],uncertainFoods=[])=>({status:'estimated',foods,uncertainFoods,disclaimer:'Visual estimate for member review.'});
const uncertain = {status:'uncertain',foods:[],uncertainFoods:[{description:'a partly obscured side dish',uncertainty:'The food identity is unclear.',confidence:'low'}],disclaimer:'No nutrition estimate is available.'};
const result = (value=estimated()) => validateMealRecognitionResponse(value);

test('photo analysis requires explicit consent, valid media, bounded size and rejects identity fields',()=>{
  assert.ok(validateMealRecognitionInput(input()));
  assert.equal(validateMealRecognitionInput(input({processingConsent:false})),null);
  assert.equal(validateMealRecognitionInput(input({user_id:'another-member'})),null);
  assert.equal(validateMealRecognitionInput(input({imageMimeType:'image/svg+xml'})),null);
  assert.equal(validateMealRecognitionInput(input({imageBase64:'not base64'.repeat(30)})),null);
  assert.equal(validateMealRecognitionInput(input({imageBase64:Buffer.alloc(MEAL_SCAN_MAX_IMAGE_BYTES+1,1).toString('base64')})),null);
});

test('photo signature must match picker MIME before any scan reservation or provider request',()=>{
  const png=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(48,7)]).toString('base64');
  const webp=Buffer.concat([Buffer.from('RIFF'),Buffer.from([40,0,0,0]),Buffer.from('WEBP'),Buffer.alloc(40,7)]).toString('base64');
  assert.equal(mealImageSignatureMatches('image/jpeg',image),true);
  assert.equal(mealImageSignatureMatches('image/png',png),true);
  assert.equal(mealImageSignatureMatches('image/webp',webp),true);
  assert.equal(mealImageSignatureMatches('image/png',image),false);
  assert.equal(validateMealRecognitionInput(input({imageMimeType:'image/png'})),null);
  assert.equal(validateMealRecognitionInput(input({imageBase64:`data:image/jpeg;base64,${image}`}))?.imageBase64,image);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  const analyze=screen.slice(screen.indexOf('const analyzeMealPhoto='),screen.indexOf('const runFoodSearch=',screen.indexOf('const analyzeMealPhoto=')));
  assert.ok(analyze.indexOf('mealImageSignatureMatches') < analyze.indexOf('reserveMealScanAttempt'));
  assert.match(analyze,/did not use a scan attempt/);
});

test('owner meal-photo attempts are member-scoped, capped at three per UTC day and reset at UTC midnight',async()=>{
  assert.equal(SOULFUEL_MEAL_SCAN_DAILY_LIMIT,3);
  assert.equal(utcMealScanDayKey(new Date('2026-11-25T23:59:59.000Z')),'2026-11-25');
  assert.equal(utcMealScanDayKey(new Date('2026-11-26T00:00:00.000Z')),'2026-11-26');
  const values=new Map(),storage={async getItem(key){return values.get(key)??null},async setItem(key,value){values.set(key,value)}};
  for(let i=0;i<3;i++)assert.deepEqual(await reserveMealScanAttempt(storage,'member-a',new Date('2026-11-25T23:59:59.000Z')),{allowed:true,used:i+1});
  assert.deepEqual(await reserveMealScanAttempt(storage,'member-a',new Date('2026-11-25T23:59:59.000Z')),{allowed:false,used:3});
  assert.deepEqual(await reserveMealScanAttempt(storage,'member-b',new Date('2026-11-25T23:59:59.000Z')),{allowed:true,used:1});
  assert.deepEqual(await reserveMealScanAttempt(storage,'member-a',new Date('2026-11-26T00:00:00.000Z')),{allowed:true,used:1});
});

test('USDA match metadata, nullable nutrients and uncertainty survive response validation',()=>{
  const parsed=result(estimated([row({protein:null,fiber:null})]));
  assert.equal(parsed.foods[0].nutrition.foodId,'12345');
  assert.equal(parsed.foods[0].nutrition.source,'USDA FoodData Central');
  assert.equal(parsed.foods[0].nutrition.basis,'per_100g');
  assert.equal(parsed.foods[0].nutrition.nutrientsPer100g.proteinG,2.7);
  assert.equal(parsed.foods[0].protein,null);
  assert.equal(parsed.foods[0].fiber,null);
  assert.equal(parsed.foods[0].uncertainty,row().uncertainty);
  assert.equal(validateMealRecognitionResponse(estimated([row({calories:Infinity})])),null);
  assert.equal(validateMealRecognitionResponse(estimated([row({nutrition:{...matchedNutrition,foodId:'not-a-usda-id'}})])),null);
});

test('ambiguous or unavailable foods remain reviewable without invented nutrients',()=>{
  const parsed=result(estimated([row({calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:unavailableNutrition})],[uncertain.uncertainFoods[0]]));
  assert.equal(parsed.foods[0].nutrition.status,'unavailable');
  assert.equal(parsed.foods[0].calories,null);
  assert.equal(parsed.uncertainFoods[0].description,'a partly obscured side dish');
  assert.deepEqual(result(uncertain),uncertain);
  const [incomplete]=confirmedMealReviewsToDiaryEntries([{id:'review-uncertain',estimate:parsed.foods[0],name:'Rice dish',grams:158}],'11111111-1111-4111-8111-111111111111','2026-11-23','Dinner');
  assert.equal(incomplete.nutritionStatus,'incomplete'); assert.equal(incomplete.calories,null); assert.equal(incomplete.providerRecordId,null);
  assert.equal(calculateDiaryTotals([incomplete],'2026-11-23').totals.calories,0);
  assert.equal(validateMealRecognitionResponse({...uncertain,foods:[row()]}),null);
  assert.equal(validateMealRecognitionResponse({status:'provider_error',foods:[],uncertainFoods:[],disclaimer:'failed'}),null);
  assert.equal(validateMealRecognitionResponse(estimated([row({nutrition:unavailableNutrition,calories:12})])),null);
});

test('all-uncertain results, including an empty uncertain list, remain a member-review outcome',()=>{
  assert.deepEqual(result({ ...uncertain, uncertainFoods: [] }), { ...uncertain, uncertainFoods: [] });
  const rows=createUncertainMealReviewRows(uncertain.uncertainFoods,'11111111-1111-4111-8111-111111111111');
  assert.equal(rows[0].editedDescription,uncertain.uncertainFoods[0].description);
  const corrected=editUncertainMealReview(rows,rows[0].id,'rice with vegetables');
  assert.equal(corrected[0].editedDescription,'rice with vegetables');
  assert.equal(corrected[0].description,uncertain.uncertainFoods[0].description);
  assert.throws(()=>createUncertainMealReviewRows(uncertain.uncertainFoods,'bad-id'),/Invalid uncertain/);
  assert.equal(validateMealRecognitionResponse({...uncertain,uncertainFoods:[{...uncertain.uncertainFoods[0],confidence:'high'}]}),null);
});

test('backend failure statuses map to actionable client categories without changing the recognition gate',()=>{
  assert.equal(mealRecognitionFailureCategory('entitlement_required'),'entitlement_required');
  assert.equal(mealRecognitionFailureCategory('invalid_request_or_missing_processing_consent'),'invalid_image');
  assert.equal(mealRecognitionFailureCategory('invalid_request'),'invalid_image');
  assert.equal(mealRecognitionFailureCategory('access_unavailable'),'service_unavailable');
  assert.equal(mealRecognitionFailureCategory('limiter_unavailable'),'service_unavailable');
  assert.equal(mealRecognitionFailureCategory(undefined,'FunctionsFetchError'),'network_error');
  assert.equal(mealRecognitionFailureCategory('VISION_PROVIDER_ERROR'),'provider_error');
});

test('real photo recognition is enabled only by explicit owner-field opt-in for the exact Development project',()=>{
  const base={enabled:'true',ownerField:'true',supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',projectRef:'rhkaerduobytsmezllpe'};
  assert.equal(isOwnerFieldDevelopmentMealRecognitionEnabled(base),true);
  assert.equal(isOwnerFieldDevelopmentMealRecognitionEnabled({...base,enabled:'false'}),false);
  assert.equal(isOwnerFieldDevelopmentMealRecognitionEnabled({...base,ownerField:'false'}),false);
  assert.equal(isOwnerFieldDevelopmentMealRecognitionEnabled({...base,supabaseUrl:'https://production.supabase.co'}),false);
  assert.equal(isOwnerFieldDevelopmentMealRecognitionEnabled({...base,projectRef:'production'}),false);
  assert.equal(isOwnerFieldDevelopmentMealRecognitionEnabled({...base,supabaseUrl:undefined}),false);
});

test('portion edits scale only USDA per-100-gram values and unknown nutrients remain null',()=>{
  const estimate=result().foods[0];
  const scaled=scaleMealEstimate(estimate,316);
  assert.equal(scaled.calories,410.8);
  assert.equal(scaled.protein,8.5);
  assert.equal(scaled.fiber,1.3);
  assert.equal(scaleMealEstimate({...estimate,nutrition:{...estimate.nutrition,nutrientsPer100g:{...estimate.nutrition.nutrientsPer100g,proteinG:null}}},158).protein,null);
  const unavailable=result(estimated([row({calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:unavailableNutrition})])).foods[0];
  assert.deepEqual(scaleMealEstimate(unavailable,200),{calories:null,protein:null,carbs:null,fat:null,fiber:null});
});

test('confirmed diary entry preserves USDA record provenance and account-scoped sync round-trips it',()=>{
  const estimate=result().foods[0];
  const [entry]=confirmedMealReviewsToDiaryEntries([{id:'food-1',estimate,name:'Cooked rice',grams:158}],'11111111-1111-4111-8111-111111111111','2026-11-23','Dinner');
  assert.equal(entry.nutritionStatus,'member-confirmed-estimate');
  assert.equal(entry.calories,205.4);
  assert.equal(entry.providerRecordId,'12345');
  assert.equal(entry.nutritionSource,'USDA FoodData Central');
  assert.equal(entry.nutritionBasis,'per_100g');
  assert.equal(entry.nutritionDataType,'SR Legacy');
  assert.equal(entry.nutritionRecordName,'Cooked rice');
  assert.match(entry.sourceAttribution,/USDA FoodData Central record 12345/);
  assert.match(entry.sourceAttribution,/per 100 g/);
  const payload=makeRemoteDiaryPayload(entry);
  assert.equal(payload.p_source,'custom');
  assert.equal(payload.p_nutrients.provider_record_id,'12345');
  assert.deepEqual(payload.p_nutrients.nutrition_basis_values,matchedNutrition.nutrientsPer100g);
  const restored=normalizeRemoteDiaryEntry({id:entry.id,consumed_at:'2026-11-23T12:00:00.000Z',meal_type:'dinner',food_name:entry.name,quantity:entry.quantity,serving_description:entry.portion,nutrients:payload.p_nutrients,source:'custom',barcode:null});
  assert.equal(restored.providerRecordId,'12345');
  assert.equal(restored.nutritionSource,'USDA FoodData Central');
  assert.equal(restored.nutritionBasis,'per_100g');
  assert.equal(restored.nutritionDataType,'SR Legacy');
  assert.equal(restored.nutritionRecordName,'Cooked rice');
  assert.deepEqual(restored.nutritionBasisValues,matchedNutrition.nutrientsPer100g);
  assert.match(restored.sourceAttribution,/USDA FoodData Central record 12345/);
  assert.equal(calculateDiaryTotals([restored],'2026-11-23').totals.calories,205.4);
});

test('changing food identity clears USDA association permanently and does not restore it if the old text is typed back',()=>{
  const estimate=result().foods[0];
  const edited={id:'food-1',estimate,name:'Brown rice',grams:158,identityEdited:true};
  const [entry]=confirmedMealReviewsToDiaryEntries([edited],'11111111-1111-4111-8111-111111111111','2026-11-23','Lunch');
  assert.equal(entry.name,'Brown rice'); assert.equal(entry.calories,null); assert.equal(entry.providerRecordId,null); assert.equal(entry.nutritionStatus,'incomplete');
  assert.match(entry.sourceAttribution,/USDA association and nutrients cleared/);
  const changeBack={...edited,name:'Cooked rice'};
  const [stillCleared]=confirmedMealReviewsToDiaryEntries([changeBack],'11111111-1111-4111-8111-111111111111','2026-11-23','Lunch');
  assert.equal(stillCleared.calories,null); assert.equal(stillCleared.providerRecordId,null);
});

test('duplicate confirmation remains idempotent and results cannot cross accounts',()=>{
  const rowData={id:'photo-0',estimate:result().foods[0],name:'Cooked rice',grams:158};
  const a=confirmedMealReviewsToDiaryEntries([rowData],'11111111-1111-4111-8111-111111111111','2026-11-23','Snack');
  const duplicate=confirmedMealReviewsToDiaryEntries([rowData],'11111111-1111-4111-8111-111111111111','2026-11-23','Snack');
  assert.equal(a[0].id,duplicate[0].id); assert.equal(a[0].meal,'Snack');
  assert.equal(canApplyMealRecognitionResult('member-a','member-a'),true);
  assert.equal(canApplyMealRecognitionResult('member-a','member-b'),false);
  assert.equal(canApplyMealRecognitionResult('member-a',null),false);
  assert.throws(()=>confirmedMealReviewsToDiaryEntries([{...rowData,id:'same'},{...rowData,id:'same'}],'11111111-1111-4111-8111-111111111111','2026-11-23','Dinner'),/duplicate/);
});

test('photo client enforces the explicit owner-field Development opt-in and preserves review safeguards',()=>{
  const client=readFileSync(resolve('mealRecognitionClient.ts'),'utf8');
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(client,/isOwnerFieldDevelopmentMealRecognitionEnabled/);
  assert.match(client,/SOULFUEL_MEAL_SCAN_BUILD_CONFIG\.enabled === true/);
  assert.match(client,/SOULFUEL_MEAL_RECOGNITION_BUILD_MARKER === expectedEnabledBuildMarker/);
  assert.match(client,/EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED/);
  assert.match(client,/validateMealRecognitionResponse\(response\)/);
  assert.match(client,/provider_error/);
  assert.match(client,/supabase\.auth\.getUser\(\)/);
  assert.match(client,/data\.user\.id !== expectedMemberId/);
  assert.match(client,/functions\.invoke\('soulfuel-meal-recognition'/);
  assert.doesNotMatch(client,/user_id:|member_id:/);
  assert.match(screen,/I agree to send this meal photo to OpenAI/);
  assert.match(screen,/testID=\{SOULFUEL_MEAL_RECOGNITION_BUILD_MARKER\}/);
  assert.match(screen,/Up to 3 scans per UTC day/);
  assert.match(screen,/reserveMealScanAttempt\(AsyncStorage,owner\)/);
  assert.match(screen,/canApplyMealRecognitionResult\(owner,memberIdRef\.current\)/);
  assert.doesNotMatch(screen,/No foods could be identified with enough confidence/);
  assert.match(screen,/mealRecognitionStatus==='uncertain'/);
  assert.match(screen,/Edit uncertain food description/);
  assert.match(screen,/Enter a food to review manually/);
  assert.match(screen,/createUncertainMealReviewRows\(result\.uncertainFoods,requestId\)/);
  assert.match(screen,/Review and confirm meal/);
  assert.match(screen,/setMealRecognitionStatus\(null\)/);
  assert.match(screen,/I understand portions and nutrients are estimates and API abuse-monitoring may retain the image up to 30 days by default/);
  assert.match(screen,/USDA ID \$\{provenance\.foodId\}/);
  assert.match(screen,/per 100 g/);
  assert.match(screen,/identityEdited/);
  assert.doesNotMatch(screen,/DEVELOPMENT MOCK|Load synthetic candidates|runDevelopmentPhotoMock/);
});
