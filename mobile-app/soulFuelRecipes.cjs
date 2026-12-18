const library = require('./assets/soulfuel/recipes.json');

const MEDITERRANEAN_RECIPES = Object.entries(library.categories).flatMap(([category, recipes]) => recipes.map(recipe => ({
  id: recipe.id,
  category: category[0].toUpperCase() + category.slice(1),
  title: recipe.title,
  description: recipe.intro || '',
  time: recipe.metadata?.find(item => /^Total Time:/i.test(item))?.replace(/^Total Time:\s*/i, '') || recipe.metadata?.[0]?.replace(/^Active Time:\s*/i, '') || 'Time not listed',
  ingredients: [...recipe.ingredients],
  steps: [...recipe.directions],
})));
const FEATURED_RECIPES = [
  {id:'mobile-featured-chickpea-bowl',category:'Featured',title:'Mediterranean Chickpea Bowl',description:'Chickpeas, greens, cucumber, tomato and lemon-olive oil dressing.',time:'15 min',ingredients:['1/2 cup chickpeas','1 cup spinach','1/2 cup cucumber and tomatoes','2 tsp olive oil','Lemon juice, herbs'],steps:['Rinse and drain chickpeas.','Chop vegetables and layer over greens.','Whisk oil, lemon and herbs; toss and serve.']},
  {id:'mobile-featured-lemon-salmon',category:'Featured',title:'Lemon Herb Salmon',description:'Roasted salmon with lemon, parsley and a simple side salad.',time:'25 min',ingredients:['1 salmon fillet (about 150 g)','1 tsp olive oil','Lemon, parsley, garlic','Mixed greens'],steps:['Heat oven to 400°F / 205°C.','Brush salmon with oil, lemon and herbs.','Bake until salmon reaches 145°F / 63°C internally; serve with greens.']},
  {id:'mobile-featured-yogurt-bowl',category:'Featured',title:'Greek Yogurt Breakfast Bowl',description:'Plain yogurt with berries, oats and cinnamon.',time:'5 min',ingredients:['170 g plain Greek yogurt','1/2 cup berries','2 tbsp rolled oats','Cinnamon'],steps:['Add yogurt to a bowl.','Top with berries, oats and cinnamon.','Serve immediately.']},
];
const SOULFUEL_RECIPES = [...FEATURED_RECIPES, ...MEDITERRANEAN_RECIPES];
const SOULFUEL_RECIPE_CATEGORIES = ['All','Breakfast','Lunch','Dinner','Snacks','Dessert','Drinks','Featured'];
function recipeGroup(category) {
  const label = category.toLowerCase();
  if (label === 'snack' || label === 'snacks') return 'snacks';
  if (label === 'desserts') return 'dessert';
  if (['drink','drinks','alcoholic drink','alcoholic drinks'].includes(label)) return 'drinks';
  return label;
}
function filterSoulFuelRecipes(search, category, recipes = SOULFUEL_RECIPES) {
  const query = search.trim().toLocaleLowerCase();
  return recipes.filter(recipe => (category === 'All' || recipeGroup(recipe.category) === recipeGroup(category)) && (!query || `${recipe.title} ${recipe.description} ${recipe.ingredients.join(' ')}`.toLocaleLowerCase().includes(query)));
}
module.exports = {APPROVED_MEDITERRANEAN_RECIPE_COUNT:75, MEDITERRANEAN_RECIPES, FEATURED_RECIPES, SOULFUEL_RECIPES, SOULFUEL_RECIPE_CATEGORIES, filterSoulFuelRecipes};
