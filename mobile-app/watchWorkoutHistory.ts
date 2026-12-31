export const SOULWALK_WATCH_BUNDLE='com.soulanova.wellness.watchkitapp';
export type HealthWalkingWorkout={uuid:string;startDate:Date|string;endDate:Date|string;duration:number;workoutActivityType:number;sourceId?:string;sourceName?:string;totalDistance?:number;totalDistanceUnit?:string;totalEnergyBurned?:number;totalEnergyBurnedUnit?:string;metadata?:Record<string,string>};
export type WatchHistoryEntry={id:string;date:string;seconds:number;miles:number|null;calories:number|null;activity:'Outdoor Walk'|'Outdoor Run'|'Indoor Run';source:'Apple Health · Soulanova Watch'};
/** Presentation only: never upload or add these totals to daily HealthKit statistics. */
export function watchWorkoutHistory(samples:readonly HealthWalkingWorkout[],now=new Date()):WatchHistoryEntry[]{
 const entries=new Map<string,WatchHistoryEntry>();
 const valid=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
 for(const sample of samples){
  if(sample.sourceId!==SOULWALK_WATCH_BUNDLE||![37,52].includes(sample.workoutActivityType))continue;
  const indoor=['true','1'].includes(String(sample.metadata?.HKIndoorWorkout??'').toLowerCase());
  if(sample.workoutActivityType===52&&indoor)continue;
  const start=new Date(sample.startDate),end=new Date(sample.endDate);
  if(!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(sample.uuid)||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start||end>now||!valid(sample.duration)||sample.duration<=0||sample.duration>(end.getTime()-start.getTime())/1000+1)continue;
  const id='apple-health:'+sample.uuid.toLowerCase();
  if(entries.has(id))continue;
  const meters=valid(sample.totalDistance)&&sample.totalDistanceUnit==='m'?sample.totalDistance:null;
  const calories=valid(sample.totalEnergyBurned)&&sample.totalEnergyBurnedUnit==='kcal'?sample.totalEnergyBurned:null;
  const activity=sample.workoutActivityType===52?'Outdoor Walk':indoor?'Indoor Run':'Outdoor Run';
  entries.set(id,{id,date:start.toISOString(),seconds:sample.duration,miles:meters===null?null:meters/1609.344,calories,activity,source:'Apple Health · Soulanova Watch'});
 }
 return [...entries.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
