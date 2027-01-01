import test from 'node:test';import assert from 'node:assert/strict';
import {sharedSoulFuelRecipe} from '../sharedSoulFuelRecipes.ts';
import catalog from '../soulFuelRecipes.cjs';
import {fridgeRecipeMatches,parseFridgeIngredients} from '../soulfuel/meal-plan-core.mjs';
const card={id:'0d896d99-f4b0-4dc9-9908-0fa4c3a73736',sourceUrl:'https://www.instagram.com/reel/DgpVTfxNgOm/',recipe:{title:'Fruit yogurt cups',category:'Breakfast',description:'Fruit and yogurt.',servings:2,timeMinutes:5,ingredients:[{name:'raw apple',quantity:'200 g',grams:200,weightSource:'measured'}],steps:['Slice the apple.'],perServing:{caloriesKcal:148,proteinG:9.6,carbohydratesG:28.3,fatG:.6}}};
test('published recipes retain stable IDs, ingredient weights, serving counts, macros and original reel links',()=>{const recipe=sharedSoulFuelRecipe(card);assert.equal(recipe.id,'shared:'+card.id);assert.deepEqual(recipe.nutrition,{calories:148,protein:9.6,carbs:28.3,fat:.6});assert.equal(recipe.servings,2);assert.equal(recipe.sourceUrl,card.sourceUrl);assert.equal(catalog.filterSoulFuelRecipes('apple','Breakfast',[recipe,...catalog.SOULFUEL_RECIPES])[0].id,recipe.id);});
test('malformed or incomplete shared cards cannot render made-up or partial nutrition',()=>{assert.equal(sharedSoulFuelRecipe({...card,recipe:{...card.recipe,perServing:{...card.recipe.perServing,fatG:null}}}),null);assert.equal(sharedSoulFuelRecipe({...card,recipe:{...card.recipe,servings:0}}),null);assert.equal(sharedSoulFuelRecipe({...card,recipe:{...card.recipe,ingredients:[{name:'apple',grams:-3}]}}),null);assert.equal(sharedSoulFuelRecipe({...card,sourceUrl:'javascript:alert(1)'}).sourceUrl,undefined);});
test('optional seasonings render on the phone and both drink types appear under Drinks',()=>{
 const items=['Drink','Alcoholic drink'].map(category=>sharedSoulFuelRecipe({...card,recipe:{...card.recipe,category,
  ingredients:[...card.recipe.ingredients,{name:'Cinnamon',quantity:'to taste',grams:null,excludedFromNutrition:true}]}}));
 assert.equal(items[0].ingredients.at(-1),'Cinnamon, to taste');
 assert.deepEqual(catalog.filterSoulFuelRecipes('','Drinks',items),items);
 assert.deepEqual(catalog.filterSoulFuelRecipes('','Dessert',items),[]);
});

test('Cook With What matches steak and steaks in published recipes with displayed nutrition weights',()=>{
  const recipe = sharedSoulFuelRecipe({...card,recipe:{...card.recipe,
    title:'Creamy Garlic Steak Tortellini',
    category:'Dinner',
    ingredients:[
      {name:'Sirloin steak, cubed',quantity:'1 lb',grams:453.59237,weightSource:'measured'},
      {name:'Butter',quantity:'2 tbsp',grams:28.4,weightSource:'estimated'},
      {name:'Cheese tortellini',quantity:'18 oz',grams:510.29141625,weightSource:'measured'},
    ],
  }});
  assert.ok(recipe);
  const pantry = [
    {id:recipe.id,recipe},
    {id:'tuna',recipe:{...recipe,title:'Tuna',ingredients:['2 tuna steaks (360 g)'],searchIngredients:undefined}},
    {id:'sauce',recipe:{...recipe,title:'Steak sauce',ingredients:['1 tsp steak sauce (5 g)'],searchIngredients:undefined}},
  ];
  for (const search of ['Steak','Steaks']) {
    const matches = fridgeRecipeMatches(pantry,parseFridgeIngredients(search));
    assert.equal(matches.length,1);
    assert.equal(matches[0].card.recipe.title,'Creamy Garlic Steak Tortellini');
    assert.deepEqual(matches[0].check,['Sirloin steak']);
    assert.deepEqual(matches[0].needed,['Butter','Cheese tortellini']);
  }
  const [exact] = fridgeRecipeMatches(pantry,parseFridgeIngredients('sirloin steak, butter, cheese tortellini'));
  assert.deepEqual(exact.have,['Sirloin steak','Butter','Cheese tortellini']);
  assert.deepEqual(exact.check,[]);
  assert.deepEqual(exact.needed,[]);
  assert.equal(recipe.ingredients[1],'2 tbsp Butter (28.4 g est.)');
});

test('newly shared recipes are searchable by their saved ingredient names regardless of their quantity text',()=>{
  const recipe = sharedSoulFuelRecipe({...card,recipe:{...card.recipe,
    title:'Beef tacos',category:'Dinner',
    ingredients:[
      {name:'93% lean ground beef, raw',quantity:'1 scoop per person',grams:150,weightSource:'estimated'},
      {name:'Tortillas',quantity:'1 per person',grams:50,weightSource:'estimated'},
    ],
  }});
  assert.ok(recipe);
  const cards = [{id:recipe.id,recipe}];
  const [generic] = fridgeRecipeMatches(cards,parseFridgeIngredients('beef'));
  assert.deepEqual(generic.check,['93% lean ground beef']);
  const [exact] = fridgeRecipeMatches(cards,parseFridgeIngredients('ground beef, tortilla'));
  assert.deepEqual(exact.have,['93% lean ground beef','Tortillas']);
  assert.deepEqual(exact.needed,[]);
});

test('ingredient search can find every ingredient row in the bundled catalog',()=>{
  for (const recipe of catalog.SOULFUEL_RECIPES) {
    for (const row of recipe.ingredients) {
      if (/^FOR [A-Z\d\s()]+:?$/.test(row.trim())) continue;
      const ingredientOnly = {id:recipe.id,recipe:{...recipe,ingredients:[row]}};
      const matches = fridgeRecipeMatches([ingredientOnly],parseFridgeIngredients(row));
      assert.equal(matches.length,1,`${recipe.title} / ${row}`);
    }
  }
});
