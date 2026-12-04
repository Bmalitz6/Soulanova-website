import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { validateMealRecognitionInput, mealImageSignatureMatches, validateMealRecognitionResponse, validateMealScanAllowance, formatMealScanResetUtc, confirmedMealReviewsToDiaryEntries, scaleMealEstimate, scaleMealReviewNutrition, mealReviewNutritionTotals, canApplyMealRecognitionResult, createUncertainMealReviewRows, createUnmatchedMealComponentReviews, createUnmatchedMealReviewRow, createMemberEnteredMealReviewRow, parseMemberEnteredPortionGrams, suggestCompositeMealComponents, editUncertainMealReview, mealRecognitionFailureCategory, MEAL_SCAN_MAX_IMAGE_BYTES, memberSelectedUsdaNutrition, applyMemberSelectedUsdaMatch, applyMemberSelectedUsdaMatchToDiaryEntry, foodNutritionCategoryMatches, COOKED_STEAK_CUTS, isCookedSteakRecordForCut, cookedSteakSearchQuery, withPhotoMealCategory, unmatchedMealNutritionMessage } from '../soulFuelMealRecognitionCore.ts';
import { calculateDiaryTotals } from '../foodDiaryUiCore.ts';
import { diarySyncRetryDelayMs, makeRemoteDiaryPayload, normalizeRemoteDiaryEntry, reviewedDiaryEntriesReadBack, persistReviewedDiaryEntriesWithReadback } from '../foodDiarySyncCore.ts';
import {defaultMealPortionUnit,diaryPortionWeightGrams,displayDiaryPortion,formatPortion,gramsToPortion,portionToGrams,GRAMS_PER_OUNCE,parsePortionDescription} from '../mealPortionUnits.ts';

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

test('photo signature must match picker MIME before any network request',()=>{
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
  assert.ok(analyze.indexOf('mealImageSignatureMatches') < analyze.indexOf('recognizeMealPhoto'));
  assert.doesNotMatch(analyze,/reserveMealScanAttempt|SOULFUEL_MEAL_SCAN_DAILY_LIMIT/);
  assert.match(analyze,/did not use a scan attempt/);
});

test('scan allowance is accepted only from a validated server response and UTC reset time',()=>{
  const scanAllowance={dailyLimit:6,remaining:5,resetsAtUtc:'2026-12-01T00:00:00.000Z'};
  assert.deepEqual(validateMealScanAllowance(scanAllowance),scanAllowance);
  assert.deepEqual(result({...estimated(),scanAllowance}).scanAllowance,scanAllowance);
  assert.equal(validateMealScanAllowance({...scanAllowance,remaining:7}),null);
  assert.equal(validateMealScanAllowance({...scanAllowance,resetsAtUtc:'2026-12-01T01:00:00.000Z'}),null);
  assert.equal(validateMealScanAllowance({...scanAllowance,unexpected:'count'}),null);
  assert.match(formatMealScanResetUtc(scanAllowance.resetsAtUtc),/midnight UTC on Dec 1, 2026/);
  assert.equal(formatMealScanResetUtc('bad'),'midnight UTC');
  assert.equal(result(estimated()).scanAllowance,undefined);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/The authenticated service controls the daily photo allowance/);
  assert.match(screen,/mealScanAllowance\.remaining/);
  assert.match(screen,/No photo scans remain today/);
  assert.match(screen,/formatMealScanResetUtc/);
  assert.doesNotMatch(screen,/Up to 3 scans per UTC day|SOULFUEL_MEAL_SCAN_DAILY_LIMIT|reserveMealScanAttempt/);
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

test('Build 103 meal response auto-scales ordinary USDA matches and keeps ambiguous cheese as the exception',()=>{
  const food=(name,recordName,grams,id,outcome='matched')=>{
    if(outcome!=='matched') return row({name,portion:`${grams} g`,estimatedGrams:grams,calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:{...unavailableNutrition,matchOutcome:outcome,estimatedPortionGrams:grams}});
    const basis={caloriesKcal:120,proteinG:18,carbohydratesG:14,fatG:3,fiberG:2};
    return row({name,portion:`${grams} g`,estimatedGrams:grams,calories:120,protein:18,carbs:14,fat:3,fiber:2,nutrition:{...matchedNutrition,matchOutcome:'matched',foodId:id,recordName,estimatedPortionGrams:grams,nutrientsPer100g:basis}});
  };
  const parsed=result(estimated([
    food('Roasted potato wedges','Potatoes, roasted, NFS',170,'990001'),
    food('Broccoli','Broccoli, NFS',90,'990003'),
    food('Beef','Beef, cooked, NFS',140,'990005'),
    food('Onions','Onions, NFS',20,'990007'),
    food('Cheese','Cheese',25,'', 'ambiguous'),
  ]));
  assert.ok(parsed);
  assert.deepEqual(parsed.foods.slice(0,4).map(item=>item.nutrition.matchOutcome),['matched','matched','matched','matched']);
  assert.deepEqual(parsed.foods.slice(0,4).map(item=>item.protein),[30.6,16.2,25.2,3.6]);
  assert.deepEqual(parsed.foods.slice(0,4).map(item=>item.calories),[204,108,168,24]);
  assert.equal(parsed.foods[4].nutrition.matchOutcome,'ambiguous');
  assert.equal(parsed.foods[4].protein,null);
  const reviews=parsed.foods.map((estimate,index)=>({id:`meal-${index}`,estimate,name:estimate.name,grams:estimate.estimatedGrams}));
  const saved=confirmedMealReviewsToDiaryEntries(reviews,'11111111-1111-4111-8111-111111111111','2026-12-04','Dinner');
  assert.equal(saved.length,5);
  assert.ok(saved.every(entry=>entry.meal==='Dinner'));
  assert.deepEqual(saved.slice(0,4).map(entry=>entry.protein),[30.6,16.2,25.2,3.6]);
  assert.equal(saved[4].nutritionStatus,'incomplete');
  assert.equal(unmatchedMealNutritionMessage('ambiguous'),'A few USDA foods could fit. Choose the closest match to add nutrition.');
  assert.equal(unmatchedMealNutritionMessage('lookup_unavailable'),'Nutrition lookup is temporarily unavailable. You can review it later.');
  assert.equal(validateMealRecognitionResponse(estimated([row({nutrition:{...matchedNutrition,matchOutcome:'wrong_outcome'}})])),null);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/unmatchedMealNutritionMessage\(provenance\.matchOutcome\)/);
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

test('photo meal destination is explicit, editable on review, and saved with the reviewed draft',()=>{
  const original={requestId:input().requestId,memberId:'member-1',day:'2026-12-04',meal:'Lunch'};
  const dinner=withPhotoMealCategory(original,'Dinner');
  assert.deepEqual(dinner,{...original,meal:'Dinner'});
  const [entry]=confirmedMealReviewsToDiaryEntries([{id:'photo-food',estimate:result().foods[0],name:'Cooked rice',grams:158}],dinner.requestId,dinner.day,dinner.meal);
  assert.equal(entry.meal,'Dinner');
  assert.equal(confirmedMealReviewsToDiaryEntries([{id:'photo-food',estimate:result().foods[0],name:'Cooked rice',grams:158}],original.requestId,original.day,original.meal)[0].meal,'Lunch');
  assert.equal(withPhotoMealCategory(null,'Dinner'),null);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/Save to/);
  assert.match(screen,/accessibilityLabel=\{`Save meal to \$\{category\}`\}/);
  assert.match(screen,/choosePhotoMealCategory\(category\)/);
  assert.match(screen,/confirmedMealReviewsToDiaryEntries\(mealReviewRows,draft\.requestId,draft\.day,draft\.meal\)/);
});

test('backend feature, budget and transport failures map to actionable server-controlled statuses',()=>{
  assert.equal(mealRecognitionFailureCategory('entitlement_required'),'entitlement_required');
  assert.equal(mealRecognitionFailureCategory('invalid_request_or_missing_processing_consent'),'invalid_image');
  assert.equal(mealRecognitionFailureCategory('invalid_request'),'invalid_image');
  assert.equal(mealRecognitionFailureCategory('access_unavailable'),'service_unavailable');
  assert.equal(mealRecognitionFailureCategory('limiter_unavailable'),'service_unavailable');
  assert.equal(mealRecognitionFailureCategory(undefined,'FunctionsFetchError'),'network_error');
  assert.equal(mealRecognitionFailureCategory('VISION_PROVIDER_ERROR'),'provider_error');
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

test('recognized common foods require an explicit eligible USDA record selection before nutrition is attached',()=>{
  const noNutrition=validateMealRecognitionResponse(estimated([row({calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:unavailableNutrition})])).foods[0];
  const chicken={provider:'USDA FoodData Central',providerRecordId:'171077',name:'Chicken, broilers or fryers, breast, meat only, cooked, roasted',fdcDataType:'SR Legacy',per100g:{caloriesKcal:165,proteinG:31,carbohydratesG:0,fatG:3.6,fiberG:null}};
  const cucumber={...chicken,providerRecordId:'168409',name:'Cucumber, with peel, raw',fdcDataType:'Foundation',per100g:{caloriesKcal:15,proteinG:.65,carbohydratesG:3.63,fatG:.11,fiberG:.5}};
  const candidates=[chicken,cucumber].map(candidate=>memberSelectedUsdaNutrition(candidate,240));
  assert.equal(candidates[0].foodId,'171077'); assert.equal(candidates[1].foodId,'168409');
  assert.equal(noNutrition.nutrition.status,'unavailable');
  const selected=applyMemberSelectedUsdaMatch(noNutrition,chicken,240);
  assert.equal(selected.nutrition.recordMatch,'member_selected_search');
  assert.deepEqual(scaleMealEstimate(selected,240),{calories:396,protein:74.4,carbs:0,fat:8.6,fiber:null});
  assert.equal(noNutrition.nutrition.status,'unavailable','search candidates must not mutate the recognized estimate');
  assert.equal(memberSelectedUsdaNutrition({...chicken,provider:'Open Food Facts'},240),null);
  assert.equal(memberSelectedUsdaNutrition({...chicken,fdcDataType:'Branded'},240),null);
  assert.equal(memberSelectedUsdaNutrition({...chicken,providerRecordId:'fdc:171077'},240),null);
  assert.equal(memberSelectedUsdaNutrition({...chicken,per100g:{caloriesKcal:null,proteinG:null,carbohydratesG:null,fatG:null,fiberG:null}},240),null);
  assert.equal(memberSelectedUsdaNutrition({...chicken,per100g:{...chicken.per100g,proteinG:NaN}},240),null);
});

test('Build 96 steak and squash mappings preserve the exact USDA basis and reject sauce records',()=>{
  const steak={provider:'USDA FoodData Central',providerRecordId:'999001',name:'Beef, steak, cooked, grilled',fdcDataType:'SR Legacy',per100g:{caloriesKcal:255,proteinG:25,carbohydratesG:0,fatG:16,fiberG:null}};
  const steakRow=createUnmatchedMealReviewRow('Steak',312,'steak-row');
  const matched=applyMemberSelectedUsdaMatch(steakRow.estimate,steak,312);
  assert.ok(matched);
  assert.deepEqual(scaleMealEstimate(matched,312),{calories:795.6,protein:78,carbs:0,fat:49.9,fiber:null});
  assert.equal(applyMemberSelectedUsdaMatch(steakRow.estimate,{...steak,name:'Steak sauce, tomato based'},312),null);
  const squash={...steak,providerRecordId:'999002',name:'Squash, summer, yellow, cooked, boiled, drained',per100g:{caloriesKcal:20,proteinG:1.2,carbohydratesG:4.3,fatG:.2,fiberG:1.1}};
  const squashRow=createUnmatchedMealReviewRow('Yellow squash',113,'squash-row');
  assert.ok(applyMemberSelectedUsdaMatch(squashRow.estimate,squash,113));
  assert.equal(foodNutritionCategoryMatches('Yellow squash','Squash, summer, yellow, cooked, boiled, drained'),true);
});

test('steak rejects explicit sauce and composite USDA record categories without inventing numeric thresholds',()=>{
  assert.equal(foodNutritionCategoryMatches('Sliced steak','Beef, steak, cooked'),true);
  assert.equal(foodNutritionCategoryMatches('Sliced steak','Beef steak pie, cooked'),false);
  assert.equal(foodNutritionCategoryMatches('Sliced steak','Sauce, tomato-based, steak sauce'),false);
  const sauce=result(estimated([row({name:'Sliced steak',nutrition:{...matchedNutrition,recordName:'Sauce, tomato-based, steak sauce'}})])).foods[0];
  assert.equal(sauce.nutrition.status,'unavailable');
  assert.equal(sauce.protein,null); assert.equal(sauce.carbs,null); assert.equal(sauce.calories,null);
  assert.match(sauce.uncertainty,/category/i);
  const candidate={provider:'USDA FoodData Central',providerRecordId:'90001',name:'Beef, steak, cooked',fdcDataType:'SR Legacy',per100g:{caloriesKcal:210,proteinG:3.2,carbohydratesG:31,fatG:8,fiberG:null}};
  const unmatched=result(estimated([row({name:'Sliced steak',nutrition:unavailableNutrition,calories:null,protein:null,carbs:null,fat:null,fiber:null})])).foods[0];
  assert.ok(applyMemberSelectedUsdaMatch(unmatched,candidate,249));
});

test('member-selected steak cuts only accept cooked USDA records for that exact cut',()=>{
  assert.deepEqual(COOKED_STEAK_CUTS.map(cut=>cut.id),['top_sirloin','ribeye','new_york_strip','tenderloin','flank','skirt','round']);
  assert.equal(cookedSteakSearchQuery('top_sirloin','grilled'),'Beef top sirloin steak cooked grilled');
  assert.equal(cookedSteakSearchQuery('new_york_strip','broiled'),'Beef New York strip steak cooked broiled');
  assert.equal(isCookedSteakRecordForCut('top_sirloin','grilled','Beef, top sirloin steak, boneless, separable lean only, cooked, grilled'),true);
  assert.equal(isCookedSteakRecordForCut('ribeye','grilled','Beef, rib eye steak, boneless, cooked, grilled'),true);
  assert.equal(isCookedSteakRecordForCut('new_york_strip','broiled','Beef, New York strip steak, cooked, broiled'),true);
  assert.equal(isCookedSteakRecordForCut('tenderloin','roasted','Beef, tenderloin steak, cooked, roasted'),true);
  assert.equal(isCookedSteakRecordForCut('flank','grilled','Beef, flank steak, cooked, grilled'),true);
  assert.equal(isCookedSteakRecordForCut('skirt','grilled','Beef, skirt steak, cooked, grilled'),true);
  assert.equal(isCookedSteakRecordForCut('round','pan_fried','Beef, round steak, cooked, pan fried'),true);
  assert.equal(isCookedSteakRecordForCut('top_sirloin','grilled','Beef, rib eye steak, cooked, grilled'),false,'a different cut must not be substituted');
  assert.equal(isCookedSteakRecordForCut('top_sirloin','grilled','Beef, top sirloin steak, raw'),false,'raw data is not a cooked estimate');
  assert.equal(isCookedSteakRecordForCut('top_sirloin','grilled','CRACKER BARREL, steak fries'),false);
  assert.equal(isCookedSteakRecordForCut('top_sirloin','grilled','Swiss steak, cooked'),false);
  assert.equal(isCookedSteakRecordForCut('top_sirloin','grilled','Sauce, tomato-based, steak sauce'),false);
});

test('USDA-backed photo totals are recalculated from the attached record and portion, never stale response macros',()=>{
  const parsed=result(estimated([row({name:'Steak',estimatedGrams:249,calories:795,protein:8,carbs:77,fat:19,fiber:null,nutrition:{...matchedNutrition,recordName:'Beef, steak, cooked',estimatedPortionGrams:249,nutrientsPer100g:{caloriesKcal:255,proteinG:25,carbohydratesG:0,fatG:17,fiberG:null}}})])).foods[0];
  assert.deepEqual([parsed.calories,parsed.protein,parsed.carbs,parsed.fat,parsed.fiber],[635,62.3,0,42.3,null]);
  assert.equal(parsed.nutrition.nutrientsPer100g.fiberG,null);
});

test('US diary portions display ounces while preserving canonical gram conversion and remote persistence',()=>{
  assert.equal(displayDiaryPortion('249 g','en-US'),'8.8 oz');
  assert.equal(displayDiaryPortion('8.8 oz','en-US'),'8.8 oz');
  assert.equal(displayDiaryPortion('249 g','en-GB'),'249 g');
  assert.ok(Math.abs(diaryPortionWeightGrams('8.8 oz')-8.8*GRAMS_PER_OUNCE)<1e-9);
  assert.equal(diaryPortionWeightGrams('8.8 oz',249),249);
  assert.deepEqual(parsePortionDescription('8.8 oz'),{amount:8.8,unit:'oz'});
  const entry={id:'saved-steak',name:'Sliced steak',day:'2026-12-03',meal:'Dinner',portion:'249 g',quantity:249,calories:500,protein:8,carbs:77,fat:10,fiber:null,source:'AI photo estimate',nutritionStatus:'incomplete',syncStatus:'pending'};
  const payload=makeRemoteDiaryPayload(entry);
  assert.equal(payload.p_quantity,249);
  assert.equal(payload.p_serving_description,'249 g');
  const roundTrip=normalizeRemoteDiaryEntry({id:entry.id,consumed_at:'2026-12-03T12:00:00Z',meal_type:'dinner',food_name:entry.name,quantity:payload.p_quantity,serving_description:payload.p_serving_description,nutrients:payload.p_nutrients,source:'custom',barcode:null});
  assert.equal(displayDiaryPortion(roundTrip.portion,'en-US'),'8.8 oz');
  assert.equal(diaryPortionWeightGrams(roundTrip.portion,roundTrip.quantity),249);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/diaryPortionLabel\(e\)/);
  assert.match(screen,/USDA FDC \{e\.providerRecordId\}.*per 100 g/s);
});

test('baked potato and butter split into editable estimated portions without assigning nutrition',()=>{
  assert.deepEqual(suggestCompositeMealComponents('baked potato with butter'),[
    {name:'Baked potato',grams:227},{name:'Butter',grams:14},
  ]);
  const components=suggestCompositeMealComponents('baked potato with butter');
  const rows=createUnmatchedMealComponentReviews(components,'11111111-1111-4111-8111-111111111111','photo composite');
  assert.deepEqual(rows.map(item=>item.grams),[227,14]);
  assert.ok(rows.every(item=>item.estimate.nutrition.status==='unavailable'));
  assert.equal(suggestCompositeMealComponents('steak with herbs'),null);
});

test('manual meal-draft portions use ounces or grams and remain editable, scaled and user-sourced',()=>{
  assert.equal(parseMemberEnteredPortionGrams('3 oz'),85.048569375);
  assert.equal(parseMemberEnteredPortionGrams('85 g'),85);
  assert.equal(parseMemberEnteredPortionGrams('1 serving'),null);
  const entered=createMemberEnteredMealReviewRow('Roasted squash',85,'manual-row',{calories:40,protein:2,carbs:8,fat:1,fiber:2});
  const totals=mealReviewNutritionTotals([entered]);
  assert.deepEqual(Object.fromEntries(Object.entries(totals).map(([key,value])=>[key,value.value])),{calories:40,protein:2,carbs:8,fat:1,fiber:2});
  assert.equal(scaleMealReviewNutrition(entered,170).calories,80);
  const [saved]=confirmedMealReviewsToDiaryEntries([entered],'11111111-1111-4111-8111-111111111111','2026-11-23','Dinner');
  assert.equal(saved.source,'Member-entered food');
  assert.equal(saved.nutritionStatus,'user-supplied');
  assert.equal(saved.calories,40);
  assert.equal(saved.providerRecordId,null);
  const edited={...entered,name:'Different food',identityEdited:true};
  assert.equal(mealReviewNutritionTotals([edited]).calories.value,null);
});

test('one meal-draft save writes every reviewed item once and preserves source/account-safe fields',async()=>{
  const steak=validateMealRecognitionResponse(estimated([row({name:'Steak',estimatedGrams:312,portion:'about 11 oz',nutrition:{...matchedNutrition,recordName:'Beef, steak, cooked, grilled',estimatedPortionGrams:312,nutrientsPer100g:{caloriesKcal:255,proteinG:25,carbohydratesG:0,fatG:16,fiberG:null}}})])).foods[0];
  const potatoCandidate={provider:'USDA FoodData Central',providerRecordId:'11101',name:'Potatoes, baked, flesh and skin, without salt',fdcDataType:'SR Legacy',per100g:{caloriesKcal:93,proteinG:2.5,carbohydratesG:21.2,fatG:.1,fiberG:2.2}};
  const butterCandidate={provider:'USDA FoodData Central',providerRecordId:'11102',name:'Butter, salted',fdcDataType:'SR Legacy',per100g:{caloriesKcal:717,proteinG:.9,carbohydratesG:.1,fatG:81.1,fiberG:null}};
  const potatoSeed=createUnmatchedMealReviewRow('Baked potato',227,'potato-row');
  const butterSeed=createUnmatchedMealReviewRow('Butter',14,'butter-row');
  const potatoMatch=applyMemberSelectedUsdaMatch(potatoSeed.estimate,potatoCandidate,227);
  const butterMatch=applyMemberSelectedUsdaMatch(butterSeed.estimate,butterCandidate,14);
  const manual=createMemberEnteredMealReviewRow('Vegetable seasoning',3,'manual-row',{calories:5,protein:0,carbs:1,fat:0,fiber:0});
  const rows=[{id:'steak-row',estimate:steak,name:'Steak',grams:312},{...potatoSeed,estimate:potatoMatch},{...butterSeed,estimate:butterMatch},manual];
  const entries=confirmedMealReviewsToDiaryEntries(rows,'11111111-1111-4111-8111-111111111111','2026-12-03','Dinner');
  assert.equal(entries.length,4);
  assert.equal(entries[0].protein,78);
  assert.equal(entries[1].providerRecordId,'11101');
  assert.equal(entries[2].providerRecordId,'11102');
  assert.equal(entries[3].nutritionStatus,'user-supplied');
  assert.ok(entries.every(entry=>entry.meal==='Dinner'&&entry.day==='2026-12-03'));
  const stored=new Map();let writes=0;
  const storage={getItem:async key=>stored.get(key)??null,setItem:async(key,value)=>{writes++;stored.set(key,value)}};
  const readBack=await persistReviewedDiaryEntriesWithReadback(storage,'member-diary',entries,entries);
  assert.equal(writes,1);
  assert.equal(readBack.length,4);
  assert.deepEqual(readBack.map(entry=>entry.id),entries.map(entry=>entry.id));
});

test('meal draft survives lookup navigation and only the final Save Meal persists its rows',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  const section=screen.slice(screen.indexOf('const setSection='),screen.indexOf('const today=',screen.indexOf('const setSection=')));
  assert.doesNotMatch(section,/clearMealPhotoReview/);
  assert.match(screen,/type PhotoMealDraftContext\} from '\.\/soulFuelMealRecognitionCore'/);
  assert.match(screen,/Meal draft saved/);
  assert.match(screen,/Return to meal draft/);
  const saveProduct=screen.slice(screen.indexOf('const saveProduct='),screen.indexOf('const openProductSelection=',screen.indexOf('const saveProduct=')));
  assert.ok(saveProduct.indexOf('if(activeMealDraft&&mealDraftLookupTarget)')<saveProduct.indexOf('saveScannedFoodOnce'));
  assert.match(saveProduct,/setMealReviewRows\(old=>\[\.\.\.old,row\]\)/);
  const saveMeal=screen.slice(screen.indexOf('const saveMealReview='),screen.indexOf('const runFoodSearch=',screen.indexOf('const saveMealReview=')));
  assert.match(saveMeal,/confirmedMealReviewsToDiaryEntries\(mealReviewRows,draft\.requestId,draft\.day,draft\.meal\)/);
  assert.match(saveMeal,/persistReviewedDiaryEntriesWithReadback/);
  assert.match(saveMeal,/next\.forEach\(entry=>void syncOne\(entry\)\)/);
  assert.match(screen,/Reference 3\.5 oz \(100 g\): \{provenance\.nutrientsPer100g\?\.caloriesKcal/);
  assert.match(screen,/Break into ingredients/);
});

test('member-selected USDA nutrition is portion-scaled and saved with truthful provenance for local and account round trips',async()=>{
  const noNutrition=validateMealRecognitionResponse(estimated([row({name:'Grilled chicken breast',calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:unavailableNutrition})])).foods[0];
  const candidate={provider:'USDA FoodData Central',providerRecordId:'171077',name:'Chicken, broilers or fryers, breast, meat only, cooked, roasted',fdcDataType:'SR Legacy',per100g:{caloriesKcal:165,proteinG:31,carbohydratesG:0,fatG:3.6,fiberG:null}};
  const selected=applyMemberSelectedUsdaMatch(noNutrition,candidate,240);
  const reviewed={...selected,name:'Grilled chicken breast'};
  const [entry]=confirmedMealReviewsToDiaryEntries([{id:'photo-chicken',estimate:reviewed,name:'Grilled chicken breast',grams:240}],'11111111-1111-4111-8111-111111111111','2026-11-28','Lunch');
  assert.equal(entry.nutritionStatus,'member-confirmed-estimate');
  assert.equal(entry.calories,396); assert.equal(entry.protein,74.4); assert.equal(entry.carbs,0); assert.equal(entry.fat,8.6); assert.equal(entry.fiber,null);
  assert.equal(entry.providerRecordId,'171077'); assert.equal(entry.nutritionRecordName,candidate.name);
  assert.match(entry.sourceAttribution,/member-selected USDA search record 171077/);
  const localStorage=new Map();
  const storage={async getItem(key){return localStorage.get(key)??null},async setItem(key,value){localStorage.set(key,value)}};
  const localReadBack=await persistReviewedDiaryEntriesWithReadback(storage,'member-food-diary',[entry],[entry]);
  assert.equal(reviewedDiaryEntriesReadBack([entry],localReadBack),true);
  assert.equal(reviewedDiaryEntriesReadBack([entry],[{...localReadBack[0],protein:77}]),false);
  const failingStorage={...storage,async getItem(key){const value=JSON.parse(localStorage.get(key));value[0].calories=1;return JSON.stringify(value)}};
  await assert.rejects(()=>persistReviewedDiaryEntriesWithReadback(failingStorage,'member-food-diary',[entry],[entry]),/readback/);
  const payload=makeRemoteDiaryPayload(entry);
  assert.equal(payload.p_nutrients.nutrition_status,'member-confirmed-estimate');
  assert.equal(payload.p_nutrients.calories,396); assert.equal(payload.p_nutrients.fiber,null);
  assert.equal(payload.p_nutrients.provider_record_id,'171077');
  const restored=normalizeRemoteDiaryEntry({id:entry.id,consumed_at:'2026-11-28T12:00:00.000Z',meal_type:'lunch',food_name:entry.name,quantity:240,serving_description:'240 g',nutrients:payload.p_nutrients,source:'custom',barcode:null});
  assert.equal(restored.syncStatus,'synced'); assert.equal(restored.nutritionStatus,'member-confirmed-estimate');
  assert.equal(restored.calories,396); assert.equal(restored.protein,74.4); assert.equal(restored.fiber,null); assert.equal(restored.providerRecordId,'171077');
  assert.match(restored.sourceAttribution,/member-selected USDA search record/);
});

test('meal review summary recalculates matched nutrients from portions without showing unknown values as zero',()=>{
  const matched=result(estimated([row({name:'Brown rice',estimatedGrams:100,nutrition:{...matchedNutrition,recordName:'Brown rice',estimatedPortionGrams:100,nutrientsPer100g:{caloriesKcal:111,proteinG:2.6,carbohydratesG:23,fatG:.9,fiberG:1.8}}})])).foods[0];
  const unmatched=result(estimated([row({name:'Mixed vegetables',estimatedGrams:90,calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:{...unavailableNutrition,estimatedPortionGrams:90}})])).foods[0];
  const totals=mealReviewNutritionTotals([{id:'matched',estimate:matched,name:matched.name,grams:158},{id:'unmatched',estimate:unmatched,name:unmatched.name,grams:90}]);
  assert.equal(totals.calories.value,175.4);
  assert.equal(totals.calories.complete,false);
  assert.equal(totals.protein.value,4.1);
  assert.equal(totals.protein.complete,false);
  const edited=mealReviewNutritionTotals([{id:'edited',estimate:matched,name:'A different ingredient',grams:158,identityEdited:true}]);
  assert.equal(edited.calories.value,null);
  assert.equal(edited.calories.complete,false);
});

test('US meal portions default to ounces while preserving canonical gram conversion and exact nutrient scaling',()=>{
  assert.equal(defaultMealPortionUnit('en-US'),'oz');
  assert.equal(defaultMealPortionUnit('es-US'),'oz');
  assert.equal(defaultMealPortionUnit('en-GB'),'g');
  assert.equal(gramsToPortion(280,'oz'),280/GRAMS_PER_OUNCE);
  assert.ok(Math.abs(portionToGrams(9.876,'oz')-279.9799)<0.01);
  assert.equal(formatPortion(280,'oz'),'9.9 oz');
  const steak=result(estimated([row({name:'Steak',estimatedGrams:280,nutrition:{...matchedNutrition,recordName:'Beef, steak, cooked',estimatedPortionGrams:280,nutrientsPer100g:{caloriesKcal:255,proteinG:25,carbohydratesG:0,fatG:17,fiberG:null}}})])).foods[0];
  const totals=mealReviewNutritionTotals([{id:'steak',estimate:steak,name:steak.name,grams:280}]);
  assert.equal(totals.calories.value,714);
  assert.equal(totals.protein.value,70);
  const changed=mealReviewNutritionTotals([{id:'steak',estimate:steak,name:steak.name,grams:140}]);
  assert.equal(changed.calories.value,357);
  assert.equal(changed.protein.value,35);
});

test('partial steak protein is shown as a lower-bound total until a verified record supplies it',()=>{
  const steak=result(estimated([row({name:'Steak',estimatedGrams:280,calories:714,protein:null,nutrition:{...matchedNutrition,recordName:'Beef steak record',estimatedPortionGrams:280,nutrientsPer100g:{caloriesKcal:255,proteinG:null,carbohydratesG:0,fatG:17,fiberG:null}}})])).foods[0];
  const zucchini=result(estimated([row({name:'Zucchini',estimatedGrams:100,nutrition:{...matchedNutrition,recordName:'Zucchini record',estimatedPortionGrams:100,nutrientsPer100g:{caloriesKcal:17,proteinG:1.2,carbohydratesG:3.1,fatG:.3,fiberG:1}}})])).foods[0];
  const totals=mealReviewNutritionTotals([{id:'steak',estimate:steak,name:steak.name,grams:280},{id:'zucchini',estimate:zucchini,name:zucchini.name,grams:100}]);
  assert.equal(totals.calories.value,731);
  assert.equal(totals.protein.value,1.2);
  assert.equal(totals.protein.complete,false);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/complete\?'':'At least '/);
  assert.match(screen,/Reference 3\.5 oz \(100 g\):/);
  assert.match(screen,/mealTotalLabel\(metric\.value,metric\.complete,''\)/);
});

test('steak nutrition rejects tomato steak sauce while retaining valid beef protein mapping',()=>{
  const steakWithSauceRecord=row({name:'Sliced steak',nutrition:{...matchedNutrition,recordName:'Sauce, tomato-based, steak sauce'}});
  const parsed=result(estimated([steakWithSauceRecord]));
  assert.ok(parsed);
  assert.equal(parsed.foods[0].nutrition.status,'unavailable');
  assert.equal(parsed.foods[0].nutrition.foodId,null);
  assert.deepEqual([parsed.foods[0].calories,parsed.foods[0].protein,parsed.foods[0].carbs,parsed.foods[0].fat],[null,null,null,null]);
  assert.match(parsed.foods[0].uncertainty,/category/i);
  const steak={...matchedNutrition,recordName:'Beef, top sirloin steak, cooked'};
  assert.equal(foodNutritionCategoryMatches('Sliced steak',steak.recordName),true);
  assert.equal(foodNutritionCategoryMatches('Sliced steak','Sauce, tomato-based, steak sauce'),false);
  assert.equal(foodNutritionCategoryMatches('Baked potato with butter','Potatoes, baked, flesh and skin'),false);
  assert.equal(foodNutritionCategoryMatches('Grilled yellow squash','Squash, summer, yellow, cooked'),true);
  const noNutritionSteak=result(estimated([row({name:'Sliced steak',calories:null,protein:null,carbs:null,fat:null,fiber:null,nutrition:{...unavailableNutrition}})])).foods[0];
  const sauceCandidate={provider:'USDA FoodData Central',providerRecordId:'333',name:'Sauce, tomato-based, steak sauce',fdcDataType:'SR Legacy',per100g:{caloriesKcal:100,proteinG:1,carbohydratesG:20,fatG:0,fiberG:0}};
  assert.equal(applyMemberSelectedUsdaMatch(noNutritionSteak,sauceCandidate,280),null);
  const verifiedSteak=result(estimated([row({name:'Sliced steak',estimatedGrams:311.8,nutrition:{...matchedNutrition,recordName:'Beef, steak, cooked',estimatedPortionGrams:312,nutrientsPer100g:{caloriesKcal:255,proteinG:25,carbohydratesG:0,fatG:17,fiberG:null}}})]));
  const scaled=scaleMealEstimate(verifiedSteak.foods[0],312);
  assert.equal(scaled.calories,795.6);
  assert.equal(scaled.protein,78);
  assert.equal(scaleMealEstimate(parsed.foods[0],312).protein,null);
  const core=readFileSync(resolve('soulFuelMealRecognitionCore.ts'),'utf8');
  assert.match(core,/foodNutritionCategoryMatches/);
});

test('meal review summary calorie text fits narrow cards and optional foods can be skipped',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.ok(screen.includes('<Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72} style={styles.reviewCalories}>'));
  assert.match(screen,/Skip \$\{item\.editedDescription\} for this meal/);
  assert.match(screen,/Optional items/);
  assert.match(screen,/isCompositeFoodLabel\(item\.editedDescription,item\.uncertainty\)/);
});

test('separate potato and butter matches retain independent USDA provenance and live portion totals',()=>{
  // Synthetic arithmetic fixture only: backend components must each carry their own verified USDA record.
  const potato=result(estimated([row({name:'Baked potato',estimatedGrams:250,nutrition:{...matchedNutrition,foodId:'10001',recordName:'Baked potato fixture',estimatedPortionGrams:250,nutrientsPer100g:{caloriesKcal:93,proteinG:2.5,carbohydratesG:21,fatG:.1,fiberG:2.2}}})])).foods[0];
  const butter=result(estimated([row({name:'Butter',estimatedGrams:14,nutrition:{...matchedNutrition,foodId:'10002',recordName:'Butter fixture',estimatedPortionGrams:14,nutrientsPer100g:{caloriesKcal:717,proteinG:.85,carbohydratesG:.06,fatG:81,fiberG:null}}})])).foods[0];
  const meal=[{id:'potato',estimate:potato,name:potato.name,grams:250},{id:'butter',estimate:butter,name:butter.name,grams:14}];
  const totals=mealReviewNutritionTotals(meal);
  assert.equal(totals.calories.value,332.9);
  assert.equal(totals.protein.value,6.4);
  const edited=mealReviewNutritionTotals([{...meal[0],grams:300},meal[1]]);
  assert.equal(edited.calories.value,379.4);
  const [potatoEntry,butterEntry]=confirmedMealReviewsToDiaryEntries(meal,'11111111-1111-4111-8111-111111111111','2026-12-03','Dinner');
  assert.equal(potatoEntry.providerRecordId,'10001');
  assert.equal(butterEntry.providerRecordId,'10002');
  assert.notEqual(potatoEntry.name,'Baked potato with butter');
});

test('uncertain composite foods can be split by the member without invented nutrients or losing the source item',()=>{
  const components=createUnmatchedMealComponentReviews([{name:'Baked potato',grams:227},{name:'Butter',grams:14}],'11111111-1111-4111-8111-111111111111','baked potato with butter');
  assert.equal(components.length,2);
  assert.deepEqual(components.map(item=>item.name),['Baked potato','Butter']);
  assert.equal(components[0].estimate.nutrition.status,'unavailable');
  assert.equal(components[0].estimate.nutrition.foodId,null);
  assert.equal(components[0].estimate.protein,null);
  assert.match(components[0].estimate.uncertainty,/baked potato with butter/);
  assert.equal(components[1].grams,14);
  assert.throws(()=>createUnmatchedMealComponentReviews([{name:'Potato',grams:2000},{name:'Butter',grams:0}],'11111111-1111-4111-8111-111111111111'));
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/Break into ingredients/);
  assert.match(screen,/USDA values are not assigned until you review a match/);
  assert.match(screen,/accessibilityLabel="Add split ingredients to meal review"/);
});

test('separate potato and butter matches retain independent USDA provenance and live portion totals',()=>{
  // Synthetic arithmetic fixture only: backend components must each carry their own verified USDA record.
  const potato=result(estimated([row({name:'Baked potato',estimatedGrams:250,nutrition:{...matchedNutrition,foodId:'10001',recordName:'Baked potato fixture',estimatedPortionGrams:250,nutrientsPer100g:{caloriesKcal:93,proteinG:2.5,carbohydratesG:21,fatG:.1,fiberG:2.2}}})])).foods[0];
  const butter=result(estimated([row({name:'Butter',estimatedGrams:14,nutrition:{...matchedNutrition,foodId:'10002',recordName:'Butter fixture',estimatedPortionGrams:14,nutrientsPer100g:{caloriesKcal:717,proteinG:.85,carbohydratesG:.06,fatG:81,fiberG:null}}})])).foods[0];
  const meal=[{id:'potato',estimate:potato,name:potato.name,grams:250},{id:'butter',estimate:butter,name:butter.name,grams:14}];
  const totals=mealReviewNutritionTotals(meal);
  assert.equal(totals.calories.value,332.9);
  assert.equal(totals.protein.value,6.4);
  const edited=mealReviewNutritionTotals([{...meal[0],grams:300},meal[1]]);
  assert.equal(edited.calories.value,379.4);
  const [potatoEntry,butterEntry]=confirmedMealReviewsToDiaryEntries(meal,'11111111-1111-4111-8111-111111111111','2026-12-03','Dinner');
  assert.equal(potatoEntry.providerRecordId,'10001');
  assert.equal(butterEntry.providerRecordId,'10002');
  assert.notEqual(potatoEntry.name,'Baked potato with butter');
});

test('ingredient edit keeps Done, Save and Cancel reachable above the numeric keyboard',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  const modal=screen.slice(screen.indexOf('<Modal visible={mealReviewEditingId'),screen.indexOf('</Modal>',screen.indexOf('<Modal visible={mealReviewEditingId')));
  assert.match(modal,/KeyboardAvoidingView/);
  assert.match(modal,/keyboardShouldPersistTaps="handled"/);
  assert.match(modal,/accessibilityLabel="Done entering ingredient portion"/);
  assert.match(modal,/accessibilityLabel="Save ingredient changes"/);
  assert.match(modal,/accessibilityLabel="Cancel ingredient edit"/);
  assert.match(modal,/editActionRow/);
  assert.match(modal,/onChangeText=\{changeMealReviewEditPortion\}/);
  assert.match(modal,/mealReviewEditExactGrams/);
});

test('diary sync retries automatically with bounded backoff and no diagnostic retry button',()=>{
  assert.deepEqual([0,1,2,3,4,5].map(diarySyncRetryDelayMs),[2000,5000,15000,30000,60000,null]);
  assert.equal(diarySyncRetryDelayMs(-1),null);
  assert.equal(diarySyncRetryDelayMs(1.5),null);
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/scheduleSyncRetry\(\)/);
  assert.match(screen,/AppState\.addEventListener\('change'/);
  assert.match(screen,/syncStartedRef\.current='';/);
  assert.match(screen,/will sync automatically/);
  assert.doesNotMatch(screen,/>Retry</);
});

test('already-saved incomplete photo foods can be matched without another image request or changing their diary identity',()=>{
  const saved={id:'existing-photo-entry',name:'Grilled chicken breast',day:'2026-11-28',meal:'Lunch',portion:'240 g',quantity:240,calories:null,protein:null,carbs:null,fat:null,fiber:null,source:'AI photo estimate',nutritionStatus:'incomplete',syncStatus:'pending',providerRecordId:null};
  const candidate={provider:'USDA FoodData Central',providerRecordId:'171077',name:'Chicken, broilers or fryers, breast, meat only, cooked, roasted',fdcDataType:'SR Legacy',per100g:{caloriesKcal:165,proteinG:31,carbohydratesG:0,fatG:3.6,fiberG:null}};
  const updated=applyMemberSelectedUsdaMatchToDiaryEntry(saved,candidate,240);
  assert.equal(updated.id,saved.id); assert.equal(updated.name,saved.name); assert.equal(updated.day,saved.day); assert.equal(updated.meal,saved.meal);
  assert.equal(updated.calories,396); assert.equal(updated.protein,74.4); assert.equal(updated.fat,8.6); assert.equal(updated.fiber,null);
  assert.equal(updated.providerRecordId,'171077'); assert.equal(updated.nutritionStatus,'member-confirmed-estimate'); assert.equal(updated.syncStatus,'pending');
  assert.match(updated.sourceAttribution,/selected by the member/);
  assert.equal(applyMemberSelectedUsdaMatchToDiaryEntry({...saved,source:'Manual entry'},candidate,240),null);
  assert.equal(applyMemberSelectedUsdaMatchToDiaryEntry({...saved,providerRecordId:'12345'},candidate,240),null);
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

test('photo client has no build-specific recognition gate and preserves server and member safeguards',()=>{
  const client=readFileSync(resolve('mealRecognitionClient.ts'),'utf8');
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.doesNotMatch(client,/SOULFUEL_MEAL_SCAN_ENABLED|EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED|SOULFUEL_MEAL_SCAN_BUILD_CONFIG\.enabled/);
  assert.match(client,/SOULFUEL_MEAL_SCAN_BUILD_CONFIG\.marker/);
  assert.doesNotMatch(screen,/SOULFUEL_MEAL_SCAN_ENABLED/);
  assert.match(screen,/SOULFUEL_MEAL_RECOGNITION_BUILD_MARKER/);
  assert.match(client,/validateMealRecognitionResponse\(response\)/);
  assert.match(client,/if \(!input\) throw new MealRecognitionError\('invalid_image'\)/);
  assert.match(client,/provider_error/);
  assert.match(client,/supabase\.auth\.getUser\(\)/);
  assert.match(client,/data\.user\.id !== expectedMemberId/);
  assert.match(client,/functions\.invoke\('soulfuel-meal-recognition'/);
  assert.doesNotMatch(client,/user_id:|member_id:/);
  assert.match(screen,/I agree to send this meal photo to OpenAI/);
  assert.match(screen,/testID=\{SOULFUEL_MEAL_RECOGNITION_BUILD_MARKER\}/);
  assert.match(screen,/The authenticated service controls the daily photo allowance/);
  assert.match(screen,/mealScanAllowance\.remaining} of \{mealScanAllowance\.dailyLimit\} photo scans remain/);
  assert.match(screen,/formatMealScanResetUtc/);
  assert.doesNotMatch(screen,/Up to 3 scans per UTC day|SOULFUEL_MEAL_SCAN_DAILY_LIMIT|reserveMealScanAttempt/);
  assert.match(screen,/canApplyMealRecognitionResult\(owner,memberIdRef\.current\)/);
  assert.match(screen,/mealOwnerRef\.current!==memberId/);
  assert.match(screen,/setMealScanAllowanceRecord\(null\);setMealScanAllowanceExhausted\(false\)[^\n]*\},\[memberId,clearSyncRetry\]\)/);
  assert.doesNotMatch(screen,/AI recognition is not enabled in this Development build|Recognition unavailable/);
  assert.doesNotMatch(screen,/No foods could be identified with enough confidence/);
  assert.match(screen,/mealRecognitionStatus==='uncertain'/);
  assert.match(screen,/Edit optional food description/);
  assert.match(screen,/Enter a food to review manually/);
  assert.match(screen,/createUncertainMealReviewRows\(result\.uncertainFoods,requestId\)/);
  assert.match(screen,/Save Meal/);
  assert.doesNotMatch(screen,/Confirm meal estimates\?/);
  assert.match(screen,/setMealRecognitionStatus\(null\)/);
  assert.match(screen,/Foods and portions are estimates; OpenAI API abuse monitoring may retain request content for up to 30 days/);
  assert.match(screen,/PHOTO ESTIMATE/);
  assert.match(screen,/Tap a row to edit/);
  assert.match(screen,/stickyMealAction/);
  assert.match(screen,/Edit ingredient/);
  assert.match(screen,/mealUncertainOpen/);
  assert.match(screen,/estimates, data and privacy/);
  assert.match(screen,/Unknown nutrients are excluded, never treated as zero/);
  assert.match(screen,/Review nutrition/);
  assert.match(screen,/searchMealUsdaMatches/);
  assert.match(screen,/applyMemberSelectedUsdaMatch/);
  assert.match(screen,/3\.5 oz \(100 g\)/);
  assert.match(screen,/identityEdited/);
  assert.doesNotMatch(screen,/DEVELOPMENT MOCK|Load synthetic candidates|runDevelopmentPhotoMock/);
});

test('meal review shows the temporary member photo, allows enlargement and uses a camera fallback',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/source=\{\{uri:mealPhotoUri\}\} style=\{styles\.reviewPhoto\} resizeMode="cover"/);
  assert.match(screen,/accessibilityLabel="Enlarge meal photo" onPress=\{\(\)=>setMealPhotoExpanded\(true\)\}/);
  assert.match(screen,/Ionicons name="camera-outline"/);
  assert.match(screen,/Modal visible=\{mealPhotoExpanded&&Boolean\(mealPhotoUri\)\}/);
  assert.match(screen,/accessibilityLabel="Close enlarged meal photo"/);
  assert.match(screen,/clearMealPhotoReview=\(\)=>\{[^\n]*setMealPhotoUri\(null\);setMealDraftContext\(null\);setMealDraftLookupTarget\(null\);setMealPhotoExpanded\(false\)/);
  assert.match(screen,/setMealPhotoUri\(null\);setMealPhotoExpanded\(false\);setMealPhotoBase64\(null\);setSection\('diary'\)/);
  const review = result().foods[0];
  const diaryRows = confirmedMealReviewsToDiaryEntries([{id:'review-row',estimate:review,name:review.name,grams:review.estimatedGrams}],input().requestId,'2026-11-30','Lunch');
  assert.equal(Object.hasOwn(diaryRows[0],'mealPhotoUri'),false);
  assert.equal(Object.hasOwn(diaryRows[0],'imageBase64'),false);
});
