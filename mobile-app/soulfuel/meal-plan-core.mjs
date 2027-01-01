export const mealLabels = {
  breakfast:'Breakfast', lunch:'Lunch', dinner:'Dinner', snack:'Snack',
  drink:'Regular drink', 'alcoholic drink':'Alcoholic drink',
};
export const mainMeals = ['breakfast', 'lunch', 'dinner'];
export const macroFields = ['caloriesKcal', 'proteinG', 'carbohydratesG', 'fatG'];
const shares = {breakfast:.28,lunch:.33,dinner:.39,snack:.10,drink:.04,'alcoholic drink':.08};
const mealPortions = [.5, .75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
const groups = {
  dairy: ['milk', 'butter', 'cream', 'cheese', 'yogurt', 'whey', 'ghee', 'casein'],
  nuts: ['nut', 'almond', 'walnut', 'pecan', 'cashew', 'hazelnut', 'pistachio', 'macadamia', 'peanut', 'pine nut'],
  shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'mussel', 'clam', 'oyster', 'scallop', 'crayfish'],
};
const emptyMacros = [0,0,0,0];
const addMacros = (first, second) => first.map((value, index) => value + second[index]);
const withinLimits = (totals, limits) => totals.every((value, index) => value <= limits[index] + 1e-8);

function words(value) {
  return String(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function singular(word) {
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (/(?:atoes|oes|ches|xes|shes)$/.test(word)) return word.slice(0, -2);
  return word.length > 3 && /[^suia]s$/.test(word) ? word.slice(0, -1) : word;
}

function ingredientNames(ingredients) {
  return ingredients.map(item => ' ' + words(typeof item === 'string' ? item : item.name).map(singular).join(' ') + ' ');
}

function containsIngredient(names, term) {
  const key = words(term).join(' ');
  const options = Object.hasOwn(groups,key) ? groups[key] : [key];
  return options.some(option => {
    const match = words(option).map(singular).join(' ');
    return match && names.some(name => name.includes(' ' + match + ' '));
  });
}

function preferenceItems(value) {
  return [...new Set(String(value ?? '').split(/[,\n]+/).map(item => item.trim().toLowerCase()).filter(item => words(item).length))];
}

export function prepareMealOptions(cards, {include = '', exclude = '', selectedMeals = mainMeals} = {}) {
  const meals = Object.keys(mealLabels).filter(meal => selectedMeals.includes(meal));
  if (!meals.length) throw Error('Choose at least one meal, snack or drink.');
  const wanted = preferenceItems(include);
  const avoided = preferenceItems(exclude);
  if (wanted.length > 7) throw Error('Enter up to seven ingredients to include in the plan.');
  const slots = Object.fromEntries(meals.map(meal => [meal,[]]));
  const seen = new Set();
  for (const card of cards) {
    const recipe = card.recipe;
    const category = recipe?.category?.toLowerCase();
    if (!meals.includes(category) || !recipe.title || !recipe.ingredients?.length || !recipe.steps?.length ||
      !Number.isFinite(recipe.servings) || recipe.servings < 1) continue;
    const perServing = macroFields.map(field => recipe.perServing?.[field]);
    if ((category !== 'drink' && perServing[0] <= 0) || perServing.some(value => !Number.isFinite(value) || value < 0)) continue;
    const names = ingredientNames(recipe.ingredients);
    if (avoided.some(item => containsIngredient(names, item))) continue;
    const key = category + ':' + words(recipe.title).join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    const mask = wanted.reduce((result, item, index) => result | (containsIngredient(names, item) ? (1 << index) : 0), 0);
    slots[category].push({...recipe, id:card.id ?? key, mask, perServing, category});
  }
  const missingMeal = meals.find(meal => !slots[meal].length);
  if (missingMeal) throw Error('No ' + mealLabels[missingMeal].toLowerCase() + ' recipes match those preferences. Try changing an exclusion.');
  const missing = wanted.filter((_, index) => !meals.some(meal => slots[meal].some(recipe => recipe.mask & (1 << index))));
  if (missing.length) throw Error('No eligible recipe includes ' + missing.join(', ') + '. Try a different ingredient or change an exclusion.');
  return {slots, meals, wanted, avoided};
}

function macroDistance(values, target, scale, tolerances) {
  let distance = 0;
  for (let index = 0; index < target.length; index++) {
    const error = (values[index] - target[index] * scale) / tolerances[index];
    distance += error * error;
  }
  return distance;
}

function portionOptions(recipe) {
  const portions = recipe.category === 'alcoholic drink' ? [1] :
    recipe.category === 'drink' ? [.5,1,1.5] : mealPortions;
  return portions.map(portion => ({recipe, portion, macros:recipe.perServing.map(value => value * portion)}));
}

function makePortions(recipes, target, share, tolerances) {
  const rank = recipes.map(recipe => {
    const options = portionOptions(recipe);
    const score = Math.min(...options.map(option => macroDistance(option.macros, target, share, tolerances)));
    return {recipe, options, score};
  }).sort((a, b) => a.score - b.score);
  const selected = new Set(rank.slice(0, 24));
  const masks = new Set();
  for (const entry of rank) {
    if (masks.has(entry.recipe.mask)) continue;
    masks.add(entry.recipe.mask);
    selected.add(entry);
  }
  return [...selected].flatMap(entry => entry.options);
}

const within = (total,target,tolerance) => total.every((value,index) => Math.abs(value-target[index]) <= tolerance[index]);
const sortRank = (a,b) => Number(b.withinTarget) - Number(a.withinTarget) || a.score - b.score;

function keepOptions(options, final, tolerances) {
  const unique = new Set();
  const selected = [];
  for (const option of options.sort(sortRank)) {
    const key = final ? JSON.stringify(option.entries.map(entry => entry.recipe.id)) :
      JSON.stringify(option.totals.map((value,index) => Math.round(value / (tolerances[index] * .42))));
    if (unique.has(key)) continue;
    unique.add(key);
    selected.push(option);
    if (selected.length === 72) break;
  }
  return selected;
}

function dayOptions(optionSets, targets, tolerances, mealShares, limits) {
  if (!optionSets.length) return [{entries:[],totals:emptyMacros,mask:0,score:0,withinTarget:true}];
  let frontier = [{entries:[],totals:emptyMacros,mask:0}];
  let progress = 0;
  for (const [step, options] of optionSets.entries()) {
    const final = step === optionSets.length-1;
    progress += mealShares[step];
    const buckets = new Map();
    for (const prior of frontier) {
      for (const entry of options) {
        const totals = addMacros(prior.totals,entry.macros);
        if (!withinLimits(totals,limits)) continue;
        const score = macroDistance(totals,targets,final ? 1 : progress,tolerances);
        const mask = prior.mask | entry.recipe.mask;
        const bucket = buckets.get(mask) ?? [];
        const candidate = {entries:[...prior.entries,entry],totals,score,mask,
          withinTarget:final && within(totals,targets,tolerances)};
        bucket.push(candidate);
        buckets.set(mask,bucket.length === 288 ? keepOptions(bucket,final,tolerances) : bucket);
      }
    }
    frontier = [...buckets.values()].flatMap(bucket => keepOptions(bucket,final,tolerances));
  }
  return frontier;
}

function matchCounts(days, required) {
  const counts = Array.from({length:days.length+1},()=>Array(required+1).fill(-Infinity));
  counts[days.length][0] = 0;
  for (let index = days.length-1; index >= 0; index--) {
    const masks = new Map();
    for (const option of days[index].options) {
      masks.set(option.mask,Math.max(masks.get(option.mask) ?? 0,Number(option.withinTarget)));
    }
    counts[index] = counts[index].map((_,remaining)=>Math.max(
      ...[...masks].map(([covered,matched])=>matched + counts[index+1][remaining & ~covered]),
    ));
  }
  return counts;
}

const dailyAverage = days => emptyMacros.map((_,index) => days.reduce((sum,day)=>sum+day.totals[index],0)/days.length);

function weeklyCounts(length, {mealCounts, selectedMeals = mainMeals}) {
  return Object.fromEntries(Object.keys(mealLabels).map(meal => {
    const count = mealCounts ? mealCounts[meal] ?? 0 : selectedMeals.includes(meal) ? length : 0;
    if (!Number.isInteger(count) || count < 0 || count > length) throw Error('Each meal count must be between zero and the number of days.');
    return [meal,count];
  }));
}

export function resizeMealCounts(counts, currentDays, nextDays) {
  return Object.fromEntries(Object.entries(counts).map(([meal,count])=>[
    meal,count === currentDays ? nextDays : Math.min(count,nextDays),
  ]));
}

function scheduleMeals(meals,counts,length) {
  const days = Array.from({length},()=>({meals:[],load:0}));
  for (const meal of meals) {
    const count = counts[meal];
    const order = days.map((day,index)=>({day,index,preferred:
      Math.ceil((index+1)*count/length)>Math.ceil(index*count/length)}));
    order.sort((a,b)=>a.day.load-b.day.load || Number(b.preferred)-Number(a.preferred) || a.index-b.index);
    for (const {day} of order.slice(0,count)) {
      day.meals.push(meal);
      day.load += shares[meal];
    }
  }
  return days.map(day=>day.meals);
}

export function buildWeek(cards, goals, preferences = {}) {
  const requestedTargets = macroFields.map(field => goals[field]);
  if (requestedTargets.some((value,index) => !Number.isFinite(value) || value < 0 || value > (index === 0 ? 12000 : 1000)) ||
      requestedTargets[0] <= 0) throw Error('Enter calorie, protein, carbohydrate and fat targets to build a plan.');
  const length = preferences.days ?? 7;
  if (!Number.isInteger(length) || length < 1 || length > 7) throw Error('Choose one to seven days.');
  const mealCounts = weeklyCounts(length,preferences);
  const selectedMeals = Object.keys(mealCounts).filter(meal=>mealCounts[meal]>0);
  const {slots, meals, wanted, avoided} = prepareMealOptions(cards,{...preferences,selectedMeals});
  const bySchedule = new Map();
  const schedule = scheduleMeals(meals,mealCounts,length).map(active=>{
    const key = active.join(',');
    if (!bySchedule.has(key)) {
      const selectedShare = active.reduce((sum,meal)=>sum+shares[meal],0);
      const fullShare = 1 + active.filter(meal=>!mainMeals.includes(meal)).reduce((sum,meal)=>sum+shares[meal],0);
      const plannedShare = Math.min(1,selectedShare/fullShare);
      const targets = requestedTargets.map(value=>value*plannedShare);
      const tolerances = targets.map((value,macro)=>Math.max(value*.075,[85,8,10,5][macro]*plannedShare));
      const goalShares = active.map(meal=>shares[meal]/selectedShare);
      const portioned = active.map((meal,slot)=>{
        const eligible = slots[meal].filter(recipe=>withinLimits(portionOptions(recipe)[0].macros,requestedTargets));
        return makePortions(eligible,targets,goalShares[slot],tolerances).filter(entry=>withinLimits(entry.macros,requestedTargets));
      });
      bySchedule.set(key,{targets,tolerances,plannedShare,options:dayOptions(portioned,targets,tolerances,goalShares,requestedTargets)});
    }
    return bySchedule.get(key);
  });
  if (schedule.some(day=>!day.options.length)) {
    throw Error('SoulFuel couldn’t fit all the selected meals within your daily goals. Choose fewer meals or review your targets.');
  }
  const required = (1 << wanted.length)-1;
  const counts = matchCounts(schedule,required);
  if (!Number.isFinite(counts[0][required])) {
    throw Error('SoulFuel couldn’t include all of those ingredients within your daily goals. Try adding a day or choosing fewer required ingredients.');
  }
  const days = [];
  const usage = new Map();
  let remaining = required;
  for (let offset=0;offset<length;offset++) {
    const {options,targets,tolerances,plannedShare} = schedule[offset];
    let best, bestRank=Infinity;
    for (const option of options) {
      const future = counts[offset+1][remaining & ~option.mask];
      if (future + Number(option.withinTarget) !== counts[offset][remaining]) continue;
      const repeats = option.entries.reduce((sum,entry)=>sum+(usage.get(entry.recipe.id) ?? 0),0);
      const rank = option.score + repeats * 1.3;
      if (rank < bestRank) {best=option;bestRank=rank;}
    }
    days.push({...best,targets,tolerances,plannedShare});
    remaining &= ~best.mask;
    for (const entry of best.entries) usage.set(entry.recipe.id,(usage.get(entry.recipe.id) ?? 0)+1);
  }
  return {days,average:dailyAverage(days),requestedTargets,mealCounts,wanted,avoided,required,slots};
}

export function mealReplacements(plan,dayIndex,entryIndex) {
  const day = plan.days[dayIndex];
  const current = day?.entries[entryIndex];
  if (!current) return [];
  const otherMeals = day.entries.filter((_,index)=>index!==entryIndex);
  const partial = otherMeals.reduce((sum,entry)=>addMacros(sum,entry.macros),emptyMacros);
  const covered = plan.days.reduce((mask,entry,index)=>mask | (index===dayIndex ?
    otherMeals.reduce((sum,item)=>sum|item.recipe.mask,0) : entry.mask),0);
  const needed = plan.required & ~covered;
  const replacements = [];
  for (const recipe of plan.slots[current.recipe.category]) {
    if (recipe.id===current.recipe.id || (recipe.mask & needed)!==needed) continue;
    const choices = portionOptions(recipe).map(entry=>{
      const totals = addMacros(partial,entry.macros);
      return {entry,totals,mask:otherMeals.reduce((mask,item)=>mask | item.recipe.mask,recipe.mask),
        score:macroDistance(totals,day.targets,1,day.tolerances),withinTarget:within(totals,day.targets,day.tolerances)};
    }).filter(choice=>withinLimits(choice.totals,plan.requestedTargets));
    if (choices.length) replacements.push(choices.sort(sortRank)[0]);
  }
  const usage = plan.days.reduce((counts,day)=>{
    for (const entry of day.entries) counts.set(entry.recipe.id,(counts.get(entry.recipe.id) ?? 0)+1);
    return counts;
  },new Map());
  return replacements.sort((a,b)=>Number(b.withinTarget)-Number(a.withinTarget) ||
    a.score-b.score + .6*((usage.get(a.entry.recipe.id) ?? 0)-(usage.get(b.entry.recipe.id) ?? 0)));
}

export function replacePlannedMeal(plan,dayIndex,entryIndex,recipeId) {
  const replacement = mealReplacements(plan,dayIndex,entryIndex).find(option=>option.entry.recipe.id===recipeId);
  if (!replacement) throw Error('This choice doesn’t fit your daily goals or ingredient preferences.');
  const days = plan.days.map((day,index)=>index===dayIndex ? {
    ...day,...replacement,entries:day.entries.map((entry,slot)=>slot===entryIndex ? replacement.entry : entry),
  } : day);
  return {...plan,days,average:dailyAverage(days)};
}

const fractions = {'¼':'1/4','½':'1/2','¾':'3/4','⅓':'1/3','⅔':'2/3','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'};
const unitPattern = /^(tablespoons?|tbsp\.?|teaspoons?|tsp\.?|cups?|fluid ounces?|fl\.?\s*oz\.?|ounces?|oz\.?|pounds?|lbs?\.?|grams?|kilograms?|milliliters?|liters?|kg|ml|g|l)(?:\s+|$)/i;
const unitAliases = {tablespoon:'tbsp',teaspoon:'tsp',ounce:'oz',pound:'lb',gram:'g',kilogram:'kg',milliliter:'mL',liter:'L',ml:'mL',l:'L',lb:'lb',cup:'cup',oz:'oz',g:'g',kg:'kg',tbsp:'tbsp',tsp:'tsp','fluid ounce':'fl oz',package:'pack',tin:'can',each:'',whole:'',count:''};
const packages = {bag:'bags',bottle:'bottles',box:'boxes',bunch:'bunches',can:'cans',carton:'cartons',container:'containers',jar:'jars',loaf:'loaves',pack:'packs',tub:'tubs'};
const packagePattern = /^(?:\((\d+(?:\.\d+)?)[\s-]*([a-z]+(?:\s+ounces?)?)\)|(\d+(?:\.\d+)?)[\s-]*([a-z]+(?:\s+ounces?)?))\s+(cans?|tins?|packs?|packages?|jars?|bags?|containers?|bottles?|boxes|box|cartons?|tubs?)\s+/i;
const ingredientSize = /^\(?\d+(?:\s*(?:to|[-–])\s*\d+)?[\s-]+(?:inch(?:es)?|oz\.?|ounces?)\)?\s+/i;
const countedUnit = /^(?:(?:thin|thick|small|medium|large)\s+)*(slices?|pieces?|cloves?|bulbs?|sprigs?|stalks?|cans?|tins?|packs?|packages?|jars?|bags?|containers?|bottles?|boxes|box|cartons?|tubs?|loaves|loaf|bunches|bunch)\s+(?:of\s+)?/i;

function amountAtStart(value) {
  const text = value.trim().replace(/[¼½¾⅓⅔⅛⅜⅝⅞]/g, fraction => ' ' + fractions[fraction]).trim();
  const m = /^(?:(\d+)\s+)?(\d+)\/(\d+)(?=\s|$)|^(\d+(?:\.\d+)?|\.\d+)(?=\s|$|(?:kg|mL|g|oz|lb)\b)/i.exec(text);
  if (!m || (m[3] && +m[3] === 0)) return null;
  const rest = text.slice(m[0].length).trim();
  if (/^(?:[-–—]|to\s)/i.test(rest)) return null;
  return {amount:m[4] ? Number(m[4]) : Number(m[1] || 0) + Number(m[2]) / Number(m[3]), rest};
}

function normalizeUnit(unit) {
  const key = unit.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g,' ');
  if (key === 'floz' || key === 'fl oz') return 'fl oz';
  if (key === 'loaves') return 'loaf';
  const base = singular(key);
  if (key === 'lbs') return 'lb';
  return unitValue(unitAliases,base) ?? (Object.hasOwn(packages,base) || /^(?:piece|slice|clove|bulb|sprig|stalk)$/.test(base) ? base : unit.trim());
}

function shoppingIngredient(item) {
  const optional = item?.excludedFromNutrition === true;
  const printed = typeof item === 'string' ? item : `${item.quantity || ''} ${item.name}`.trim();
  const amount = amountAtStart(printed);
  const pack = amount && packagePattern.exec(amount.rest);
  if (!pack && typeof item !== 'string' && Number.isFinite(item.amount) && item.amount > 0 && item.unit) {
    return {name:item.name, amount:item.amount, unit:normalizeUnit(item.unit), optional};
  }
  if (!amount) return {name:printed, amount:null, unit:'', optional, unscaled:/^\d/.test(printed)};
  const knownUnit = unitPattern.exec(amount.rest);
  const sizedCount = !knownUnit && !pack && ingredientSize.exec(amount.rest);
  const remaining = sizedCount ? amount.rest.slice(sizedCount[0].length) : amount.rest;
  const count = !knownUnit && !pack && countedUnit.exec(remaining);
  const raw = remaining.slice(knownUnit?.[0].length ?? pack?.[0].length ?? count?.[0].length ?? 0);
  const name = raw.replace(/^\(about [^()]+\)\s*/i,'').replace(/,\s*(?:divided|chopped|sliced|diced|rinsed|drained).*$/i, '').trim();
  if (!name || /^(\(|to\s)/.test(name)) return {name:printed, amount:null, unit:'', optional, unscaled:true};
  const unit = pack ? `${normalizeUnit(pack[5])} (${pack[1] ?? pack[3]} ${normalizeUnit(pack[2] ?? pack[4])})` :
    normalizeUnit(knownUnit?.[1] ?? count?.[1] ?? '');
  return {name, amount:amount.amount, unit, optional};
}

export function groceryList(days) {
  const items = new Map();
  for (const day of days) for (const entry of day.entries) {
    const scale = entry.portion / entry.recipe.servings;
    for (const item of entry.recipe.ingredients) {
      const grocery = shoppingIngredient(item);
      if (grocery.amount === 0 || (grocery.amount === null && /^FOR [A-Z\s()\d]+$/.test(grocery.name))) continue;
      const key = groceryKey(grocery);
      const prior = items.get(key);
      const amount = grocery.amount === null ? null : (prior?.amount ?? 0) + grocery.amount * scale;
      items.set(key, {...grocery, amount});
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function formatGroceryItem(item) {
  const quantity = item.amount === null ? '' : new Intl.NumberFormat(undefined, {maximumFractionDigits:3}).format(item.amount);
  const unit = item.amount > 1 ? packages[item.unit] ?? (/^(?:slice|clove|piece|sprig|stalk)$/.test(item.unit) ? item.unit+'s' : item.unit) : item.unit;
  return [quantity, unit, item.name, item.optional ? '(optional)' : '', item.unscaled ? '(check quantity)' : ''].filter(Boolean).join(' ');
}

function groceryKey({name,unit,amount,optional}) {
  return JSON.stringify([words(name).map(singular).join(' '),unit,amount === null,optional]);
}

const cupConversions = {tsp:1/48, tbsp:1/16, cup:1, 'fl oz':1/8, mL:1/236.588, L:1000/236.588};
const gramConversions = {g:1, kg:1000, oz:28.3495, lb:453.592};
const weightSteps = {g:10, kg:.05, oz:1, lb:.25};
const volumeSteps = {tsp:.25, tbsp:.25, cup:.25, 'fl oz':1, mL:10, L:.1};
const unitValue = (conversions,unit)=>Object.hasOwn(conversions,unit) ? conversions[unit] : undefined;

// Approximate package capacities for the store list. Recipe measurements are kept separately.
const retailPacks = [
  {name:/\bpita(?: bread| pockets?)?$/, unit:'pack', pieces:6},
  {name:/\b(?:tortilla|wrap|bagel|english muffin|sandwich thin|burger bun|hot dog bun)s?$/, unit:'pack', pieces:6},
  {name:/\bgluten[- ]free\b.*\bbread$/, unit:'loaf', pieces:12},
  {name:/^(?:(?:sliced|sandwich|white|wheat|whole[- ](?:wheat|grain)|multigrain|rye|sourdough|country|sprouted|oat) )*bread$/, unit:'loaf', pieces:16},
  {name:/^egg$/, unit:'carton', pieces:12},
  {name:/^(?:fresh )?(?:blueberries|raspberries|blackberries|strawberries|mixed berries)$/, unit:'container', cups:1, grams:140},
  {name:/^frozen\b.*\b(?:berries|blueberries|raspberries|blackberries|strawberries|peas|corn|kale|spinach)$/, unit:'bag', cups:2, grams:300},
  {name:/^(?:organic )?baby spinach$/, unit:'bag', cups:4.5, grams:5*gramConversions.oz},
  {name:/^(?:fresh )?(?:arugula|salad greens|spring mix)$/, unit:'bag', cups:3, grams:140},
  {name:/^(?:fresh )?(?:basil|chives|cilantro|dill|mint|parsley|rosemary|thyme)$/, unit:'bunch', pieces:8, cups:.5, grams:20},
  {name:/\byogurt$/, unit:'tub', cups:2, grams:450},
  {name:/\b(?:feta|ricotta|cottage|cream) cheese$/, unit:'tub', cups:1, grams:225},
  {name:/^grated\b.*\b(?:parmesan|pecorino)(?: cheese)?$/, unit:'tub', cups:1, grams:85},
  {name:/^(?:(?:skim|whole|low[- ]fat|reduced[- ]fat|nonfat|[012]%|unsweetened|almond|oat|soy|lactose[- ]free) )*milk$/, unit:'carton', cups:4, grams:950},
  {name:/\b(?:broth|stock|half-and-half|kefir)$/, unit:'carton', cups:4, grams:950},
  {name:/\b(?:olive|canola|avocado|vegetable|sesame) oil$|\bvinegar$|\b(?:soy|worcestershire|hot) sauce$|\b(?:maple syrup|vinaigrette)$/, unit:'bottle', cups:1},
  {name:/\b(?:club soda|sparkling water|wine)$/, unit:'bottle', cups:3, grams:740},
  {name:/\b(?:vanilla|almond) extract$/, unit:'bottle', cups:.25},
  {name:/\b(?:mayonnaise|salsa|tahini|applesauce|sun-dried tomatoes in oil)$/, unit:'jar', cups:1.5},
  {name:/\b(?:marinara|pasta) sauce$/, unit:'jar', cups:2.5},
  {name:/\bmustard$/, unit:'jar', cups:.5},
  {name:/^(?:dried |ground |crushed |kosher |sea |black )?(?:salt|pepper|red pepper|oregano|dill|chives|thyme|cumin|paprika|cinnamon|coriander|ginger|turmeric|chili powder|garlic powder|onion powder)$|\bseasoning$/, unit:'jar', cups:1/8},
  {name:/^baking (?:soda|powder)$/, unit:'box', cups:.75},
  {name:/^canned\b.*\b(?:beans|chickpeas)$/, unit:'can', cups:1.5},
  {name:/^shredded .*\b(?:cheese|cheddar|mozzarella)$/, unit:'bag', cups:2, grams:225},
  {name:/^(?:(?:rolled|quick|steel[- ]cut|old[- ]fashioned) )?oats$|^(?:(?:white|brown|long[- ]grain|basmati|jasmine) )?rice$|\b(?:muesli|granulated sugar)$/, unit:'bag', cups:6, grams:500},
  {name:/^(?:(?:dried|whole[- ]wheat|whole[- ]grain|gluten[- ]free) )*(?:pasta|orzo|spaghetti|penne|fusilli|macaroni)$/, unit:'box', cups:3, grams:340},
  {name:/^(?:(?:all[- ]purpose|whole[- ]wheat|bread|self[- ]rising) )?flour$/, unit:'bag', cups:8, grams:900},
  {name:/\bflour$/, unit:'bag', cups:3, grams:400},
];

function retailName(name) {
  return name.replace(/\s+/g,' ').trim()
    .replace(/^pinch(?:es)? of\s+/i,'')
    .replace(/,\s*(?:any color|coarsely|lightly|thinly|finely|toasted|warmed|mashed|halved|beaten|cubed|grated|minced|peeled|cut|seeded|for garnish|(?:to|for) drizzl).*$/i,'')
    .replace(/,\s*\d+(?:[/.]\d+)?[-\s]*inch(?:es)?\s+thick.*$/i,'')
    .replace(/\s+(?:to taste|for garnish|plus more.*)$/i,'')
    .replace(/\s+\((?:see tips?|about [^)]+)\).*$/i,'')
    .replace(/^(?:(?:thinly|finely|coarsely)\s+)?(?:chopped|diced|minced|sliced)\s+(?=onions?\b|bell peppers?\b|scallions?\b|garlic\b|fresh\b)/i,'')
    .replace(/^(?:finely\s+)?crumbled\s+(?=feta\b)/i,'')
    .replace(/[,;]\s*$/,'');
}

function looseProduceName(name) {
  const produce = name.replace(/\s+\((?:about |\d|[¼½¾⅓⅔])[^)]*\)$/i,'')
    .replace(/,\s*(?:scrubbed|washed|trimmed|stemmed|torn|roughly|loosely packed|chopped|diced|cubed|sliced|peeled)\b.*$/i,'')
    .replace(/^(?:(?:packed|loosely|lightly|roughly|coarsely|finely|fresh|raw|small|medium|large|chopped|diced|grated|cubed|sliced|peeled)\s+)+/i,'');
  if (/^(?:organic )?(?:baby )?spinach(?: leaves)?$/i.test(produce)) {
    return /^organic\b/i.test(produce) ? 'organic baby spinach' : 'baby spinach';
  }
  if (/^frozen (?:chopped |leaf )?spinach$/i.test(produce)) return 'frozen spinach';
  if (/^(?:organic )?sweet potato(?:es|s)?$/i.test(produce)) {
    return /^organic\b/i.test(produce) ? 'organic sweet potato' : 'sweet potato';
  }
  return name;
}

const fridgePreparation = new Set([
  'boneless','chopped','coarsely','crushed','cubed','diced','finely','fresh','freshly','grated','large',
  'medium','minced','peeled','raw','roughly','shaved','shredded','skinless','sliced','small','trimmed',
]);
const fridgeAliases = new Map([
  ['capsicum','bell pepper'],['courgette','zucchini'],['feta','feta cheese'],
  ['chickpeas','chickpea'],['garbanzo bean','chickpea'],
  ['canned chickpeas','canned chickpea'],['canned garbanzo bean','canned chickpea'],
  ['green onion','scallion'],['spring onion','scallion'],['rocket','arugula'],
  ['beef mince','ground beef'],['chicken mince','ground chicken'],
  ['parmesan','parmesan cheese'],['cheddar','cheddar cheese'],['mozzarella','mozzarella cheese'],
  ['rib eye','ribeye steak'],['ribeye','ribeye steak'],['rib eye steak','ribeye steak'],
  ['sirloin','sirloin steak'],['mayo','mayonnaise'],
  ['rice paper sheet','rice paper'],['spring roll wrapper','rice paper'],
  ['potatoes','potato'],['pitas','pita'],['tortillas','tortilla'],
  ['ground pepper','black pepper'],['ground black pepper','black pepper'],
]);
const steakCuts = /^(?:beef steak|(?:top |bottom )?sirloin(?: steak)?|ribeye steak|(?:flank|skirt|strip|new york strip|t bone|porterhouse|flat iron) steak|filet mignon)$/;
const fridgeTypes = [
  ['beef', steakCuts],
  ['beef', /^(?:steak|ground beef|beef (?:chuck(?: roast)?|roast|brisket|tenderloin|short rib|stew meat))$/],
  ['steak', steakCuts],
  ['chicken', /^(?:ground chicken|(?:(?:pre )?cooked |rotisserie |bone in skin on )?chicken (?:breast|cutlet|drumstick|leg|thigh|tenderloin|wing))$/],
  ['chicken breast', /^(?:(?:pre )?cooked |rotisserie )chicken breast$/],
  ['turkey', /^(?:ground turkey|turkey (?:breast|cutlet|thigh|tenderloin))$/],
  ['pork', /^(?:ground pork|pork (?:chop|loin|shoulder|tenderloin))$/],
  ['bell pepper', /^(?:red|yellow|orange|green) bell pepper$/],
  ['onion', /^(?:red|white|yellow|sweet|vidalia) onion$/],
  ['tomato', /^(?:beefsteak|cherry|grape|heirloom|plum|roma) tomato$/],
  ['egg', /^(?:egg white|egg yolk|hard boiled egg)$/],
  ['cheese', /^(?:(?:light|part skim|reduced fat|sharp) )?(?:cheddar cheese|cottage cheese|cream cheese|feta cheese|goat s cheese|gruyere cheese|mozzarella cheese|parmesan cheese|ricotta cheese|swiss cheese|pecorino romano)$/],
  ['feta cheese', /^(?:low fat|reduced fat|fat free) feta cheese$/],
  ['cottage cheese', /^(?:small curd |no salt added |low fat |fat free |nonfat )+cottage cheese$/],
  ['yogurt', /^(?:(?:fat free|greek|low fat|nonfat|plain|strained|unsweetened|vanilla|whole milk) )+yogurt$/],
  ['greek yogurt', /^(?:(?:fat free|low fat|nonfat|plain|unsweetened|vanilla|whole milk) )+greek yogurt$/],
  ['milk', /^(?:(?:whole|skim|skimmed|evaporated|nonfat|low fat|reduced fat) )milk$/],
  ['rice', /^(?:(?:basmati|brown|jasmine|long grain|white|wild) )+rice$/],
  ['pasta', /^(?:(?:dry|protein|whole wheat|whole grain|gluten free) )*(?:bowtie|ditalini|farfalle|fusilli|linguine|macaroni|orzo|penne|radiatori|rigatoni|spaghetti)(?: pasta)?$/],
  ['tortellini', /^(?:cheese|meat|spinach) tortellini$/],
  ['flour', /^(?:all purpose|bread|cake|self rising|unbleached|whole wheat) flour$/],
  ['oat', /^(?:rolled|quick|steel cut|old fashioned) oat$/],
  ['chickpea', /^(?:(?:cooked|dried|no salt added) )+chickpea$/],
  ['lemon', /^lemon (?:juice|zest|zest and juice)$/],
  ['lime', /^lime (?:juice|zest|zest and juice)$/],
  ['salmon', /^salmon (?:fillet|steak)$/],
  ['tuna', /^(?:(?:canned|no salt added|water packed|albacore) )*tuna(?: in water| steak)$/],
  ['salad mix', /^.+ salad mix$/],
];
const pantryBasics = /^(?:water|(?:(?:kosher|sea|fine) )?salt|black pepper|(?:extra virgin )?olive oil|cooking spray)$/;
const commaPreparation = 'raw|cooked|uncooked|dry|chilled|fried|frozen|thawed|melted|softened|grated|shaved|diced|quartered|freshly|rinsed|drained|undrained|washed|trimmed|peeled|shredded|squeezed|stemmed|stem and florets|torn|patted dry|skin removed|casings removed|large|medium|small|for|to taste|if needed|optional|fresh or frozen|at room temperature|plus|preferably|such as';
const prepSuffix = new RegExp(',\\s*(?:'+commaPreparation+'|\\d+(?:\\.\\d+)?%)(?=\\W|$).*$', 'i');
const fridgeInputSeparator = new RegExp(',(?!\\s*(?:'+commaPreparation+'|skin[- ]on|water[- ]packed|\\d+(?:\\.\\d+)?%)(?=\\W|$))','i');
const simpleProduce = /^(?:apples?|bananas?|carrots?|cilantro|cucumbers?|garlic|herbs|lemons?(?: juice)?|limes?(?: juice)?|parsley|tomato(?:es)?|zucchini)$/i;
const optionModifier = /^(?:red|yellow|orange|green|white|plain|greek|skimmed?|flank|skirt)$/i;
const pepperColor = '(?:red|orange|yellow|green)';
const mixedBellPeppers = new RegExp('\\b'+pepperColor+'(?:,\\s*'+pepperColor+')+\\s+(?:and/or|and|or)\\s+'+pepperColor+
  '\\s+(?:bell peppers?|capsicums?(?:\\s*\\(bell peppers?\\))?)','gi');

function namedBellPeppers(value) {
  return value.replace(mixedBellPeppers,'bell peppers');
}

function fridgeIngredientName(item) {
  const parsed = shoppingIngredient(item);
  const sourceName = typeof item === 'string' ? parsed.name : item.name;
  const plainName = namedBellPeppers(sourceName).replace(/\s+\((?:\d|[¼½¾⅓⅔]|about\b|from\b|see\b|optional\b|cooked from scratch\b)[^()]*\)/gi,'')
    .replace(prepSuffix,'').replace(/\s+(?:optional|for garnish|if needed)$/i,'')
    .replace(/^fresh or frozen /i,'').trim();
  const ingredient = looseProduceName(retailName(plainName));
  const canned = packageMeasure(parsed.unit)?.kind === 'can' && !/^canned\b/i.test(ingredient);
  return canned ? 'canned '+ingredient : ingredient;
}

function fridgeKey(name) {
  const normalized = name.replace(/^\d+(?:\.\d+)?%\s*/,'')
    .replace(/^(?:(?:small|medium|large)\s+)?(?:crown|head)\s+(?:of\s+)?(?=broccoli\b|cauliflower\b|cabbage\b)/i,'')
    .replace(/\b(?:bone[- ]in|skin[- ]on),?\s*/gi,'')
    .replace(/\bminced (beef|chicken|turkey|pork)\b/i,'ground $1')
    .replace(/\b(?:extra )?lean (?=ground|chicken mince|beef mince)/i,'')
    .replace(/\b(?:red, yellow and green )?capsicum\s*\(bell peppers?\)/i,'bell pepper')
    .replace(/\byoghurt\b/i,'yogurt');
  const key = words(normalized).map(singular).filter(word=>!fridgePreparation.has(word)).join(' ');
  return fridgeAliases.get(key) ?? key;
}

function fridgeIngredientGroups(item) {
  const name = fridgeIngredientName(item);
  const optional = typeof item === 'string'
    ? /\b(?:optional|to taste|for garnish)\b/i.test(item)
    : item.excludedFromNutrition === true || /\b(?:optional|for garnish)\b/i.test(item.name);
  const parts = name.split(/,\s+|\s+and\s+/i);
  const groups = parts.length > 1 && parts.every(part=>simpleProduce.test(part)) ? parts : [name];
  return groups.map(label=>{
    const choices = label.split(/\s+(?:and\/)?or\s+/i);
    const last = choices.at(-1);
    const suffix = last.match(/^\w+\s+(.+)$/)?.[1];
    const keys = choices.map(choice=>fridgeKey(suffix && optionModifier.test(choice)
      ? choice+' '+suffix
      : fridgeIngredientName(choice)))
      .filter(key=>/[a-z]/.test(key));
    return {name:label,keys:[...new Set(keys)],optional};
  }).filter(group=>group.keys.length > 0);
}

export function parseFridgeIngredients(value) {
  const ingredients = namedBellPeppers(String(value ?? '')).split(/[;\n]+/).flatMap(line=>{
    if (/,\s*.+\bsalad mix\s*$/i.test(line) && packageMeasure(shoppingIngredient(line).unit)) return [line];
    return line.split(fridgeInputSeparator);
  });
  return [...new Set(ingredients.flatMap(term=>fridgeIngredientGroups(term.trim()).flatMap(group=>group.keys)))];
}

function fridgeIngredientTypes(key) {
  const types = [];
  for (const [generic,pattern] of fridgeTypes) {
    if (key !== generic && pattern.test(key)) types.push(generic);
  }
  const generic = /^(?:canned|frozen) (.+)$/.exec(key)?.[1];
  if (generic) types.push(generic);
  return types;
}

function editDistance(typed, known) {
  let previous = Array.from({length:known.length+1},(_,index)=>index);
  let beforePrevious = previous;
  for (let row=1;row<=typed.length;row++) {
    const next = [row];
    for (let column=1;column<=known.length;column++) {
      const substitution = typed[row-1]===known[column-1] ? 0 : 1;
      next[column] = Math.min(next[column-1]+1, previous[column]+1, previous[column-1]+substitution);
      if (row>1 && column>1 && typed[row-1]===known[column-2] && typed[row-2]===known[column-1]) {
        next[column] = Math.min(next[column],beforePrevious[column-2]+1);
      }
    }
    beforePrevious = previous;
    previous = next;
  }
  return previous[known.length];
}

function correctedFridgeKey(typed, searchable) {
  if (searchable.has(typed)) return null;
  const typedWords = typed.split(' ');
  let best = null, distance = 3, ambiguous = false;
  for (const known of searchable) {
    const knownWords = known.split(' ');
    if (knownWords.length!==typedWords.length) continue;
    const differences = knownWords.map((word,index)=>[typedWords[index],word]).filter(([first,second])=>first!==second);
    if (differences.length!==1) continue;
    const [[first,second]] = differences;
    const length = Math.min(first.length,second.length);
    const limit = length >= 7 ? 2 : length >= 4 ? 1 : 0;
    if (!limit || Math.abs(first.length-second.length)>limit || !/^[a-z]+$/.test(first+second)) continue;
    const score = editDistance(first,second);
    if (score>limit || score>distance) continue;
    if (score===distance) ambiguous = true;
    else {
      best = known;
      distance = score;
      ambiguous = false;
    }
  }
  return ambiguous ? null : best;
}

export function searchFridgeRecipes(cards, ingredients) {
  if (!ingredients.length) return {matches:[],corrections:[]};
  const catalog = [];
  const searchable = new Set();
  const keyTypes = new Map();
  const ids = new Set();
  for (const card of cards) {
    const recipe = card?.recipe;
    if (!card?.id || ids.has(card.id) || typeof recipe?.title !== 'string' || !recipe.title.trim() ||
        !Array.isArray(recipe.ingredients) || !Array.isArray(recipe.steps) || !recipe.steps.some(step=>typeof step==='string'&&step.trim()) ||
        /^alcoholic drinks?$/i.test(recipe.category ?? '')) continue;
    const rows = recipe.searchIngredients ?? recipe.ingredients;
    const groups = new Map();
    for (const row of rows) {
      if (typeof row === 'string' ? /^FOR [A-Z\d\s()]+:?$/.test(row.trim()) : typeof row?.name !== 'string') continue;
      for (const group of fridgeIngredientGroups(row)) {
        const groupKey = [...group.keys].sort().join('|');
        const previous = groups.get(groupKey);
        if (previous && !(previous.optional && !group.optional)) continue;
        groups.set(groupKey,group);
        for (const key of group.keys) {
          if (!keyTypes.has(key)) keyTypes.set(key,fridgeIngredientTypes(key));
          searchable.add(key);
          for (const type of keyTypes.get(key)) searchable.add(type);
        }
      }
    }
    if (!groups.size) continue;
    ids.add(card.id);
    catalog.push({card,groups:[...groups.values()]});
  }

  const available = new Set(ingredients);
  const corrections = ingredients.flatMap(entered=>{
    const suggested = correctedFridgeKey(entered,searchable);
    return suggested ? [{entered,suggested}] : [];
  });
  const corrected = new Set(corrections.map(({suggested})=>suggested));
  const availableTypes = new Set([...available,...corrected].flatMap(fridgeIngredientTypes));
  const matches = [];
  for (const {card,groups} of catalog) {
    const have = [], check = [], needed = [];
    let usedFoods = 0, neededFoods = 0, requiredChecks = 0;
    for (const {name,keys,optional} of groups) {
      const pantry = keys.every(key=>pantryBasics.test(key));
      if (keys.some(key=>available.has(key))) {
        have.push(name);
        if (!pantry) usedFoods++;
      } else if (keys.some(key=>corrected.has(key) || availableTypes.has(key) ||
          keyTypes.get(key).some(type=>available.has(type)||corrected.has(type)))) {
        check.push(name);
        if (!optional) requiredChecks++;
        if (!pantry) usedFoods += .5;
      } else if (!optional) {
        needed.push(name);
        if (!pantry) neededFoods++;
      }
    }
    if (!have.length && !check.length) continue;
    const complete = !needed.length && requiredChecks===0;
    const coverage = usedFoods/(usedFoods+neededFoods+1);
    matches.push({card,have,check,needed,complete,coverage,usedFoods});
  }
  const ranked = matches.sort((a,b)=>Number(b.complete)-Number(a.complete) ||
    b.usedFoods-a.usedFoods || b.coverage-a.coverage || a.needed.length-b.needed.length ||
    a.card.recipe.title.localeCompare(b.card.recipe.title))
    .map(({card,have,check,needed})=>({card,have,check,needed}));
  return {matches:ranked,corrections};
}

export function fridgeRecipeMatches(cards, ingredients) {
  return searchFridgeRecipes(cards,ingredients).matches;
}

function packageMeasure(unit) {
  const match = /^([^()]+?)(?: \(([^()]+)\))?$/.exec(unit);
  const kind = match?.[1];
  const plural = kind==='bulb' ? 'bulbs' : Object.hasOwn(packages,kind) ? packages[kind] : undefined;
  if (!plural) return null;
  const size = match[2];
  const measure = size && amountAtStart(size);
  return {kind,plural,size,amount:measure?.amount ?? 0,unit:normalizeUnit(measure?.rest ?? '')};
}

function buyingQuantity(item) {
  const name = looseProduceName(retailName(item.name));
  const product = name.toLowerCase()
    .replace(/^(?:(?:small|medium|large|extra-large|ripe|hard[- ]boiled|soft[- ]cooked)\s+)+/,'')
    .replace(/^(?:sliced |sandwich )+(?=.*\bbread$)/,'')
    .replace(/\s+(?:sandwich|country)(?= bread$)/,'')
    .replace(/\bbread slices$/,'bread')
    .replace(/\bwhole (wheat|grain)\b/g,'whole-$1')
    .replace(/\bpitas(?: rounds?)?$/,'pita bread')
    .replace(/\bpita(?: breads?)?(?: pockets?| rounds?)?$/,'pita bread')
    .replace(/\bbananas$/,'banana')
    .replace(/\b(eggs|tortilla|wrap|bagel|english muffin|sandwich thin|burger bun|hot dog bun)$/,(match)=>match==='eggs'?'egg':match+'s');
  const measure = item.unit;
  if (item.amount === null || !name) return {...item,name:name || item.name};
  const pack = packageMeasure(measure);
  const packedCups = pack ? pack.amount * (unitValue(cupConversions,pack.unit) ?? 0) : 0;
  const packedGrams = pack ? pack.amount * (unitValue(gramConversions,pack.unit) ?? 0) : 0;
  const cups = item.amount * (unitValue(cupConversions,measure) ?? packedCups);
  const grams = item.amount * (unitValue(gramConversions,measure) ?? packedGrams);
  const pieces = /^(?:|piece|slice)$/.test(measure) ? item.amount : 0;
  const stocked = retailPacks.find(rule=>rule.name.test(product));
  if (stocked) {
    const count = measure==='sprig' && stocked.unit==='bunch' ? item.amount : pieces;
    const typicalPack = pack && !pack.size && (pack.kind===stocked.unit || pack.kind==='pack');
    const amount = (stocked.pieces && count/stocked.pieces) || (stocked.cups && cups/stocked.cups) ||
      (stocked.grams && grams/stocked.grams) || (typicalPack ? item.amount : 0);
    if (amount > 0) {
      const label = product==='egg'?'eggs':product.replace(/\b(?:greek|english)\b/g,word=>word[0].toUpperCase()+word.slice(1));
      return {...item,name:label,amount,unit:stocked.unit};
    }
  }
  // A medium sweet potato is the buying unit for recipes that measure it by weight or by volume.
  if (/^(?:organic )?sweet potato$/.test(product) && (grams || cups || pieces)) {
    return {...item,name:product,amount:pieces || (grams || cups*133)/150,unit:''};
  }
  if (product === 'banana' && (grams || pieces)) return {...item,name:product,amount:pieces || grams/110,unit:''};
  const citrus = /^(?:fresh )?(lemon|lime) (juice|zest)$/.exec(product);
  if (citrus && (cups || grams)) {
    const gramsPerFruit = citrus[2]==='zest' ? 5 : citrus[1]==='lemon' ? 35 : 25;
    return {...item,name:citrus[1],amount:(grams || cups*236.588)/gramsPerFruit,unit:''};
  }
  if ((product==='garlic' || product==='grated garlic') && (measure==='clove' || cups)) {
    const cloves = measure==='clove' ? item.amount : cups*96;
    return {...item,name:'garlic',amount:cloves/8,unit:'bulb'};
  }
  return {...item,name:measure==='' && product!==name.toLowerCase() ? product : name};
}

const roundUp = (value, step = 1) => Math.max(step,Math.ceil(value/step-1e-8)*step);
const wholeProduce = /\b(banana|apple|avocado|cucumber|lemon|lime|onion|pepper|potato|tomato)(?:es|s)?$/i;

function formatPurchase(item) {
  const {name,unit,amount,optional} = item;
  if (amount === null) return formatGroceryItem(item);
  const pack = packageMeasure(unit);
  const qualifier = optional?' (optional)':'';
  if (pack) {
    const quantity = roundUp(amount);
    const packageSize = pack.size ? ` (${pack.size})` : '';
    return `${quantity} ${quantity===1?pack.kind:pack.plural} of ${name}${packageSize}${qualifier}`;
  }
  if (!unit || unit==='piece') {
    const quantity = roundUp(amount);
    const product = name.replace(wholeProduce,(_,word)=>quantity===1?word:word+(/(?:potato|tomato)$/i.test(word)?'es':'s'));
    return `${quantity} ${product}${qualifier}`;
  }
  const step = unitValue(weightSteps,unit);
  if (step) return formatGroceryItem({...item,amount:roundUp(amount,step)});
  const volumeStep = unitValue(volumeSteps,unit);
  if (volumeStep) {
    const minimum = formatGroceryItem({name:'',unit,amount:roundUp(amount,volumeStep)});
    return `${name} (enough for ${minimum})${qualifier}`;
  }
  return formatGroceryItem(item);
}

function combinePurchaseMeasures(parts) {
  const massUnit = ['lb','oz','kg','g'].find(unit=>parts.some(part=>part.unit===unit));
  const volumeUnits = ['L','mL','cup','fl oz','tbsp','tsp'];
  const volumeUnit = volumeUnits.find(unit=>parts.some(part=>part.unit===unit));
  const combined = new Map();
  for (const part of parts) {
    if (part.amount===null) continue;
    const mass = unitValue(gramConversions,part.unit);
    const volume = unitValue(cupConversions,part.unit);
    const unit = mass ? massUnit : volume ? volumeUnit : part.unit==='piece' ? '' : part.unit;
    const amount = mass ? part.amount*mass/gramConversions[unit] : volume ? part.amount*volume/cupConversions[unit] : part.amount;
    combined.set(unit,{...part,unit,amount:(combined.get(unit)?.amount ?? 0)+amount,optional:false});
  }
  return [...combined.values()];
}

function purchaseRequirement(item) {
  const pack = packageMeasure(item.unit);
  if (pack) {
    const quantity = roundUp(item.amount);
    return `${quantity} ${quantity===1?pack.kind:pack.plural}${pack.size?` (${pack.size})`:''}`;
  }
  if (!item.unit) return `${roundUp(item.amount)} whole`;
  const step = unitValue(weightSteps,item.unit) ?? unitValue(volumeSteps,item.unit);
  return formatGroceryItem({...item,name:'',amount:step?roundUp(item.amount,step):item.amount});
}

function purchaseGroups(groceries) {
  const shopping = new Map();
  for (const item of groceries) {
    const purchase = buyingQuantity(item);
    const originalPack = packageMeasure(item.unit);
    const canned = originalPack?.kind==='can' || /^canned\s/i.test(purchase.name);
    const name = canned ? purchase.name.replace(/^canned\s+/i,'') : purchase.name;
    const key = item.unscaled && item.originalText ? `saved:${item.index}` :
      (canned?'canned:':'')+words(name).map(singular).join(' ');
    const entries = shopping.get(key) ?? [];
    entries.push(purchase);
    shopping.set(key,entries);
  }
  return shopping;
}

function purchaseRow(key,entries) {
  const quantities = combinePurchaseMeasures(entries);
  const item = quantities[0] ?? entries[0];
  const optional = entries.every(entry=>entry.optional);
  const text = quantities.length<=1 ? formatPurchase({...item,optional}) :
    `${item.name} (buy ${quantities.map(purchaseRequirement).join(' + ')})${optional?' (optional)':''}`;
  return {id:'ingredient:'+key,text:text.replace(/\s+/g,' ').trim()};
}

export function shoppingRows(days) {
  return [...purchaseGroups(groceryList(days))]
    .sort(([,first],[,second])=>first[0].name.localeCompare(second[0].name))
    .map(([key,entries])=>purchaseRow(key,entries));
}

function savedShoppingIngredient(originalText) {
  const optional = /\s+\(optional\)$/i.test(originalText);
  const text = originalText.replace(/\s+\(optional\)$/i,'');
  const measured = /^(.*?) \(enough for ([^)]+)\)$/i.exec(text);
  const packaged = /^(\d+(?:[.,]\d+)?) (bags?|bottles?|box(?:es)?|bunch(?:es)?|cans?|cartons?|containers?|jars?|loaf|loaves|packs?|tubs?) of (.+?) \((\d+(?:\.\d+)?\s+[a-z ]+)\)$/i.exec(text);
  const input = measured ? `${measured[2]} ${measured[1]}` : packaged ?
    `${packaged[1]} (${packaged[4]}) ${packaged[2]} ${packaged[3]}` : text;
  const item = shoppingIngredient(input);
  if (/\s+\(buy .+\)$/i.test(text)) return {...item,optional,unscaled:true};
  return {...item,optional};
}

export function combineSavedShoppingItems(items) {
  const input = items.map((originalText,index)=>({...savedShoppingIngredient(originalText),originalText,index}));
  return [...purchaseGroups(input)].map(([key,entries])=>({
    index:entries[0].index,text:entries.length===1 ? entries[0].originalText : purchaseRow(key,entries).text,
  })).sort((first,second)=>first.index-second.index).map(row=>row.text);
}

export function refreshShoppingRows(previous, edited, next) {
  const baseline = new Map(previous.map(row=>[row.id,row.text]));
  const current = new Map(edited.map(row=>[row.id,row]));
  const updated = next.flatMap(row=>{
    if (!baseline.has(row.id)) return [row];
    const edit = current.get(row.id);
    if (!edit) return [];
    return [edit.text === baseline.get(row.id) ? row : edit];
  });
  return [...updated,...edited.filter(row=>!baseline.has(row.id))];
}

export function shoppingText(items) {
  return ['SoulFuel shopping list','',...items.map(item=>'• '+item)].join('\n');
}
