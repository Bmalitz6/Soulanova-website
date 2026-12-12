import type {AppleActivitySummary,ActivitySnapshot} from './dashboardActivity';
export const DEFAULT_ACTIVITY_GOALS={movement:500,exercise:30,stand:12,steps:8000};
export type ActivityGoals=typeof DEFAULT_ACTIVITY_GOALS;
export function activityRingGoals(custom:Partial<ActivityGoals>,summary:AppleActivitySummary|null):ActivityGoals {
 const valid=(value:unknown,min:number,max:number):number|null=>typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max?value:null;
 return {
  movement:valid(custom.movement,100,3000)??valid(summary?.activeEnergyBurnedGoal,100,3000)??500,
  exercise:valid(custom.exercise,5,300)??valid(summary?.appleExerciseTimeGoal,5,300)??30,
  stand:valid(custom.stand,1,24)??valid(summary?.appleStandHoursGoal,1,24)??12,
  steps:valid(custom.steps,1,100000)??8000,
 };
}
export function activityRingReadings(todayKey:string,data:{dayKey:string;calories:number|null;exercise:number|null;stand:number|null}):ActivitySnapshot {
 const value=(reading:number|null)=>data.dayKey===todayKey&&reading!==null&&Number.isFinite(reading)&&reading>=0?reading:null;
 return {source:'apple-health',activeCalories:value(data.calories),exerciseMinutes:value(data.exercise),standHours:value(data.stand)};
}
export function activityRingDescription(snapshot:ActivitySnapshot,goals:ActivityGoals):string {
 return [
  ['Movement',snapshot.activeCalories,goals.movement,'kcal'],
  ['Exercise',snapshot.exerciseMinutes,goals.exercise,'minutes'],
  ['Stand',snapshot.standHours,goals.stand,'hours'],
 ].map(([label,value,goal,unit])=>`${label}: ${value===null?'unavailable':Math.round(Number(value))+' '+unit}, goal ${goal} ${unit}`).join('. ');
}
