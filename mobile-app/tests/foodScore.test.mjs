import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { calculateFoodScore, FOOD_SCORE_METHOD } from '../foodScoreEngine.ts';
import { lookupFoodByBarcode, normalizeBarcode, normalizeOpenFoodFactsProduct } from '../openFoodFacts.ts';
import { makeScannedFoodEntry, saveScannedFoodOnce, soulFuelDiaryStorageKey } from '../foodScoreDiary.ts';

const full = (overrides={}) => ({
  caloriesKcal100g: 200, proteinG100g: 6, carbohydrateG100g: 40, sugarsG100g: 5,
  fiberG100g: 6, saturatedFatG100g: 1.5, sodiumG100g: .12, ingredients: 'Oats, water', novaGroup: 1, ...overrides,
});
const rawProduct = (overrides={}) => ({
  code:'0123456789012',product_name:'Verified Oats',brands:'Soulanova Test',serving_size:'40 g',
  ingredients_text:'Oats, water',nova_group:1,nutriscore_grade:'a',image_front_url:'https://images.example/product.jpg',
  nutriments:{'energy-kcal_100g':200,'proteins_100g':6,'carbohydrates_100g':40,'sugars_100g':5,'fiber_100g':6,'saturated-fat_100g':1.5,'sodium_100g':.12,'energy-kcal_serving':80,'proteins_serving':2.4,'carbohydrates_serving':16,'sugars_serving':2,'fiber_serving':2.4,'saturated-fat_serving':.6,'sodium_serving':.048},
  ...overrides,
});

test('provisional FoodScore assigns researched threshold points and exact bands',()=>{
  const result=calculateFoodScore(full());
  assert.equal(result.status,'scored');
  assert.equal(result.score,100);
  assert.equal(result.band,'Excellent');
  assert.equal(result.components.nutritionalBalance,60);
  assert.equal(result.components.ingredientsProcessing,25);
  assert.equal(result.components.wholeFoodFiber,15);
  assert.match(FOOD_SCORE_METHOD,/Not official Nutri-Score/);
  assert.match(FOOD_SCORE_METHOD,/Not.*clinically validated/);
});

test('each provisional rating band maps to the approved display label',()=>{
  const result=(overrides)=>calculateFoodScore(full(overrides));
  assert.equal(result({}).band,'Excellent');
  assert.equal(result({novaGroup:4,fiberG100g:0}).score,60);
  assert.equal(result({novaGroup:4,fiberG100g:0}).band,'Good');
  assert.equal(result({novaGroup:4,fiberG100g:0,proteinG100g:0}).band,'Moderate');
  assert.equal(result({novaGroup:4,fiberG100g:0,proteinG100g:0,sodiumG100g:1}).band,'Limited');
  assert.equal(result({novaGroup:4,fiberG100g:0,proteinG100g:0,sugarsG100g:30,saturatedFatG100g:8,sodiumG100g:1}).band,'Poor');
});

test('missing core nutrient, ingredient, or NOVA evidence returns Insufficient data without a score',()=>{
  for(const key of ['caloriesKcal100g','proteinG100g','carbohydrateG100g','sugarsG100g','fiberG100g','saturatedFatG100g','sodiumG100g','ingredients','novaGroup']) {
    const input=full({[key]:null});
    const result=calculateFoodScore(input);
    assert.equal(result.status,'insufficient-data',key);
    assert.equal('score' in result,false,key);
    assert.ok(result.missing.length>0,key);
  }
});

test('barcode normalization accepts supported lengths and rejects invalid codes',()=>{
  for(const code of ['12345670','012345678901','0123456789012','01234567890123']) assert.equal(normalizeBarcode(code),code);
  for(const code of ['','1234','123456789','123456789012345','1234567x0']) assert.equal(normalizeBarcode(code),null);
});

test('Open Food Facts response is normalized with units and missing values preserved',()=>{
  const product=normalizeOpenFoodFactsProduct('0123456789012',rawProduct());
  assert.equal(product.name,'Verified Oats');
  assert.equal(product.brand,'Soulanova Test');
  assert.equal(product.per100g.sodiumMg,120);
  assert.equal(product.perServing.caloriesKcal,80);
  assert.equal(product.nutriScore,'A');
  assert.equal(product.score.status,'scored');
  const incomplete=normalizeOpenFoodFactsProduct('0123456789012',rawProduct({nutriments:{'energy-kcal_100g':50}}));
  assert.equal(incomplete.score.status,'insufficient-data');
  assert.equal(incomplete.per100g.proteinG,null);
});

test('barcode lookup requests only selected API fields, identifies the app and handles unknowns',async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({status:1,product:rawProduct()}),{status:200,headers:{'Content-Type':'application/json'}})};
  const found=await lookupFoodByBarcode('0123456789012',fetcher,'development');
  assert.equal(found.name,'Verified Oats');
  assert.match(calls[0].url,/api\/v3\/product\/0123456789012\.json/);
  assert.match(calls[0].url,/fields=/);
  assert.match(calls[0].url,/world\.openfoodfacts\.net/);
  assert.equal(calls[0].options.headers.Authorization,'Basic b2ZmOm9mZg==');
  assert.match(calls[0].options.headers['User-Agent'],/^Soulanova-FoodScore\/1\.0/);
  const notFound=await lookupFoodByBarcode('0123456789012',async()=>new Response('{}',{status:404}),'development');
  assert.equal(notFound,null);
  await assert.rejects(()=>lookupFoodByBarcode('12',fetcher),/valid/);
});

test('Open Food Facts transient and rate-limit failures are clear and not cached',async()=>{
  await assert.rejects(()=>lookupFoodByBarcode('0123456789012',async()=>new Response('{}',{status:429}),'development'),/rate limit/);
  await assert.rejects(()=>lookupFoodByBarcode('0123456789012',async()=>new Response('{}',{status:503}),'development'),/temporarily unavailable/);
  let request;
  await lookupFoodByBarcode('0123456789012',async(url,options)=>{request={url,options};return new Response('{}',{status:404})},'production');
  assert.match(request.url,/world\.openfoodfacts\.org/);
  assert.equal(request.options.headers.Authorization,undefined);
});

test('FoodScore endpoint follows the configured Supabase environment in Metro and exported bundles',async()=>{
  const oldUrl=process.env.EXPO_PUBLIC_SUPABASE_URL;
  try {
    const calls=[];
    process.env.EXPO_PUBLIC_SUPABASE_URL='https://rhkaerduobytsmezllpe.supabase.co';
    await lookupFoodByBarcode('0123456789012',async(url,options)=>{calls.push({url,options});return new Response('{}',{status:404})});
    assert.match(calls[0].url,/world\.openfoodfacts\.net/);
    assert.equal(calls[0].options.headers.Authorization,'Basic b2ZmOm9mZg==');
    process.env.EXPO_PUBLIC_SUPABASE_URL='https://dscbavbnlubfmfhudqwy.supabase.co';
    await lookupFoodByBarcode('0123456789012',async(url,options)=>{calls.push({url,options});return new Response('{}',{status:404})});
    assert.match(calls[1].url,/world\.openfoodfacts\.org/);
    assert.equal(calls[1].options.headers.Authorization,undefined);
  } finally {
    if(oldUrl===undefined)delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL=oldUrl;
  }
});

test('scanned foods are member-isolated and repeated save taps are idempotent',async()=>{
  const map=new Map();const storage={getItem:async key=>map.get(key)??null,setItem:async(key,value)=>map.set(key,value)};
  const product=normalizeOpenFoodFactsProduct('0123456789012',rawProduct());
  const entry=makeScannedFoodEntry(product,'scan-1','2026-11-07','Lunch');
  const first=await saveScannedFoodOnce(storage,'member-a',entry);
  const duplicate=await saveScannedFoodOnce(storage,'member-a',entry);
  assert.equal(first.saved,true);
  assert.equal(duplicate.saved,false);
  assert.equal(duplicate.entries.length,1);
  assert.equal(await storage.getItem(soulFuelDiaryStorageKey('member-b')),null);
  assert.equal(map.has('soulanova-soulfuel-diary-v1'),false);
  assert.equal(entry.calories,80);
});

test('unknown serving values remain unknown and do not become zero-valued facts',()=>{
  const product=normalizeOpenFoodFactsProduct('0123456789012',rawProduct({nutriments:{'energy-kcal_100g':80}}));
  const entry=makeScannedFoodEntry(product,'scan-2','2026-11-07','Snack');
  assert.equal(entry.calories,null);
  assert.equal(entry.protein,null);
  assert.equal(entry.score,null);
});

test('FoodScore visual layer adds an accessible gauge and scan/nutrient indicators without changing the scoring source',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/FoodScore \$\{score\} out of 100/);
  assert.match(screen,/Nutrients per 100 g/);
  assert.match(screen,/Scan a food barcode/);
  assert.match(screen,/Insufficient data/);
  assert.match(screen,/calculateFoodScore|FOOD_SCORE_METHOD/);
});
