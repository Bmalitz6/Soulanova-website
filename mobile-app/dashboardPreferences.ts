
export const HEALTH_CARDS = [
  {id:'steps',label:'Steps'}, {id:'heartRate',label:'BPM'},
  {id:'foodCalories',label:'Calories eaten'}, {id:'protein',label:'Protein'},
  {id:'carbs',label:'Carbs'}, {id:'exercise',label:'Exercise minutes'},
  {id:'fat',label:'Fat'}, {id:'distance',label:'Distance'},
  {id:'weight',label:'Weight'}, {id:'bmi',label:'BMI'},
  {id:'bloodPressure',label:'Blood pressure'}, {id:'sleep',label:'Sleep'},
  {id:'activeCalories',label:'Exercise calories'}, {id:'restingHeartRate',label:'Resting heart rate'},
] as const;
export type HealthCardId = typeof HEALTH_CARDS[number]['id'];
export const GOAL_LIMITS = {movement:[100,3000],exercise:[5,300],stand:[1,24],steps:[1,100000],foodCalories:[1,10000],protein:[1,1000],carbs:[1,2000],fat:[1,1000]} as const;
export type DashboardGoalKey = keyof typeof GOAL_LIMITS;
export type DashboardPreferences = {
  version:2; order:HealthCardId[]; hidden:HealthCardId[]; rings:boolean; units:'us'|'metric';
  goals:Partial<Record<DashboardGoalKey,number>>;
};
export function defaultDashboardPreferences():DashboardPreferences {
  const order=HEALTH_CARDS.map(card=>card.id);
  const defaults:HealthCardId[]=['steps','heartRate','foodCalories','protein','carbs','exercise'];
  return {version:2,order,rings:true,units:'us',hidden:order.filter(id=>!defaults.includes(id)),goals:{}};
}
export function normalizeDashboardPreferences(value:unknown):DashboardPreferences {
  const defaults=defaultDashboardPreferences();
  if(!value||typeof value!=='object')return defaults;
  const input=value as Partial<Omit<DashboardPreferences,'version'>>&{version?:1|2};
  if(input.version!==1&&input.version!==2)return defaults;
  const supported=(id:unknown):id is HealthCardId=>HEALTH_CARDS.some(card=>card.id===id);
  const migrate=(id:unknown)=>input.version===1&&id==='calories'?'activeCalories':id;
  const order=Array.isArray(input.order)?[...new Set(input.order.map(migrate).filter(supported))]:[];
  const hidden=Array.isArray(input.hidden)?[...new Set(input.hidden.map(migrate).filter(supported))]:[];
  const goals:DashboardPreferences['goals']={};
  for(const key of Object.keys(GOAL_LIMITS) as DashboardGoalKey[]){
    const [min,max]=GOAL_LIMITS[key],goal=input.goals?.[key];
    if(typeof goal==='number'&&Number.isInteger(goal)&&goal>=min&&goal<=max)goals[key]=goal;
  }
  const migratedHidden=input.version===1&&hidden.length===0?defaults.hidden:hidden;
  return {version:2,order:[...order,...defaults.order.filter(id=>!order.includes(id))],hidden:migratedHidden,rings:typeof input.rings==='boolean'?input.rings:true,units:input.units==='metric'?'metric':'us',goals};
}
export function moveDashboardCard(preferences:DashboardPreferences,id:HealthCardId,direction:-1|1):DashboardPreferences {
  const order=[...preferences.order],index=order.indexOf(id),next=index+direction;
  if(index<0||next<0||next>=order.length)return preferences;
  [order[index],order[next]]=[order[next],order[index]];
  return {...preferences,order};
}
type Storage={getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>};
export function dashboardPreferencesKey(userId:string):string {
  if(!userId)throw Error('Sign in to save Dashboard preferences.');
  return 'soulanova-dashboard-preferences-v1:'+userId;
}
export async function loadDashboardPreferences(storage:Storage,userId:string):Promise<DashboardPreferences> {
  const raw=await storage.getItem(dashboardPreferencesKey(userId));
  if(raw){try{return normalizeDashboardPreferences(JSON.parse(raw));}catch{return defaultDashboardPreferences();}}
  // Retain previously approved member goals without sharing guest/other-member settings.
  const legacy=await storage.getItem('soulanova-dashboard-goals-v1:'+userId);
  if(legacy){try{return normalizeDashboardPreferences({...defaultDashboardPreferences(),goals:JSON.parse(legacy)});}catch{/* defaults */}}
  return defaultDashboardPreferences();
}
export async function saveDashboardPreferences(storage:Storage,userId:string,value:DashboardPreferences):Promise<DashboardPreferences> {
  const normalized=normalizeDashboardPreferences(value);
  await storage.setItem(dashboardPreferencesKey(userId),JSON.stringify(normalized));
  return normalized;
}
