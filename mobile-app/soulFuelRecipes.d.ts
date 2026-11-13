export type SoulFuelRecipe={id:string;category:string;title:string;description:string;time:string;ingredients:string[];steps:string[]};
export const APPROVED_MEDITERRANEAN_RECIPE_COUNT:number;
export const MEDITERRANEAN_RECIPES:SoulFuelRecipe[];
export const FEATURED_RECIPES:SoulFuelRecipe[];
export const SOULFUEL_RECIPES:SoulFuelRecipe[];
export const SOULFUEL_RECIPE_CATEGORIES:readonly string[];
export function filterSoulFuelRecipes(search:string,category:string):SoulFuelRecipe[];
