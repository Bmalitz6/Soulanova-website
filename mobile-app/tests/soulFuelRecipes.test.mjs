import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../soulFuelRecipes.cjs';
const {APPROVED_MEDITERRANEAN_RECIPE_COUNT,MEDITERRANEAN_RECIPES,FEATURED_RECIPES,SOULFUEL_RECIPES,filterSoulFuelRecipes,SOULFUEL_RECIPE_CATEGORIES}=catalog;

test('the recovered Mediterranean catalog has exactly 75 usable recipes and retains the three existing favorites',()=>{
 assert.equal(MEDITERRANEAN_RECIPES.length,APPROVED_MEDITERRANEAN_RECIPE_COUNT);
 assert.equal(FEATURED_RECIPES.length,3);assert.equal(SOULFUEL_RECIPES.length,78);
 assert.equal(new Set(MEDITERRANEAN_RECIPES.map(recipe=>recipe.id)).size,75);
 assert.deepEqual(Object.fromEntries(['Breakfast','Lunch','Dinner','Snack'].map(category=>[category,MEDITERRANEAN_RECIPES.filter(recipe=>recipe.category===category).length])),{Breakfast:23,Lunch:22,Dinner:21,Snack:9});
 for(const recipe of MEDITERRANEAN_RECIPES){assert.ok(recipe.title);assert.ok(recipe.ingredients.length);assert.ok(recipe.steps.length);}
});

test('recipe search and category filters select exact recipes without changing catalog records',()=>{
 const before=structuredClone(MEDITERRANEAN_RECIPES);
 assert.ok(filterSoulFuelRecipes('spinach','Breakfast').some(recipe=>recipe.id==='breakfast-01'));
 assert.equal(filterSoulFuelRecipes('', 'Snack').length,9);
 assert.equal(filterSoulFuelRecipes('no matching title','All').length,0);
 assert.deepEqual(MEDITERRANEAN_RECIPES,before);
 assert.deepEqual(SOULFUEL_RECIPE_CATEGORIES,['All','Breakfast','Lunch','Dinner','Snacks','Dessert','Drinks','Featured']);
});
