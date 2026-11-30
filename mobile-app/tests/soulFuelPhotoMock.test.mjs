import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEVELOPMENT_MEAL_MOCK_CANDIDATES, createDevelopmentMealReviewRow, createDevelopmentMealReviewRows, scaleDevelopmentUsdaEstimate, selectDevelopmentUsdaMatch } from '../soulFuelPhotoMockCore.ts';
import { calculateDiaryTotals } from '../foodDiaryUiCore.ts';

const product=(overrides={})=>({id:'fdc:100',barcode:null,name:'Bananas, raw',brand:null,servingSize:null,ingredients:null,imageUrl:null,
  per100g:{caloriesKcal:89,proteinG:1.1,carbohydratesG:22.8,sugarsG:12.2,fiberG:2.6,fatG:.3,saturatedFatG:.1,sodiumMg:1},
  perServing:{caloriesKcal:null,proteinG:null,carbohydratesG:null,sugarsG:null,fiberG:null,fatG:null,saturatedFatG:null,sodiumMg:null},
  provider:'USDA FoodData Central',fdcDataType:'Foundation',providerRecordId:'100',novaGroup:null,nutriScore:null,
  score:{status:'insufficient-data',missing:['Processing classification']},attribution:'USDA FoodData Central attribution',dataQuality:'provider-reported',...overrides});

test('Development mock names and portion estimates are synthetic and contain no nutrition claims',()=>{
  assert.equal(DEVELOPMENT_MEAL_MOCK_CANDIDATES.length,3);
  assert.ok(DEVELOPMENT_MEAL_MOCK_CANDIDATES.every(item=>item.estimatedGrams>0&&!('calories' in item)));
});

test('USDA mapper selects similar generic foods only and rejects branded or unrelated fallback',()=>{
  const generic=product();
  const branded=product({id:'fdc:branded',fdcDataType:'Branded',name:'Banana flavored candy'});
  const unrelated=product({id:'fdc:unrelated',name:'Beef steak'});
  assert.equal(selectDevelopmentUsdaMatch('Banana, raw',[branded,unrelated,generic])?.id,'fdc:100');
  assert.equal(selectDevelopmentUsdaMatch('Banana, raw',[branded,unrelated]),null);
  assert.equal(selectDevelopmentUsdaMatch('Banana, raw',[product({provider:'Open Food Facts'})]),null);
});

test('portion values scale USDA values without filling unknown nutrients or generating a FoodScore',()=>{
  const estimate=scaleDevelopmentUsdaEstimate(product({per100g:{...product().per100g,proteinG:null}}),150);
  assert.equal(estimate.calories,133.5);
  assert.equal(estimate.protein,null);
  assert.equal(estimate.carbs,34.2);
  assert.equal(estimate.sugar,18.3);
  assert.equal(estimate.sodiumMg,1.5);
  assert.equal(estimate.nutritionStatus,'estimated');
  assert.match(estimate.sourceAttribution,/portion estimate/);
  assert.throws(()=>scaleDevelopmentUsdaEstimate(product(),0),/1 to 2,000 grams/);
  const unconfirmed={...estimate,id:'estimate',day:'2026-11-24',meal:'Lunch',syncStatus:'local-only'};
  assert.equal(calculateDiaryTotals([unconfirmed],'2026-11-24').totals.calories,0);
  assert.equal(calculateDiaryTotals([{...unconfirmed,nutritionStatus:'member-confirmed-estimate'}],'2026-11-24').totals.calories,133.5);
});

test('mock loads editable candidate labels without making any provider calls',()=>{
  const rows=createDevelopmentMealReviewRows();
  assert.equal(rows.length,3);
  assert.ok(rows.every(row=>row.product===null&&row.message.includes('No provider call')));
  assert.deepEqual(createDevelopmentMealReviewRow('new-label'),{id:'new-label',name:'',estimatedGrams:100,product:null,message:'Enter a food label, then search USDA.'});
});

test('member photo workflow removes synthetic candidates and gates real AI behind explicit consent/configuration',()=>{
  const screen=readFileSync(resolve(import.meta.dirname,'../SoulFuelScreen.tsx'),'utf8');
  const ai=readFileSync(resolve(import.meta.dirname,'../mealRecognitionClient.ts'),'utf8');
  const mockCore=readFileSync(resolve(import.meta.dirname,'../soulFuelPhotoMockCore.ts'),'utf8');
  const config=JSON.parse(readFileSync(resolve(import.meta.dirname,'../app.json'),'utf8'));
  assert.match(screen,/requestMediaLibraryPermissionsAsync/);
  assert.match(screen,/getMediaLibraryPermissionsAsync/);
  assert.match(screen,/Linking\.openSettings\(\)/);
  assert.match(screen,/Photo-library access is disabled/);
  assert.match(screen,/Open Settings/);
  assert.match(screen,/launchImageLibraryAsync/);
  assert.match(screen,/Camera permission was denied/);
  assert.doesNotMatch(screen,/DEVELOPMENT MOCK — NOT PHOTO RECOGNITION/);
  assert.doesNotMatch(screen,/Load synthetic candidates — no API call/);
  assert.match(mockCore,/No provider call has been made/);
  assert.match(screen,/recognizeMealPhoto\(owner,requestId,mealPhotoMimeType,mealPhotoBase64,true\)/);
  assert.match(screen,/MEAL_SCAN_MAX_IMAGE_BYTES/);
  assert.match(screen,/member-confirmed-estimate/);
  assert.match(screen,/changing a name clears its USDA match/);
  assert.match(screen,/may retain the image up to 30 days by default/);
  assert.match(screen,/member-confirmed-estimate/);
  assert.doesNotMatch(ai,/SOULFUEL_MEAL_SCAN_ENABLED|EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED|__DEV__/);
  assert.match(ai,/functions\.invoke\('soulfuel-meal-recognition'/);
  assert.match(ai,/supabase\.auth\.getUser\(\)/);
  assert.ok(config.expo.plugins.some(item=>Array.isArray(item)&&item[0]==='expo-image-picker'));
});
