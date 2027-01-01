export type MealKind = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink' | 'alcoholic drink';
export type MacroField = 'caloriesKcal' | 'proteinG' | 'carbohydratesG' | 'fatG';
export type MacroGoals = Record<MacroField, number>;
export type MealCounts = Record<MealKind, number>;
type Ingredient = string | {name:string; quantity?:string; amount?:number | null; unit?:string; excludedFromNutrition?:boolean};
type Recipe = {title:string; category:MealKind; servings:number; ingredients:Ingredient[]; steps:string[]};
type FridgeCard = {id:string; recipe:{title:string; category?:string; ingredients:readonly Ingredient[]; searchIngredients?:readonly Ingredient[]; steps:readonly string[]}};
export type FridgeRecipeMatch<T extends FridgeCard> = {card:T; have:string[]; check:string[]; needed:string[]};
export type PlannerCard = {id:string; recipe:Recipe & {perServing:MacroGoals}};
export type PlanEntry = {recipe:Recipe & {id:string; mask:number; perServing:number[]}; portion:number; macros:number[]};
export type PlanDay = {entries:PlanEntry[]; totals:number[]; withinTarget:boolean; mask:number; score:number; targets:number[]; tolerances:number[]; plannedShare:number};
export type MealPlan = {
  days:PlanDay[]; average:number[]; requestedTargets:number[]; mealCounts:MealCounts;
  wanted:string[]; avoided:string[]; required:number; slots:Partial<Record<MealKind, PlanEntry['recipe'][]>>;
};
type GroceryItem = {name:string; amount:number | null; unit:string; optional:boolean; unscaled?:boolean};
export type ShoppingRow = {id:string; text:string};
export const mealLabels:Record<MealKind, string>;
export const mainMeals:MealKind[];
export const macroFields:MacroField[];
export function resizeMealCounts(counts:MealCounts, currentDays:number, nextDays:number):MealCounts;
export function buildWeek(cards:PlannerCard[], goals:MacroGoals, preferences?:{
  days?:number; selectedMeals?:MealKind[]; mealCounts?:MealCounts; include?:string; exclude?:string;
}):MealPlan;
export function mealReplacements(plan:MealPlan, dayIndex:number, entryIndex:number):{
  entry:PlanEntry; totals:number[]; withinTarget:boolean; mask:number; score:number;
}[];
export function replacePlannedMeal(plan:MealPlan, dayIndex:number, entryIndex:number, recipeId:string):MealPlan;
export function groceryList(days:{entries:PlanEntry[]}[]):GroceryItem[];
export function formatGroceryItem(item:GroceryItem):string;
export function shoppingRows(days:{entries:PlanEntry[]}[]):ShoppingRow[];
export function combineSavedShoppingItems(items:string[]):string[];
export function refreshShoppingRows(previous:ShoppingRow[], edited:ShoppingRow[], next:ShoppingRow[]):ShoppingRow[];
export function shoppingText(items:string[]):string;
export function parseFridgeIngredients(value:string):string[];
export function searchFridgeRecipes<T extends FridgeCard>(cards:readonly T[], ingredients:readonly string[]):{
  matches:FridgeRecipeMatch<T>[];
  corrections:{entered:string; suggested:string}[];
};
export function fridgeRecipeMatches<T extends FridgeCard>(cards:readonly T[], ingredients:readonly string[]):FridgeRecipeMatch<T>[];
