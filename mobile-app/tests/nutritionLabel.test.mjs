import test from 'node:test';
import assert from 'node:assert/strict';
import { validateNutritionLabelTranscription, nutritionLabelValues, nutritionLabelConfidence, reviewedNutritionLabelValues, reviewedNutritionLabelConfidence } from '../nutritionLabelCore.ts';
import { makeRemoteDiaryPayload, normalizeRemoteDiaryEntry, reviewedDiaryEntriesReadBack } from '../foodDiarySyncCore.ts';
import { readFileSync } from 'node:fs';

const fields=['caloriesKcal','totalFatG','saturatedFatG','transFatG','cholesterolMg','sodiumMg','totalCarbohydratesG','dietaryFiberG','totalSugarsG','addedSugarsG','proteinG'];
const labelResponse=(nutrientOverrides={},labelOverrides={})=>({status:'label_transcribed',label:{productName:'Pretzels',servingSizeText:'1 oz (28 g)',servingSizeGrams:28,servingsPerContainerText:'about 8',...labelOverrides,nutrientsPerServing:{caloriesKcal:110,totalFatG:1,saturatedFatG:0,transFatG:0,cholesterolMg:0,sodiumMg:340,totalCarbohydratesG:23,dietaryFiberG:1,totalSugarsG:null,addedSugarsG:null,proteinG:{value:3,printedText:'3g',confidence:.96},...nutrientOverrides}},disclaimer:'Review values against package.'});

test('nutrition label transcription preserves unreadable/missing nutrients as null',()=>{
  const response=labelResponse();
  delete response.label.nutrientsPerServing.addedSugarsG;
  response.label.nutrientsPerServing.dietaryFiberG={value:null,printedText:'<1 g',confidence:.9};
  const parsed=validateNutritionLabelTranscription(response);
  assert.ok(parsed);
  assert.equal(parsed.nutrientsPerServing.totalSugarsG.value,null);
  assert.equal(parsed.nutrientsPerServing.addedSugarsG.value,null);
  assert.equal(parsed.nutrientsPerServing.dietaryFiberG.value,null);
  assert.equal(parsed.nutrientsPerServing.dietaryFiberG.printedText,'<1 g');
  assert.equal(parsed.nutrientsPerServing.proteinG.value,3);
  assert.equal(parsed.nutrientsPerServing.proteinG.printedText,'3g');
  assert.equal(parsed.nutrientsPerServing.proteinG.confidence,.96);
});

test('label transcription rejects impossible values, bad confidence and malformed label identities',()=>{
  assert.equal(validateNutritionLabelTranscription({...labelResponse(),status:'estimated'}),null);
  const empty=labelResponse();
  empty.label.nutrientsPerServing={};
  assert.equal(validateNutritionLabelTranscription(empty),null);
  assert.equal(validateNutritionLabelTranscription(labelResponse({sodiumMg:-1})),null);
  assert.equal(validateNutritionLabelTranscription(labelResponse({proteinG:{value:3,printedText:'3g',confidence:4}})),null);
  assert.equal(validateNutritionLabelTranscription(labelResponse({}, {servingSizeGrams:0})),null);
});

test('label field values and confidence map losslessly for member review and saving',()=>{
  const parsed=validateNutritionLabelTranscription(labelResponse());
  assert.ok(parsed);
  assert.deepEqual(Object.keys(nutritionLabelValues(parsed)),fields);
  assert.equal(nutritionLabelValues(parsed).sodiumMg,340);
  assert.equal(nutritionLabelValues(parsed).totalSugarsG,null);
  assert.equal(nutritionLabelConfidence(parsed).proteinG,.96);
});

test('saved nutrition label reflects member corrections and drops OCR confidence only for edited fields',()=>{
  const parsed=validateNutritionLabelTranscription(labelResponse());
  assert.ok(parsed);
  const reviewed=reviewedNutritionLabelValues({calories:'120',protein:'3',carbs:'23',fat:'1',fiber:'1',sugar:'0',addedSugar:'',saturatedFat:'0',transFat:'0',cholesterol:'0',sodium:'320'});
  const confidence=reviewedNutritionLabelConfidence(parsed,reviewed);
  assert.equal(reviewed.caloriesKcal,120);
  assert.equal(reviewed.sodiumMg,320);
  assert.equal(reviewed.addedSugarsG,null);
  assert.equal(confidence.caloriesKcal,null);
  assert.equal(confidence.proteinG,.96);
  assert.equal(confidence.totalFatG,null);
});

test('member-confirmed corrected label values survive the existing authenticated diary JSON payload and readback',()=>{
  const parsed=validateNutritionLabelTranscription(labelResponse());
  assert.ok(parsed);
  const labelValues=reviewedNutritionLabelValues({calories:'120',protein:'3',carbs:'23',fat:'1',fiber:'1',sugar:'',addedSugar:'',saturatedFat:'0',transFat:'0',cholesterol:'0',sodium:'320'});
  const labelConfidence=reviewedNutritionLabelConfidence(parsed,labelValues);
  const entry={id:'label-entry-1',name:'Pretzels',meal:'Snack',day:'2026-12-03',portion:'1 oz (28 g)',quantity:1,calories:120,protein:3,carbs:23,fat:1,sugar:null,fiber:1,sodiumMg:320,source:'Nutrition label scan',nutritionStatus:'member-confirmed-estimate',sourceAttribution:'Visible package label transcribed and reviewed by the member.',nutritionLabelValues:labelValues,nutritionLabelConfidence:labelConfidence,barcode:'000854401004309'};
  const payload=makeRemoteDiaryPayload(entry);
  assert.equal(payload.p_nutrients.nutrition_status,'member-confirmed-estimate');
  assert.equal(payload.p_nutrients.nutrition_label_values.caloriesKcal,120);
  assert.equal(payload.p_nutrients.nutrition_label_values.sodiumMg,320);
  assert.equal(payload.p_nutrients.nutrition_label_values.totalSugarsG,null);
  assert.equal(payload.p_nutrients.nutrition_label_confidence.proteinG,.96);
  const restored=normalizeRemoteDiaryEntry({id:entry.id,food_name:entry.name,meal_type:'snack',consumed_at:'2026-12-03T12:00:00.000Z',quantity:1,serving_description:entry.portion,source:entry.source,barcode:entry.barcode,nutrients:payload.p_nutrients});
  assert.deepEqual(restored.nutritionLabelValues,entry.nutritionLabelValues);
  assert.deepEqual(restored.nutritionLabelConfidence,entry.nutritionLabelConfidence);
  assert.equal(reviewedDiaryEntriesReadBack([entry],[restored]),true);
});

test('barcode fallback uses explicit nutrition-label consent and requires member review before saving',()=>{
  const client=readFileSync(new URL('../nutritionLabelClient.ts',import.meta.url),'utf8');
  const screen=readFileSync(new URL('../SoulFuelScreen.tsx',import.meta.url),'utf8');
  assert.match(client,/scanType:\s*'nutrition_label'/);
  assert.match(screen,/Scan Nutrition Facts/);
  assert.match(screen,/nutritionLabelConsent/);
  assert.match(screen,/Save label food/);
  assert.match(screen,/nutritionLabelMode\?'Scan Nutrition Facts'/);
  assert.match(screen,/clearMealPhotoReview\(\);setNutritionLabelMode\(true\);setNutritionLabelRequestId\(makeFoodEntryId\(\)\);setSection\('mealScan'\)/);
  assert.match(screen,/reviewedNutritionLabelValues\(manual\)/);
});
