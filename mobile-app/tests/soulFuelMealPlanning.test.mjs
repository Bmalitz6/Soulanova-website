import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWeek, groceryList, mealReplacements, refreshShoppingRows, replacePlannedMeal, resizeMealCounts, shoppingRows, shoppingText,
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
