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
const unitPattern = /^(tablespoons?|tbsp\.?|teaspoons?|tsp\.?|cups?|fluid ounces?|ounces?|oz\.?|pounds?|lbs?\.?|grams?|kilograms?|milliliters?|liters?|kg|ml|g|l)(?:\s+|$)/i;
const unitAliases = {tablespoon:'tbsp',teaspoon:'tsp',ounce:'oz',pound:'lb',gram:'g',kilogram:'kg',milliliter:'mL',liter:'L',ml:'mL',l:'L',lb:'lb',cup:'cup',oz:'oz',g:'g',kg:'kg',tbsp:'tbsp',tsp:'tsp','fluid ounce':'fl oz'};
const packagePattern = /^(?:\((\d+(?:\.\d+)?)[\s-]+([a-z]+)\)|(\d+(?:\.\d+)?)[\s-]+([a-z]+))\s+(cans?|packages?|jars?|bags?|containers?|pieces?)\s+/i;

function amountAtStart(value) {
  const text = value.trim().replace(/[¼½¾⅓⅔⅛⅜⅝⅞]/g, fraction => ' ' + fractions[fraction]).trim();
  const m = /^(?:(\d+)\s+)?(\d+)\/(\d+)(?=\s|$)|^(\d+(?:\.\d+)?)(?=\s|$)/.exec(text);
  if (!m || (m[3] && +m[3] === 0)) return null;
  const rest = text.slice(m[0].length).trim();
  if (/^(?:[-–—]|to\s)/i.test(rest)) return null;
  return {amount:m[4] ? Number(m[4]) : Number(m[1] || 0) + Number(m[2]) / Number(m[3]), rest};
}

function normalizeUnit(unit) {
  const key = unit.trim().toLowerCase().replace(/\.$/, '').replace(/s$/, '');
  return unitAliases[key] ?? unit.trim();
}

function shoppingIngredient(item) {
  const optional = item?.excludedFromNutrition === true;
  if (typeof item !== 'string' && item.amount > 0 && item.unit) {
    return {name:item.name, amount:item.amount, unit:normalizeUnit(item.unit), optional};
  }
  const printed = typeof item === 'string' ? item : `${item.quantity || ''} ${item.name}`.trim();
  const amount = amountAtStart(printed);
  if (!amount) return {name:printed, amount:null, unit:'', optional, unscaled:/^\d/.test(printed)};
  const knownUnit = unitPattern.exec(amount.rest);
  const pack = knownUnit ? null : packagePattern.exec(amount.rest);
  const raw = amount.rest.slice(knownUnit?.[0].length ?? pack?.[0].length ?? 0);
  const name = raw.replace(/^\(about [^()]+\)\s*/i,'').replace(/,\s*(?:divided|chopped|sliced|diced|rinsed|drained).*$/i, '').trim();
  if (!name || /^(\(|to\s)/.test(name)) return {name:printed, amount:null, unit:'', optional, unscaled:true};
  const unit = pack ? `${pack[5].toLowerCase().replace(/s$/,'')} (${pack[1] ?? pack[3]} ${normalizeUnit(pack[2] ?? pack[4])})` : normalizeUnit(knownUnit?.[1] ?? '');
  return {name, amount:amount.amount, unit, optional};
}

export function groceryList(days) {
  const items = new Map();
  for (const day of days) for (const entry of day.entries) {
    const scale = entry.portion / entry.recipe.servings;
    for (const item of entry.recipe.ingredients) {
      const grocery = shoppingIngredient(item);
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
  return [quantity, item.unit, item.name, item.optional ? '(optional)' : '', item.unscaled ? '(check quantity)' : ''].filter(Boolean).join(' ');
}

function groceryKey({name,unit,amount,optional}) {
  return JSON.stringify([words(name).map(singular).join(' '),unit,amount === null,optional]);
}

export function shoppingRows(days) {
  return groceryList(days).map(item=>({id:'ingredient:'+groceryKey(item),text:formatGroceryItem(item).replace(/\s+/g,' ').trim()}));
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
