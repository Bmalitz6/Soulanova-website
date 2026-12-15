import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { calculateFoodScore, calculateLabelFoodScore, FOOD_SCORE_METHOD } from '../foodScoreEngine.ts';
import { barcodeMatches, DEFAULT_FOOD_BARCODE_PROVIDERS, validateBarcodeLookupResponse } from '../openFoodFacts.ts';
import { barcodeExactlyMatches, barcodeNeedsFormatChoice, hasValidGs1CheckDigit, isOffProductSuccessStatus, normalizeBarcode, normalizeFdcFood, normalizeOffFoodProduct, preferFoodProduct, withVerifiedFoodScore } from '../foodDataCore.ts';
import { makeScannedFoodEntry, makeScannedFoodEntryForAmount, makeScannedFoodEntryForPortion, saveScannedFoodOnce, soulFuelDiaryStorageKey } from '../foodScoreDiary.ts';
import { calculateFoodPortion, defaultFoodPortionChoice, foodPortionChoices } from '../foodPortionCore.ts';
import { estimateServingNutrition, categorizeFoodFunctionFailure, filterMobileFoodProducts, foodDataSources, foodCaloriesBasisLabel, foodProviderSearchWarning, foodScoreUnavailableMessage, formatNutrientValue, nutritionDataAvailabilityMessage } from '../foodDataClientCore.ts';
import { foodScoreBadgeFromDiaryEntry, foodScoreBadgeFromResult } from '../foodScorePresentation.ts';

const full = (overrides={}) => ({
  caloriesKcal100g: 200, proteinG100g: 6, carbohydrateG100g: 40, sugarsG100g: 5,
  fiberG100g: 6, saturatedFatG100g: 1.5, sodiumG100g: .12, ingredients: 'Oats, water', novaGroup: 1, ...overrides,
});
const rawProduct = (overrides={}) => ({
  code:'0077975094877',product_name:'Sour Cream & Onion Pretzel Sticks',brands:'Snyder’s of Hanover',serving_size:'28 g',
  ingredients_text:'Wheat flour, vegetable oil, seasoning',nova_group:4,nutriscore_grade:'e',
  nutriments:{'energy-kcal_100g':390,'proteins_100g':9,'carbohydrates_100g':72,'sugars_100g':4,'fiber_100g':3,'saturated-fat_100g':2,'sodium_100g':1.1,'energy-kcal_serving':109,'proteins_serving':2.5},
  ...overrides,
});

test('Open Food Facts v3.6 normalizes aggregate per-100-g values with their units',()=>{
  const raw=rawProduct({nutriments:undefined,nutrition:{aggregated_set:{per:'100g',preparation:'as_sold',nutrients:{
    'energy-kcal':{value:400,unit:'kcal',source:'packaging'},
    carbohydrates:{value:80,unit:'g',source_per:'serving'},
    proteins:{value:7,unit:'g'},
    fat:{value:8,unit:'g'},
    sodium:{value:.3,unit:'g'},
    sugars:{value:5,unit:'g',source:'estimate'},
    fiber:{value:1,unit:'g',modifier:'<'},
    'saturated-fat':{value:2,unit:'mg'},
  }}}});
  const product=normalizeOffFoodProduct(raw,normalizeBarcode('077975094877'));
  assert.ok(product);
  assert.deepEqual(product.per100g,{caloriesKcal:400,proteinG:7,carbohydratesG:80,sugarsG:null,fiberG:null,fatG:8,saturatedFatG:null,sodiumMg:300});
  assert.equal(product.perServing.caloriesKcal,null);
  assert.equal(product.imageUrl,null);
  raw.nutrition.aggregated_set.per='100ml';
  assert.equal(normalizeOffFoodProduct(raw).per100g.caloriesKcal,null);
});

test('FoodScore keeps the existing thresholds, component weights and bands',()=>{
  const result=calculateFoodScore(full());
  assert.equal(result.status,'scored'); assert.equal(result.score,100); assert.equal(result.band,'Excellent');
  assert.deepEqual(result.components,{nutritionalBalance:60,ingredientsProcessing:25,wholeFoodFiber:15});
  assert.match(FOOD_SCORE_METHOD,/Not official Nutri-Score/);
  assert.match(FOOD_SCORE_METHOD,/Not.*clinically validated/);
});

test('label Food Score scales per serving and leaves unreadable inputs unscored',()=>{
  const label={caloriesKcal:100,proteinG:3,totalSugarsG:2.5,dietaryFiberG:3,saturatedFatG:.75,sodiumMg:60};
  assert.equal(calculateLabelFoodScore(50,label),100);
  assert.equal(calculateLabelFoodScore(null,label),null);
  assert.equal(calculateLabelFoodScore(50,{...label,sodiumMg:null}),null);
  assert.equal(calculateLabelFoodScore(50,{...label,sodiumMg:800}),79);
  assert.equal(calculateLabelFoodScore(50,{...label,totalSugarsG:22,saturatedFatG:4,sodiumMg:800,proteinG:0,dietaryFiberG:0}),0);
});

test('missing required FoodScore data never produces a score',()=>{
  for(const key of ['caloriesKcal100g','proteinG100g','carbohydrateG100g','sugarsG100g','fiberG100g','saturatedFatG100g','sodiumG100g','ingredients','novaGroup']) {
    const result=calculateFoodScore(full({[key]:null}));
    assert.equal(result.status,'insufficient-data',key); assert.equal('score' in result,false,key);
  }
});

test('UPC-A and leading-zero EAN-13 normalize to the same GTIN and require valid check digits',()=>{
  const upc=normalizeBarcode('077975094877');
  const ean=normalizeBarcode('0077975094877');
  assert.equal(upc?.kind,'upc_a'); assert.equal(ean?.kind,'ean_13');
  assert.equal(upc?.gtin14,'00077975094877'); assert.equal(ean?.gtin14,upc?.gtin14);
  assert.equal(barcodeExactlyMatches(upc,'0077975094877'),true);
  assert.equal(barcodeMatches('0077975094877',upc),true);
  assert.equal(hasValidGs1CheckDigit('077975094877'),true);
  assert.equal(normalizeBarcode('077975094878'),null);
  assert.equal(normalizeBarcode('12A456789012'),null);
});

test('UPC-E is expanded only with an explicit UPC-E hint and exact expanded GTIN matches',()=>{
  const compact=normalizeBarcode('04252614','upc_e');
  assert.equal(compact?.kind,'upc_e');
  assert.equal(compact?.gtin14,'00042100005264');
  assert.equal(barcodeExactlyMatches(compact,'042100005264'),true);
  assert.equal(normalizeBarcode('04252614'),null);
  assert.equal(barcodeNeedsFormatChoice('04252614'),true);
  assert.equal(barcodeNeedsFormatChoice('077975094877'),false);
});

test('owner barcode is a valid EAN-13 and retains exact canonical provider candidates',()=>{
 const code=normalizeBarcode('9400581053272');
 assert.equal(code?.kind,'ean_13');
 assert.equal(code?.gtin14,'09400581053272');
 assert.deepEqual(code?.providerCandidates,['9400581053272','09400581053272']);
});

test('Build 97 failed UPC is a valid UPC-A and can only resolve by exact GTIN',()=>{
 const code=normalizeBarcode('014100071662');
 assert.equal(code?.kind,'upc_a'); assert.equal(code?.gtin14,'00014100071662');
 assert.equal(hasValidGs1CheckDigit('014100071662'),true);
 assert.equal(barcodeExactlyMatches(code,'0014100071662'),true);
 assert.equal(barcodeExactlyMatches(code,'014100071663'),false);
 assert.equal(validateBarcodeLookupResponse('014100071662',{status:'not_found'}).status,'not_found');
});

test('common retail UPC inputs preserve exact canonical identity without inventing catalog coverage',()=>{
 for(const input of ['014100071662','077975094877','016300169255','854401004309']) {
  const code=normalizeBarcode(input);
  assert.ok(code,input);
  assert.equal(hasValidGs1CheckDigit(input),true,input);
  assert.equal(barcodeExactlyMatches(code,code?.providerCandidates.find(value=>value.length===13)),true,input);
  const other=input==='014100071662'?'014100071663':'014100071662';
  assert.equal(barcodeExactlyMatches(code,other),false,input);
 }
});

test('owner barcode resolves to the exact OFF EAN with leading zero; missing label facts stay missing',()=>{
  const ownerRecord=rawProduct({nutriments:{},image_front_url:'https://images.example.test/licensed-product-image.jpg'});
  const product=normalizeOffFoodProduct(ownerRecord,normalizeBarcode('077975094877'));
  assert.ok(product);
  assert.equal(product.barcode,'0077975094877');
  assert.equal(product.name,'Sour Cream & Onion Pretzel Sticks');
  assert.equal(product.perServing.caloriesKcal,null);
  assert.equal(product.imageUrl,null,'product image licensing remains out of scope for this data-only integration');
  assert.match(product.attribution,/ODbL.*DbCL/);
  assert.equal(product.score.status,'insufficient-data');
  const noFacts=normalizeOffFoodProduct({code:'0077975094877',product_name:'Product only'},normalizeBarcode('077975094877'));
  assert.equal(noFacts?.per100g.caloriesKcal,null);
  assert.equal(noFacts?.score.status,'insufficient-data');
});

test('Open Food Facts warning-success is accepted without treating an absent product as found',()=>{
  assert.equal(isOffProductSuccessStatus('success_with_warnings'),true);
  assert.equal(isOffProductSuccessStatus('success'),true);
  assert.equal(isOffProductSuccessStatus('product_not_found'),false);
  assert.equal(isOffProductSuccessStatus(undefined),false);
});

test('wrong barcode result is rejected and malformed provider payloads are categorized',()=>{
  const requested=normalizeBarcode('077975094877');
  assert.equal(normalizeOffFoodProduct(rawProduct({code:'0000000000000'}),requested),null);
  const mismatched=normalizeOffFoodProduct({...rawProduct(),code:'0000000000000'});
  assert.equal(barcodeExactlyMatches(requested,mismatched?.barcode),false);
  assert.equal(validateBarcodeLookupResponse('077975094877',{status:'not_found'}).status,'not_found');
  assert.equal(validateBarcodeLookupResponse('077975094877',{status:'network_error'}).status,'network_error');
  assert.equal(validateBarcodeLookupResponse('077975094877',{status:'provider_error'}).status,'provider_error');
  assert.equal(validateBarcodeLookupResponse('077975094877',{status:'rate_limited'}).status,'rate_limited');
  const malformed=validateBarcodeLookupResponse('077975094877',{status:'found',product:{name:'wrong',provider:'USDA FoodData Central',per100g:{},perServing:{},barcode:null}});
  assert.equal(malformed.status,'provider_error');
});

test('food lookup distinguishes unavailable, network, rate-limit, authentication, and provider failures',()=>{
  assert.equal(categorizeFoodFunctionFailure(503,'not_configured'),'not_configured');
  assert.equal(categorizeFoodFunctionFailure(503,'network_error'),'network_error');
  assert.equal(categorizeFoodFunctionFailure(502,null,'FunctionsFetchError'),'network_error');
  assert.equal(categorizeFoodFunctionFailure(429,'rate_limited'),'rate_limited');
  assert.equal(categorizeFoodFunctionFailure(401,'unauthenticated'),'unauthenticated');
  assert.equal(categorizeFoodFunctionFailure(403,'entitlement_required'),'entitlement_required');
  assert.equal(validateBarcodeLookupResponse('044000073527',{status:'entitlement_required'}).status,'entitlement_required');
  assert.equal(categorizeFoodFunctionFailure(503,'provider_error'),'provider_error');
});

test('USDA branded nutrition is serving-scoped unless gram serving permits conversion; no NOVA means no score',()=>{
  const raw={fdcId:123,gtinUpc:'077975094877',dataType:'Branded',description:'Pretzel sticks',servingSize:28,servingSizeUnit:'g',foodNutrients:[
    {nutrientNumber:'1008',value:109},{nutrientNumber:'1003',value:2.5},{nutrientNumber:'1005',value:20},{nutrientNumber:'2000',value:1},{nutrientNumber:'1079',value:1},{nutrientNumber:'1004',value:1},{nutrientNumber:'1258',value:.5},{nutrientNumber:'1093',value:320},
  ]};
  const product=normalizeFdcFood(raw,normalizeBarcode('077975094877'));
  assert.equal(product?.perServing.caloriesKcal,109);
  assert.equal(product?.per100g.caloriesKcal,109*100/28);
  assert.equal(product?.barcode,'077975094877');
  assert.equal(product?.provider,'USDA FoodData Central');
  assert.equal(product?.score.status,'insufficient-data');
  assert.match(product?.attribution||'',/U\.S\. Department of Agriculture/);
  assert.equal(normalizeFdcFood({...raw,gtinUpc:'0000000000000'},normalizeBarcode('077975094877')),null);
});

test('Build 101 barcode regressions stay exact and USDA detail nutrients normalize from nested nutrient metadata',()=>{
  for (const code of ['855188003035','044000073527','850031719972','038000490668']) {
    const normalized=normalizeBarcode(code);
    assert.ok(normalized,`expected valid GTIN input ${code}`);
    assert.equal(barcodeExactlyMatches(normalized,code),true,code);
    const wrong=`${code.slice(0,-1)}${(Number(code.at(-1))+1)%10}`;
    assert.equal(normalizeFdcFood({fdcId:500,dataType:'Branded',description:'Unrelated sauce',gtinUpc:wrong,foodNutrients:[]},normalized),null,code);
  }
  const requested=normalizeBarcode('855188003035');
  const detail={fdcId:910001,dataType:'Branded',description:'Build 101 fixture product',gtinUpc:'855188003035',servingSize:30,servingSizeUnit:'g',householdServingFullText:'about 1 serving',foodNutrients:[
    {amount:150,nutrient:{number:'1008',name:'Energy',unitName:'kcal'}},
    {amount:4,nutrient:{number:'1003',name:'Protein',unitName:'g'}},
    {amount:22,nutrient:{number:'1005',name:'Carbohydrate, by difference',unitName:'g'}},
    {amount:5,nutrient:{number:'1004',name:'Total lipid (fat)',unitName:'g'}},
    {amount:260,nutrient:{number:'1093',name:'Sodium, Na',unitName:'mg'}},
  ]};
  const product=normalizeFdcFood(detail,requested);
  assert.equal(product?.nutritionDataStatus,'partial');
  assert.equal(product?.perServing.caloriesKcal,150);
  assert.equal(product?.perServing.proteinG,4);
  assert.equal(product?.per100g.proteinG,4*100/30);
  assert.equal(product?.perServing.sodiumMg,260);
  assert.equal(product?.perServing.fiberG,null);
  assert.equal(product?.score.status,'insufficient-data');
});

test('eligible USDA Foundation whole foods can score without package ingredients when all verified nutrients exist',()=>{
 const food=normalizeFdcFood({fdcId:800,dataType:'Foundation',description:'Bananas, raw',foodNutrients:[
  {nutrientNumber:'1008',value:89},{nutrientNumber:'1003',value:1.09},{nutrientNumber:'1005',value:22.84},
  {nutrientNumber:'2000',value:12.23},{nutrientNumber:'1079',value:2.6},{nutrientNumber:'1004',value:.33},
  {nutrientNumber:'1258',value:.112},{nutrientNumber:'1093',value:1},
 ]});
 assert.equal(food?.ingredients,null);
 assert.equal(food?.score.status,'scored');
 assert.equal(food?.scoreEvidence,'USDA Foundation basic food record');
 assert.ok(food?.score.status==='scored'&&food.score.positive.some(value=>/USDA Foundation Foods/.test(value)));
 const branded=normalizeFdcFood({fdcId:801,dataType:'Branded',description:'Bananas, raw',foodNutrients:[
  {nutrientNumber:'1008',value:89},{nutrientNumber:'1003',value:1.09},{nutrientNumber:'1005',value:22.84},
  {nutrientNumber:'2000',value:12.23},{nutrientNumber:'1079',value:2.6},{nutrientNumber:'1004',value:.33},
  {nutrientNumber:'1258',value:.112},{nutrientNumber:'1093',value:1},
 ]});
 assert.equal(branded?.score.status,'insufficient-data');
 const incomplete=normalizeFdcFood({fdcId:802,dataType:'Foundation',description:'Bananas, raw',foodNutrients:[{nutrientNumber:'1008',value:89}]});
 assert.equal(incomplete?.score.status,'insufficient-data');
 const composite=normalizeFdcFood({fdcId:803,dataType:'Foundation',description:'Bananas, raw, with yogurt',foodNutrients:food?.per100g?[]:[]});
 assert.notEqual(composite?.score.status,'scored');
});

test('branded USDA nutrition distinguishes absent values from present but unmapped fields',()=>{
  const base={fdcId:804,dataType:'Branded',description:'Packaged cookies',gtinUpc:'0016300169255',servingSize:2,servingSizeUnit:'cookies'};
  const missing=normalizeFdcFood({...base,foodNutrients:[]});
  assert.equal(missing?.nutritionDataStatus,'not-reported');
  assert.match(nutritionDataAvailabilityMessage(missing?.nutritionDataStatus),/USDA has no usable nutrient values/);
  const parserGap=normalizeFdcFood({...base,foodNutrients:[{nutrientNumber:'9999',nutrientName:'New USDA nutrient',value:12}]});
  assert.equal(parserGap?.nutritionDataStatus,'unmapped');
  assert.match(nutritionDataAvailabilityMessage(parserGap?.nutritionDataStatus),/cannot interpret/);
  const partial=normalizeFdcFood({...base,foodNutrients:[{nutrientNumber:'1008',value:140},{nutrientNumber:'1003',value:2}]});
  assert.equal(partial?.nutritionDataStatus,'partial');
  assert.match(nutritionDataAvailabilityMessage(partial?.nutritionDataStatus),/Some nutrient values are missing/);
  assert.equal(partial?.perServing.caloriesKcal,140);
  assert.equal(partial?.per100g.caloriesKcal,null);
  assert.equal(formatNutrientValue(0,'kcal'),'0 kcal');
  assert.equal(formatNutrientValue(null,'kcal'),'Unavailable');
  assert.match(nutritionDataAvailabilityMessage(undefined,false)||'',/does not identify whether USDA omitted them or they could not be mapped/);
  assert.match(nutritionDataAvailabilityMessage(undefined,true)||'',/Some nutrient values are missing/);
});

test('FoodScore unavailable explanation stays compact and never invents a score',()=>{
  const result=calculateFoodScore(full({ingredients:null,novaGroup:null,fiberG100g:null}));
  assert.equal(result.status,'insufficient-data');
  const message=foodScoreUnavailableMessage(result.missing);
  assert.match(message,/FoodScore unavailable/);
  assert.match(message,/3 required data fields missing/);
  assert.doesNotMatch(message,/Processing classification/);
});

test('exact product selection prefers a complete scoreable result, otherwise more reported nutrition',()=>{
  const incomplete=normalizeOffFoodProduct({code:'0077975094877',product_name:'Pretzels'},normalizeBarcode('077975094877'));
  const complete=normalizeOffFoodProduct(rawProduct(),normalizeBarcode('077975094877'));
  assert.equal(preferFoodProduct([incomplete,complete]),complete);
  assert.equal(preferFoodProduct([]),null);
});

test('FoodScore presentation accepts only internally consistent verified score/band data',()=>{
 assert.deepEqual(foodScoreBadgeFromResult({status:'scored',score:85,band:'Excellent'}),{score:85,band:'Excellent'});
 assert.equal(foodScoreBadgeFromResult({status:'scored',score:85,band:'Good'}),null);
 assert.equal(foodScoreBadgeFromResult({status:'insufficient-data',score:85,band:'Excellent'}),null);
 assert.deepEqual(foodScoreBadgeFromDiaryEntry({score:62,scoreBand:'Good'}),{score:62,band:'Good'});
 assert.deepEqual(foodScoreBadgeFromDiaryEntry({score:0,scoreBand:'Poor'}),{score:0,band:'Poor'});
 assert.equal(foodScoreBadgeFromDiaryEntry({score:-1,scoreBand:'Poor'}),null);
 assert.equal(foodScoreBadgeFromDiaryEntry({score:62,scoreBand:'Poor'}),null);
});

test('mobile restores eligible scores from verified legacy provider payload fields',()=>{
 const foundation=normalizeFdcFood({fdcId:909,dataType:'Foundation',description:'Bananas, raw',foodNutrients:[
  {nutrientNumber:'1008',value:89},{nutrientNumber:'1003',value:1.09},{nutrientNumber:'1005',value:22.84},{nutrientNumber:'2000',value:12.23},
  {nutrientNumber:'1079',value:2.6},{nutrientNumber:'1004',value:.33},{nutrientNumber:'1258',value:.112},{nutrientNumber:'1093',value:1},
 ]});
 const legacyFoundation={...foundation,score:{status:'insufficient-data',missing:['legacy server scoring']},scoreEvidence:null};
 assert.equal(withVerifiedFoodScore(legacyFoundation).score.status,'scored');
 const off=normalizeOffFoodProduct(rawProduct());
 const legacyOff={...off,score:{status:'insufficient-data',missing:['legacy server scoring']},scoreEvidence:null};
 assert.equal(withVerifiedFoodScore(legacyOff).score.status,'scored');
 assert.equal(withVerifiedFoodScore({...legacyFoundation,name:'Baked chicken entree'}).score.status,'insufficient-data');
});

test('scanned saves are idempotent and isolated by member-specific key',async()=>{
  const map=new Map();const storage={getItem:async key=>map.get(key)??null,setItem:async(key,value)=>map.set(key,value)};
  const product=normalizeOffFoodProduct(rawProduct(),normalizeBarcode('077975094877'));
  const entry=makeScannedFoodEntry(product,'entry-1','2026-11-19','Lunch');
  const first=await saveScannedFoodOnce(storage,'member-a',entry);
  const duplicate=await saveScannedFoodOnce(storage,'member-a',entry);
  assert.equal(first.saved,true); assert.equal(duplicate.saved,false); assert.equal(duplicate.entries.length,1);
  assert.notEqual(soulFuelDiaryStorageKey('member-a'),soulFuelDiaryStorageKey('member-b'));
  assert.equal(await storage.getItem(soulFuelDiaryStorageKey('member-b')),null);
  assert.equal(entry.calories,109); assert.equal(entry.nutritionStatus,'incomplete');
});

test('mobile barcode response accepts the configured multi-source set but requires exact GTIN matches',()=>{
 const requested=normalizeBarcode('077975094877');
 const exact=normalizeFdcFood({fdcId:77,dataType:'Branded',description:'Pretzels',gtinUpc:'0077975094877',servingSize:28,servingSizeUnit:'g',foodNutrients:[{nutrientNumber:'1008',value:109}]},requested);
 assert.equal(validateBarcodeLookupResponse('077975094877',{status:'found',product:exact}).status,'found');
 const off=normalizeOffFoodProduct(rawProduct(),requested);
 assert.deepEqual(DEFAULT_FOOD_BARCODE_PROVIDERS,['USDA FoodData Central','Open Food Facts']);
 assert.equal(validateBarcodeLookupResponse('077975094877',{status:'found',product:off}).status,'found');
 const wrongOff=normalizeOffFoodProduct(rawProduct({code:'0000000000000'}),requested);
 assert.equal(wrongOff,null);
 assert.equal(barcodeExactlyMatches(requested,'0077975094877'),true);
 assert.equal(barcodeExactlyMatches(requested,'0077975094878'),false);
});

test('food search reports only explicit source failures and labels verified per-100 g calories',()=>{
 const usda=normalizeFdcFood({fdcId:88,dataType:'Foundation',description:'Bananas, raw',foodNutrients:[{nutrientNumber:'1008',value:89}]});
 const off=normalizeOffFoodProduct(rawProduct());
 assert.deepEqual(filterMobileFoodProducts([off,usda]),[off,usda]);
 assert.deepEqual(foodDataSources([off,usda]),['Open Food Facts','USDA FoodData Central']);
 assert.deepEqual(foodDataSources([usda,usda]),['USDA FoodData Central']);
 assert.equal(foodProviderSearchWarning({openFoodFacts:'not_found',usdaFoodDataCentral:'ok'}),null);
 assert.equal(foodProviderSearchWarning({openFoodFacts:'not_found',usdaFoodDataCentral:'not_found'}),null);
 assert.equal(foodProviderSearchWarning({openFoodFacts:'not_configured',usdaFoodDataCentral:'not_found'}),null);
 assert.equal(foodProviderSearchWarning({openFoodFacts:'not_configured',usdaFoodDataCentral:'ok'}),null);
 assert.match(foodProviderSearchWarning({openFoodFacts:'not_configured',usdaFoodDataCentral:'network_error'})||'',/USDA FoodData Central could not be reached/);
 assert.equal(foodCaloriesBasisLabel(null,89,value=>String(Math.round(value))),'89 kcal / 100 g');
 assert.equal(foodCaloriesBasisLabel(null,89,value=>String(Math.round(value)),'oz'),'89 kcal / 3.5 oz (100 g)');
 assert.equal(foodCaloriesBasisLabel(109,389,value=>String(Math.round(value))),'109 kcal per serving');
});

test('barcode no-match nutrition fallback scales entered grams while retaining missing nutrient values',()=>{
 const product=normalizeFdcFood({fdcId:89,dataType:'Foundation',description:'Bananas, raw',foodNutrients:[{nutrientNumber:'1008',value:89},{nutrientNumber:'1003',value:1.1},{nutrientNumber:'1005',value:22.8}]});
 const entry=makeScannedFoodEntryForAmount(product,'banana-entry','2026-11-24','Breakfast',150);
 assert.equal(entry.portion,'150 g');assert.equal(entry.quantity,150);assert.equal(entry.calories,133.5);assert.equal(entry.protein,1.6500000000000001);assert.equal(entry.fiber,null);
 assert.throws(()=>makeScannedFoodEntryForAmount(product,'invalid','2026-11-24','Breakfast',0),/valid serving count or gram amount/);
});

test('USDA entries fall back to a clearly labeled 100 g basis only when serving nutrition is absent',()=>{
  const product=normalizeFdcFood({fdcId:88,dataType:'Foundation',description:'Test oat',foodNutrients:[{nutrientNumber:'1008',value:389},{nutrientNumber:'1003',value:17}]});
  const entry=makeScannedFoodEntry(product,'scan-88','2026-11-19','Breakfast');
  assert.equal(entry.portion,'100 g'); assert.equal(entry.calories,389); assert.equal(entry.protein,17);
});

test('USDA generic cookie results retain per-100-g basis and calculate weighed quantities without inventing values',()=>{
 const product=normalizeFdcFood({fdcId:901,dataType:'Foundation',description:'Cookies, chocolate chip, commercially prepared',foodNutrients:[{nutrientNumber:'1008',value:497},{nutrientNumber:'1003',value:5.5},{nutrientNumber:'1005',value:66},{nutrientNumber:'1004',value:24}]});
 assert.equal(foodCaloriesBasisLabel(product.perServing.caloriesKcal,product.per100g.caloriesKcal,String),'497 kcal / 100 g');
 const choices=foodPortionChoices(product);
 const grams=choices.find(choice=>choice.id==='grams');
 const result=calculateFoodPortion(grams,30);
 assert.equal(result.grams,30);
 assert.equal(result.nutrients.caloriesKcal,149.1);
 assert.equal(result.nutrients.proteinG,1.65);
 assert.equal(result.nutrients.fiberG,null);
 const ounces=choices.find(choice=>choice.id==='ounces');
 const ounceResult=calculateFoodPortion(ounces,3.5);
 assert.ok(Math.abs(ounceResult.grams-99.2)<0.1);
 assert.ok(Math.abs(ounceResult.nutrients.caloriesKcal-493.2)<0.2);
 assert.ok(Math.abs(ounceResult.nutrients.proteinG-5.46)<0.02);
});

test('USDA household serving supports one or multiple cookies, grams, and persisted calculated nutrients',async()=>{
 const product=normalizeFdcFood({fdcId:902,dataType:'Branded',description:'Chocolate chip cookies',servingSize:30,servingSizeUnit:'g',householdServingFullText:'2 cookies',foodPortions:[{portionDescription:'1 cookie',gramWeight:15,amount:1}],foodNutrients:[{nutrientNumber:'1008',value:150},{nutrientNumber:'1003',value:2},{nutrientNumber:'1005',value:20},{nutrientNumber:'1004',value:7}]});
 const choices=foodPortionChoices(product);
 const cookie=defaultFoodPortionChoice(choices);
 assert.equal(cookie.basis,'provider-defined portion');
 assert.equal(cookie.unitLabel,'cookie');
 assert.equal(cookie.label,'1 cookie');
 assert.equal(cookie.gramsPerUnit,15);
 assert.equal(defaultFoodPortionChoice(choices),cookie,'a verified countable cookie portion is the initial unit');
 const one=calculateFoodPortion(cookie,1);
 const three=calculateFoodPortion(cookie,3);
 assert.equal(one.nutrients.caloriesKcal,75);assert.equal(one.grams,15);
 assert.equal(three.nutrients.caloriesKcal,225);assert.equal(three.grams,45);
 const grams=choices.find(choice=>choice.id==='grams');
 assert.equal(calculateFoodPortion(grams,30).nutrients.caloriesKcal,150);
 assert.equal(defaultFoodPortionChoice(foodPortionChoices(normalizeFdcFood({fdcId:903,dataType:'Foundation',description:'Test calories',foodNutrients:[{nutrientNumber:'1008',value:100}]})),'oz').id,'ounces');
 const entry=makeScannedFoodEntryForPortion(product,'cookie-1','2026-12-01','Snack',one);
 const map=new Map();const storage={getItem:async key=>map.get(key)??null,setItem:async(key,value)=>map.set(key,value)};
 const result=await saveScannedFoodOnce(storage,'member-cookie',entry);
 assert.equal(result.saved,true);assert.equal(result.entries[0].portion,'1 cookie · 15 g');
 assert.equal(result.entries[0].calories,75);assert.equal(result.entries[0].protein,1);
});

test('provider portions are omitted if source nutrition cannot support a calculated value',()=>{
 const product=normalizeFdcFood({fdcId:903,dataType:'Foundation',description:'Unknown cookie',foodPortions:[{portionDescription:'1 cookie',gramWeight:15,amount:1}],foodNutrients:[]});
 assert.deepEqual(foodPortionChoices(product),[]);
});

test('product presentation keeps attribution, insufficient data and member-confirmed save action',()=>{
  const screen=readFileSync(resolve('SoulFuelScreen.tsx'),'utf8');
  assert.match(screen,/FoodScore \$\{product\.score\.score\} out of 100/);
  assert.match(screen,/Nutrition /); assert.match(screen,/Scan Barcode/);
  assert.match(screen,/FoodScore unavailable/); assert.match(screen,/product\.attribution/);
  assert.match(screen,/Add to Meal/); assert.match(screen,/FOOD_SCORE_METHOD/);
  assert.match(screen,/productNeedsLabelReview/); assert.match(screen,/Scan Nutrition Facts/);
  assert.match(screen,/numberOfLines=\{2\} ellipsizeMode="tail"/);
  assert.match(screen,/productDetailsExpanded/);
  assert.match(screen,/result\.status!=='found'/);
  assert.match(screen,/barcodeNotFound&&!product/);assert.match(screen,/Search by product name/);assert.match(screen,/Enter package nutrition manually/);
  assert.match(screen,/Quantity \(\{selectedProductPortion\?\.unitLabel/);assert.match(screen,/Nutrition basis:/);assert.match(screen,/foodCaloriesBasisLabel\(food\.perServing\.caloriesKcal,food\.per100g\.caloriesKcal/);
  assert.match(screen,/<Modal visible=\{editingEntry!==null\}/);
  assert.match(screen,/8-digit format:/);
  assert.match(screen,/nutritionDataAvailabilityMessage/);
  assert.match(screen,/section==='foodSelection'&&product&&productDetails/);
  assert.match(screen,/openProductSelection\(food,'lookup'\)/);
  assert.match(screen,/calculateFoodPortion/);
  assert.match(screen,/syncInfoExpanded/);
  assert.match(screen,/About diary sync/);
  assert.match(screen,/setProduct\(null\);setBarcodeNotFound/);
  assert.match(screen,/runLatestBarcodeLookup/);
  assert.match(readFileSync(resolve('foodDataClient.ts'),'utf8'),/provider_error/);
});

test('food provider handler authenticates members, rate-limits fail-closed, and never uses a service role',()=>{
  const handler=readFileSync(resolve('../supabase/functions/soulfuel-food-data/index.ts'),'utf8');
  assert.match(handler,/authClient\.auth\.getUser\(tokenMatch\[1\]\)/);
  assert.match(handler,/FOOD_DATA_ALLOWED_ORIGINS/);
  assert.match(handler,/world\.openfoodfacts\.net/);
  assert.match(handler,/UPSTASH_REDIS_REST_TOKEN/);
  assert.match(handler,/limit === 'unavailable'.*not_configured/);
  assert.match(handler,/providerStatus:\s*sources/);
  assert.match(handler,/partial:\s*\[off, fdc\]\.some\(result => !\['ok','not_found'\]\.includes\(result\.kind\)\)/);
  assert.doesNotMatch(handler,/SUPABASE_SERVICE_ROLE_KEY|service_role/i);
});


test('scanner estimates per-container nutrition only from explicit serving mass',()=>{
 const product=normalizeOffFoodProduct(rawProduct({
  serving_size:'1 container (150 g)',
  nutriments:{'energy-kcal_100g':60,proteins_100g:10,carbohydrates_100g:4,fat_100g:0},
 }));
 const estimate=estimateServingNutrition(product);
 assert.deepEqual([estimate.caloriesKcal,estimate.proteinG,estimate.carbohydratesG,estimate.fatG],[90,15,6,0]);
 assert.equal(estimate.fiberG,null);
 assert.equal(product.perServing.caloriesKcal,null);
 assert.equal(estimateServingNutrition({...product,servingSize:'1 container'}),null);
 assert.equal(estimateServingNutrition({...product,perServing:{...product.perServing,caloriesKcal:91}}),null);
});
