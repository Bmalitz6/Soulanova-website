import test from 'node:test';import assert from 'node:assert/strict';
import {sharedSoulFuelRecipe} from '../sharedSoulFuelRecipes.ts';
import catalog from '../soulFuelRecipes.cjs';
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
