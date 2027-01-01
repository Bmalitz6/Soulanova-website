import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWeek, combineSavedShoppingItems, fridgeRecipeMatches, groceryList, mealReplacements, parseFridgeIngredients,
  refreshShoppingRows, replacePlannedMeal, resizeMealCounts, searchFridgeRecipes, shoppingRows, shoppingText,
} from '../soulfuel/meal-plan-core.mjs';

const goals = {caloriesKcal:950, proteinG:75, carbohydratesG:98, fatG:34};

function card(id, category, [caloriesKcal,proteinG,carbohydratesG,fatG], ingredients) {
  return {id,recipe:{title:id,category,servings:2,ingredients,steps:['Prepare and serve.'],
    perServing:{caloriesKcal,proteinG,carbohydratesG,fatG}}};
}

const recipes = [
  card('Berry oats','breakfast',[230,12,30,8],['2 cups oats','1 cup blueberries']),
  card('Chicken rice','dinner',[390,39,39,10],['2 cups rice','1 lb chicken breast']),
  card('Chicken tacos','dinner',[420,41,39,12],['4 tortillas','1 lb chicken breast']),
  card('Creamy pasta','dinner',[580,31,64,90],['2 cups pasta','1 cup cream']),
  card('Yogurt','snack',[110,10,12,3],['2 cups yogurt']),
];

test('Cook With What ranks complete recipes first and recognizes common ingredient names',()=>{
  const catalog = [
    card('Spinach casserole','breakfast',[290,16,28,10],['4 eggs','2 cups baby spinach','1/2 cup feta cheese','1 cup milk']),
    card('Spinach and feta scramble','breakfast',[270,17,8,18],[
      {name:'Eggs',quantity:'4'},
      '1 cup fresh baby spinach',
      '1/2 cup crumbled feta cheese',
      {name:'Ground pepper',quantity:'to taste',excludedFromNutrition:true},
    ]),
    card('Toast','breakfast',[140,7,18,4],['2 slices bread']),
  ];
  const ingredients = parseFridgeIngredients('2 eggs, fresh spinach\nfeta; egg');
  assert.deepEqual(ingredients,['egg','baby spinach','feta cheese']);
  const [complete,partial,...rest] = fridgeRecipeMatches(catalog,ingredients);
  assert.equal(complete.card.id,'Spinach and feta scramble');
  assert.deepEqual(complete.have,['Eggs','baby spinach','feta cheese']);
  assert.deepEqual(complete.needed,[]);
  assert.deepEqual(partial.needed,['milk']);
  assert.equal(rest.length,0);
  assert.deepEqual(fridgeRecipeMatches(catalog,parseFridgeIngredients('indigo berries')),[]);
});

test('Cook With What identifies specific types and preserves distinctions between ingredients',()=>{
  const catalog = [
    card('Chicken and chickpeas','dinner',[425,32,45,12],[
      '2 boneless chicken breasts','1 (15-ounce) can chickpeas','1 cup frozen spinach','2 tsp peanut butter',
    ]),
  ];
  const [match] = fridgeRecipeMatches(catalog,parseFridgeIngredients('chicken, canned garbanzo beans, fresh spinach, butter'));
  assert.deepEqual(match.have,['canned chickpeas']);
  assert.deepEqual(match.check,['boneless chicken breasts']);
  assert.deepEqual(match.needed,['frozen spinach','peanut butter']);
  assert.deepEqual(fridgeRecipeMatches(catalog,parseFridgeIngredients('dried chickpeas, butter')),[]);
});

test('Cook With What returns every qualifying beef recipe and keeps different beef products distinct',()=>{
  const beefRecipes = ['1 lb ground beef','1 lb beef chuck roast','1 lb sirloin steak','1 lb beef chuck, raw, cubed','1 lb ribeye or sirloin steaks']
    .map((ingredient,index)=>card(`Beef ${index+1}`,'dinner',[420,35,30,15],[ingredient,'1 onion']));
  const broth = card('Beef broth','dinner',[160,10,15,4],['2 cups beef broth']);
  assert.equal(fridgeRecipeMatches([...beefRecipes,broth],parseFridgeIngredients('beef')).length,5);
  assert.deepEqual(fridgeRecipeMatches([...beefRecipes,broth],parseFridgeIngredients('ground beef')).map(match=>match.card.id),['Beef 1']);
  const [ribeye] = fridgeRecipeMatches(beefRecipes,parseFridgeIngredients('ribeye'));
  assert.equal(ribeye.card.id,'Beef 5');
  assert.deepEqual(ribeye.needed,['onion']);
  assert.deepEqual(fridgeRecipeMatches([...beefRecipes,broth],parseFridgeIngredients('beef broth')).map(match=>match.card.id),['Beef broth']);
});

test('Cook With What catches clear typos without guessing between equally close ingredients',()=>{
  const chicken = card('Chicken and broccoli','dinner',[400,35,30,15],['1 lb chicken breast','2 cups broccoli']);
  const beef = card('Beef and beet salad','dinner',[450,35,30,15],['1 lb ground beef','2 beets']);
  const meat = card('Meat and potatoes','dinner',[450,35,30,15],['1 lb meat','2 potatoes']);
  const cards = [chicken,beef,meat];
  const result = searchFridgeRecipes(cards,parseFridgeIngredients('chiken, brocolli'));
  assert.deepEqual(result.corrections,[{entered:'chiken',suggested:'chicken'},{entered:'brocolli',suggested:'broccoli'}]);
  assert.deepEqual(result.matches.map(match=>match.card.id),[chicken.id]);
  assert.deepEqual(result.matches[0].check,['chicken breast','broccoli']);
  const cut = searchFridgeRecipes(cards,parseFridgeIngredients('groudn beef'));
  assert.deepEqual(cut.corrections,[{entered:'groudn beef',suggested:'ground beef'}]);
  assert.deepEqual(cut.matches.map(match=>match.card.id),[beef.id]);
  assert.deepEqual(searchFridgeRecipes(cards,parseFridgeIngredients('beat')),{matches:[],corrections:[]});
  assert.deepEqual(searchFridgeRecipes(cards,parseFridgeIngredients('beet')).corrections,[]);
});

test('weekly meal counts are exact and all daily calories and macros are at or below their limits',()=>{
  const plan = buildWeek(recipes,goals,{days:5,mealCounts:{breakfast:3,dinner:5,snack:2}});
  const entries = plan.days.flatMap(day=>day.entries);
  assert.equal(plan.days.length,5);
  assert.deepEqual(['breakfast','dinner','snack'].map(category=>entries.filter(entry=>entry.recipe.category===category).length),[3,5,2]);
  for (const day of plan.days) assert.ok(day.totals.every((value,index)=>value<=Object.values(goals)[index]));
  assert.ok(!entries.some(entry=>entry.recipe.id==='Creamy pasta'));
});

test('both replacement paths keep the other meals, ingredient choices and daily limits',()=>{
  const plan = buildWeek(recipes,goals,{days:3,mealCounts:{breakfast:3,dinner:3},include:'chicken',exclude:'cream'});
  const choices = mealReplacements(plan,0,1);
  assert.equal(choices.length,1);
  const next = replacePlannedMeal(plan,0,1,choices[0].entry.recipe.id);
  assert.equal(next.days[0].entries[0],plan.days[0].entries[0]);
  assert.equal(next.days[1],plan.days[1]);
  assert.ok(next.days[0].totals.every((value,index)=>value<=Object.values(goals)[index]));
  assert.throws(()=>replacePlannedMeal(plan,0,1,'Creamy pasta'),/daily goals or ingredient preferences/);
});

test('scarce allowances spread partial requests across days and report a genuinely unfilled plan',()=>{
  const small = {caloriesKcal:280,proteinG:22,carbohydratesG:23,fatG:8};
  const plan = buildWeek(recipes,small,{days:3,mealCounts:{breakfast:1,dinner:1}});
  assert.deepEqual(plan.days.map(day=>day.entries.length),[1,1,0]);
  assert.throws(()=>buildWeek(recipes,small,{days:1,mealCounts:{breakfast:1,dinner:1}}),/within your daily goals/);
  assert.deepEqual(resizeMealCounts({breakfast:7,dinner:4,snack:0},7,5),{breakfast:5,dinner:4,snack:0});
});

test('shopping list combines scaled quantities and preserves edits to ingredients that remain after a swap',()=>{
  const before = buildWeek(recipes,goals,{days:3,mealCounts:{breakfast:3,dinner:3}});
  const baseline = shoppingRows(before.days);
  const chicken = baseline.find(row=>row.text.includes('chicken breast'));
  const oats = baseline.find(row=>row.text.includes('oats'));
  assert.ok(chicken && oats);
  assert.equal(baseline.filter(row=>row.text.includes('chicken breast')).length,1);
  const changed = baseline.filter(row=>row.id!==oats.id).map(row=>row.id===chicken.id?{...row,text:'Chicken already in freezer'}:row);
  changed.push({id:'manual:1',text:'Paper towels'});
  const replacement = mealReplacements(before,0,1)[0];
  const next = replacePlannedMeal(before,0,1,replacement.entry.recipe.id);
  const refreshed = refreshShoppingRows(baseline,changed,shoppingRows(next.days));
  assert.ok(refreshed.some(row=>row.text==='Chicken already in freezer'));
  assert.ok(refreshed.some(row=>row.text==='Paper towels'));
  assert.ok(!refreshed.some(row=>row.id===oats.id));
  const text = shoppingText(refreshed.map(row=>row.text));
  assert.match(text,/^SoulFuel shopping list\n\n• /);
  assert.match(text,/• Paper towels$/);
});

test('shopping totals round up once to whole produce and store packages while recipe quantities stay precise',()=>{
  const breakfast = {portion:1, recipe:{servings:4, ingredients:[
    '2 bananas, sliced', '8 slices of whole-wheat sandwich bread', '4 (6 to 7 inch) whole-wheat pita bread rounds',
    '1 (5-ounce) can salmon, drained', '2 cups low-fat Greek yogurt', '1 ½ cups crumbled feta cheese',
  ]}};
  const lunch = {portion:1.5, recipe:{servings:4, ingredients:[
    '2 large ripe bananas, mashed', '4 (1-ounce) slices whole-wheat bread, 1/2 inch thick',
    {name:'Whole-wheat pita breads',amount:2,unit:'each'}, '1 (5 ounce) can salmon', '1 tbsp olive oil',
    'Olive oil, to drizzle',
  ]}};
  const days = [{entries:[breakfast]},{entries:[lunch]}];
  const shopping = shoppingRows(days).map(row=>row.text);
  assert.deepEqual(shopping.filter(text=>text.includes('banana')),['2 bananas']);
  assert.deepEqual(shopping.filter(text=>text.includes('pita')),['1 pack of whole-wheat pita bread']);
  assert.deepEqual(shopping.filter(text=>text.includes('whole-wheat bread')),['1 loaf of whole-wheat bread']);
  assert.ok(shopping.includes('1 can of salmon (5 oz)'));
  assert.ok(shopping.includes('1 tub of low-fat Greek yogurt'));
  assert.ok(shopping.includes('1 tub of feta cheese'));
  assert.deepEqual(shopping.filter(text=>/olive oil/i.test(text)),['1 bottle of olive oil']);
  const recipeAmounts = groceryList([{entries:[breakfast]}]);
  assert.equal(recipeAmounts.find(item=>item.name==='bananas').amount,.5);
  assert.equal(recipeAmounts.find(item=>item.unit==='slice').amount,2);
});

test('fractional amounts that fit one bunch, loaf or fruit do not each round per meal',()=>{
  const meal = {portion:1,recipe:{servings:4,ingredients:[
    '½ banana', '32 slices of bread', '3 cloves garlic', '2.5 lb chicken breast',
  ]}};
  const perWeek = shoppingRows([{entries:[meal,meal,meal]}]).map(row=>row.text);
  assert.ok(perWeek.includes('1 banana'));
  assert.ok(perWeek.includes('2 loaves of bread'));
  assert.ok(perWeek.includes('1 bulb of garlic'));
  assert.ok(perWeek.some(text=>text.endsWith(' lb chicken breast') && Number(text.split(' ')[0].replace(',','.'))===2));
});

test('a week of spinach and sweet potatoes combines counts, measured portions and package sizes before rounding',()=>{
  const meal = ingredients=>({portion:1,recipe:{servings:2,ingredients}});
  const days = [{entries:[meal([
    '5 ounces baby spinach', '2 medium sweet potatoes, scrubbed and sliced', '1 cup frozen spinach',
  ])]},{entries:[meal([
    '1 (5 ounce) package fresh spinach, coarsely chopped', '1 pound sweet potatoes, peeled and cubed (½-inch)',
    '2 cups fresh baby spinach leaves', '2 cups grated sweet potato', '1 cup organic baby spinach',
    '1 (10 ounce) package frozen chopped spinach',
  ])]}];
  const purchases = shoppingRows(days).map(row=>row.text);
  assert.deepEqual(purchases.filter(text=>/spinach/.test(text)),[
    '2 bags of baby spinach', '1 bag of frozen spinach', '1 bag of organic baby spinach',
  ]);
  assert.deepEqual(purchases.filter(text=>/potato/.test(text)),['4 sweet potatoes']);
  assert.ok(groceryList(days).some(item=>item.unit==='oz' && item.amount===2.5));
  const pack = [{entries:[{portion:1,recipe:{servings:1,ingredients:['1 (5 ounce) package baby spinach']}}]}];
  assert.equal(shoppingRows(pack)[0].text,'1 bag of baby spinach');
});

test('generic grocery items combine comparable measures and keep different products apart',()=>{
  const ingredients = ['1 lb chicken breast','8 ounces chicken breast','1 cup walnuts','2 oz walnuts',
    '1 (15-ounce) can chickpeas','1 lb dried chickpeas'];
  const plan = [{entries:[{portion:1,recipe:{servings:1,ingredients}}]}];
  const purchases = shoppingRows(plan).map(row=>row.text);
  assert.deepEqual(purchases.filter(text=>text.includes('chicken breast')),['1.5 lb chicken breast']);
  assert.equal(purchases.filter(text=>text.includes('walnuts')).length,1);
  assert.ok(purchases.includes('1 can of chickpeas (15 oz)'));
  assert.ok(purchases.includes('1 lb dried chickpeas'));
});

test('an older saved list combines readable quantities in place and preserves other entries',()=>{
  const list = [
    '1 bag of baby spinach', 'Paper towels', '2 sweet potatoes', '1 bag of baby spinach (5 oz)',
    '1 sweet potato', '1 bag of frozen spinach', 'Bread from the bakery', '1–2 bunches cilantro',
    '1 bulb of garlic', '2 bulbs of garlic', 'lemons (optional)', '1 lemon',
  ];
  const combined = combineSavedShoppingItems(list);
  assert.deepEqual(combined,[
    '2 bags of baby spinach', 'Paper towels', '3 sweet potatoes', '1 bag of frozen spinach',
    'Bread from the bakery', '1–2 bunches cilantro', '3 bulbs of garlic', '1 lemon',
  ]);
  assert.deepEqual(combineSavedShoppingItems(combined),combined);
});
