import type {AppleActivitySummary,ActivitySnapshot} from './dashboardActivity';
export const DEFAULT_ACTIVITY_GOALS={movement:500,exercise:30,stand:12,steps:8000};
export type ActivityGoals=typeof DEFAULT_ACTIVITY_GOALS;
export type ActivityRingSnapshot=ActivitySnapshot|{
 source:'health-connect';activeCalories:number|null;exerciseMinutes:number|null;standHours:null;steps:number|null;
};
export function activityRingGoals(custom:Partial<ActivityGoals>,summary:AppleActivitySummary|null):ActivityGoals {
 const valid=(value:unknown,min:number,max:number):number|null=>typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max?value:null;
 return {
  movement:valid(custom.movement,100,3000)??valid(summary?.activeEnergyBurnedGoal,100,3000)??500,
  exercise:valid(custom.exercise,5,300)??valid(summary?.appleExerciseTimeGoal,5,300)??30,
  stand:valid(custom.stand,1,24)??valid(summary?.appleStandHoursGoal,1,24)??12,
  steps:valid(custom.steps,1,100000)??8000,
 };
}
export function activityRingReadings(todayKey:string,data:{dayKey:string;calories:number|null;exercise:number|null;stand:number|null;steps?:number|null},platform='ios'):ActivityRingSnapshot {
 const value=(reading:number|null|undefined)=>data.dayKey===todayKey&&typeof reading==='number'&&Number.isFinite(reading)&&reading>=0?reading:null;
 if(platform==='android')return {source:'health-connect',activeCalories:value(data.calories),exerciseMinutes:value(data.exercise),standHours:null,steps:value(data.steps)};
 return {source:'apple-health',activeCalories:value(data.calories),exerciseMinutes:value(data.exercise),standHours:value(data.stand)};
}
export function activityRingMetrics(snapshot:ActivityRingSnapshot,goals:ActivityGoals) {
 const android=snapshot.source==='health-connect';
 return [
  {label:'Movement',value:snapshot.activeCalories,goal:goals.movement,unit:'kcal',spokenUnit:'kcal'},
  {label:android?'Workout time':'Exercise',value:snapshot.exerciseMinutes,goal:goals.exercise,unit:'min',spokenUnit:'minutes'},
  android?{label:'Steps',value:snapshot.steps,goal:goals.steps,unit:'steps',spokenUnit:'steps'}
   :{label:'Stand',value:snapshot.standHours,goal:goals.stand,unit:'hr',spokenUnit:'hours'},
 ];
}
export function activityRingDescription(snapshot:ActivityRingSnapshot,goals:ActivityGoals):string {
 return activityRingMetrics(snapshot,goals)
  .map(({label,value,goal,spokenUnit})=>`${label}: ${value===null?'unavailable':Math.round(value)+' '+spokenUnit}, goal ${goal} ${spokenUnit}`).join('. ');
}
