import type {SoulFuelRecipe} from './soulFuelRecipes';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sourcePattern=/^https:\/\/www\.(?:instagram\.com\/(?:reel|p)\/[\w-]+|facebook\.com\/(?:reel\/\d+|share\/r\/[\w-]+))\/$/;
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const text=(value:unknown,max:number)=>typeof value==='string'&&value.trim()&&value.length<=max?value.trim():null;
const nonnegative=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;

function writtenSource(value:unknown){
  if(typeof value!=='string'||value.length>500)return undefined;
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url.href:undefined;
  }catch{return undefined;}
}

/** Normalize published server cards into the same library used by the existing packaged recipes. */
export function sharedSoulFuelRecipe(value:unknown):SoulFuelRecipe|null {
  if(!isRecord(value)||typeof value.id!=='string'||!uuid.test(value.id)||!isRecord(value.recipe))return null;
  const row=value.recipe, title=text(row.title,140),category=text(row.category,40);
  if(!title||!category||!Number.isInteger(row.servings)||Number(row.servings)<1||Number(row.servings)>100||
    !Array.isArray(row.ingredients)||!row.ingredients.length||row.ingredients.length>24||!Array.isArray(row.steps)||!row.steps.length||row.steps.length>20||!isRecord(row.perServing))return null;
  const macros=row.perServing,calories=macros.caloriesKcal,protein=macros.proteinG,carbs=macros.carbohydratesG,fat=macros.fatG;
  if(!nonnegative(calories)||!nonnegative(protein)||!nonnegative(carbs)||!nonnegative(fat))return null;
  const ingredients:string[]=[];
  const searchIngredients:NonNullable<SoulFuelRecipe['searchIngredients']>=[];
  for(const ingredient of row.ingredients){
    if(!isRecord(ingredient))return null;
    const name=text(ingredient.name,150),quantity=text(ingredient.quantity,100);
    if(!name)return null;
    searchIngredients.push({name,quantity:quantity??undefined,excludedFromNutrition:ingredient.excludedFromNutrition===true});
    if(ingredient.excludedFromNutrition===true){
      ingredients.push(quantity&&quantity.toLowerCase()==='to taste'?`${name}, to taste`:`${quantity?quantity+' ':''}${name} (optional)`);
      continue;
    }
    if(!nonnegative(ingredient.grams)||ingredient.grams<=0||ingredient.grams>50000)return null;
    const grams=Math.round(ingredient.grams*10)/10;
    ingredients.push(`${quantity?quantity+' ':''}${name} (${grams} g${ingredient.weightSource==='estimated'?' est.':''})`);
  }
  const steps=row.steps.map(step=>text(step,600));if(steps.some(step=>step===null))return null;
  const time=Number.isInteger(row.timeMinutes)&&Number(row.timeMinutes)>0&&Number(row.timeMinutes)<=1440?`${row.timeMinutes} min`:'Time not listed';
  const sourceUrl=typeof value.sourceUrl==='string'&&sourcePattern.test(value.sourceUrl)?value.sourceUrl:undefined;
  const photoDataUrl=typeof value.photoDataUrl==='string'&&value.photoDataUrl.length<=96000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(value.photoDataUrl)?value.photoDataUrl:undefined;
  return {id:`shared:${value.id}`,title,category,description:text(row.description,400)||'',time,ingredients,searchIngredients,steps:steps as string[],servings:Number(row.servings),
    nutrition:{calories,protein,carbs,fat},sourceUrl,writtenSourceUrl:writtenSource(row.writtenSourceUrl),photoDataUrl};
}
