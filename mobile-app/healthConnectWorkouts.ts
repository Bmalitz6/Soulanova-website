export const HEALTH_CONNECT_EXERCISE_PERMISSION='android.permission.health.READ_EXERCISE';
export const healthConnectWorkoutAccessKey=(memberId:string)=>`soulanova-health-connect-workout-history-v2:${memberId}`;

export interface ImportedWorkout {
  uuid:string;
  startDate:Date|string;
  endDate:Date|string;
  duration:number;
  workoutActivityType?:string|number;
  sourceName?:string;
  totalDistance?:number;
  totalDistanceUnit?:string;
  totalEnergyBurned?:number;
  totalEnergyBurnedUnit?:string;
}

/** Keep Health Connect history device-local and separate from Soulanova history. */
export function uniqueImportedWorkouts<T extends ImportedWorkout>(items:readonly T[],limit=50):T[]{
  const unique=new Map<string,T>(),fingerprints=new Set<string>();
  for(const item of items){
    if(!item.uuid||unique.has(item.uuid))continue;
    const start=new Date(item.startDate).getTime(),end=new Date(item.endDate).getTime();
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||!Number.isFinite(item.duration)||item.duration<0)continue;
    // Suppress exact cross-source copies even when the provider gives them
    // different record UUIDs. No fuzzy time-window matching is used.
    const fingerprint=[start,end,item.duration,item.workoutActivityType??''].join('|');
    if(fingerprints.has(fingerprint))continue;
    unique.set(item.uuid,item);
    fingerprints.add(fingerprint);
  }
  return [...unique.values()].sort((a,b)=>new Date(b.startDate).getTime()-new Date(a.startDate).getTime()).slice(0,limit);
}
