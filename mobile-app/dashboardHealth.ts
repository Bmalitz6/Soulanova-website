import {HEALTH_CONNECT_EXERCISE_PERMISSION,recordedWorkoutMinutes,type ImportedWorkout} from './healthConnectWorkouts.ts';

// HealthKit identifiers/units match the installed @appeeky/expo-healthkit 0.4.2 API.
// Pure, injected query layer: no storage, networking, logging or health-data uploads.
export const HEALTH_TYPES = {
  steps: 'HKQuantityTypeIdentifierStepCount',
  distance: 'HKQuantityTypeIdentifierDistanceWalkingRunning',
  calories: 'HKQuantityTypeIdentifierActiveEnergyBurned',
  exercise: 'HKQuantityTypeIdentifierAppleExerciseTime',
  heartRate: 'HKQuantityTypeIdentifierHeartRate',
  restingHeartRate: 'HKQuantityTypeIdentifierRestingHeartRate',
  weight: 'HKQuantityTypeIdentifierBodyMass',
  sleep: 'HKCategoryTypeIdentifierSleepAnalysis',
  summary: 'HKActivitySummaryTypeIdentifier',
} as const;
export const DASHBOARD_READ_TYPES = Object.values(HEALTH_TYPES);
export const HEALTH_PERMISSION_EXPLANATION = 'Read steps, walking/running distance, active energy, exercise time, standing hours, heart rate, resting heart rate, sleep and weight for this Dashboard. Choose which categories to allow. Readings stay on this iPhone and are not uploaded. You can change access in Apple Health settings.';
export const HEALTH_CONNECT_PERMISSION_EXPLANATION = 'Choose which Health Connect data Soulanova may read for Home and Dashboard: steps, distance, active calories, workouts, heart rate, resting heart rate, sleep and weight. Readings stay on this device.';
export const dashboardHealthAccessKey=(memberId:string)=>`soulanova-dashboard-health-read-v3:${memberId}`;
export const LEGACY_DASHBOARD_HEALTH_ACCESS_KEYS=['soulanova-dashboard-health-read-v2','soulanova-activity-summary-requested-v1'] as const;
export async function restoreDashboardHealthAccess(storage:{getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<void>},memberId:string|null,legacyOwnerId:string|null):Promise<boolean>{
  if(!memberId)return false;
  const key=dashboardHealthAccessKey(memberId);
  if(await storage.getItem(key)==='true')return true;
  if(!legacyOwnerId||memberId.toLowerCase()!==legacyOwnerId.toLowerCase())return false;
  const prior=await Promise.all(LEGACY_DASHBOARD_HEALTH_ACCESS_KEYS.map(name=>storage.getItem(name)));
  if(!prior.includes('true'))return false;
  await storage.setItem(key,'true');
  return true;
}
export const HEALTH_CONNECT_PERMISSION_NAMES = [
  'android.permission.health.READ_STEPS',
  'android.permission.health.READ_DISTANCE',
  'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
  HEALTH_CONNECT_EXERCISE_PERMISSION,
  'android.permission.health.READ_HEART_RATE',
  'android.permission.health.READ_RESTING_HEART_RATE',
  'android.permission.health.READ_WEIGHT',
  'android.permission.health.READ_SLEEP',
] as const;

type DateValue = Date | string;
export interface HealthSample {value: number; startDate: DateValue; endDate: DateValue; unit?: string}
export interface HealthSummary {
  date: string; activeEnergyBurned?: number; appleExerciseTime?: number; appleStandHours?: number;
  activeEnergyBurnedGoal?: number; appleExerciseTimeGoal?: number; appleStandHoursGoal?: number;
}
export interface HealthBackend {
  isAvailable(): boolean;
  requestAuthorization(options: {toRead: readonly string[]; toShare: readonly string[]}): Promise<boolean>;
  queryStatistics(options: {type: string; unit: string; from: Date; to: Date; options: number}): Promise<{sum?: number}>;
  queryQuantitySamples(options: {type: string; unit: string; to: Date; limit: number; ascending: boolean}): Promise<HealthSample[]>;
  queryCategorySamples(options: {type: string; from: Date; to: Date; limit: number}): Promise<HealthSample[]>;
  queryActivitySummaries(options: {from: Date; to: Date}): Promise<HealthSummary[]>;
  requestPermissions?(permissions: readonly string[]): Promise<readonly string[]>;
  getGrantedPermissions?():Promise<readonly string[]>;
  queryWorkouts?(options:{from:Date;to:Date;limit:number}):Promise<Pick<ImportedWorkout,'startDate'|'endDate'>[]>;
}
export interface Reading {value: number; date: string}
export type SleepStatus = 'unavailable' | 'available' | 'query-error' | 'no-samples' | 'no-asleep-samples' | 'outside-window';
export const SLEEP_STATUS_MESSAGES: Record<SleepStatus,string> = {
  unavailable:'Sleep is unavailable on this device.',
  available:'Sleep uses the union of actual asleep stages in the last 24 hours; in-bed and awake time are excluded.',
  'query-error':'The sleep query failed. Unlock your iPhone, check Sleep read access in Apple Health, and refresh after sync.',
  'no-samples':'No readable sleep samples were returned. Check Apple Health → Sleep for recent data and Soulanova’s Sleep read access. HealthKit does not reveal whether access was denied.',
  'no-asleep-samples':'No usable asleep-stage intervals were returned. In-bed or awake records alone cannot provide sleep duration.',
  'outside-window':'Readable asleep intervals exist, but none overlap the last 24 hours. This window may differ from Apple Health’s sleep-day view.',
};
export function sleepStatusMessage(status:SleepStatus,provider:string):string{
  return status==='unavailable'?'Sleep is unavailable on this device.'
    :status==='available'?'Sleep uses the union of actual asleep stages in the last 24 hours; in-bed and awake time are excluded.'
    :status==='query-error'?`The ${provider} sleep query failed. Check sleep read access and refresh after the source app syncs.`
    :status==='no-samples'?`No readable sleep samples were returned. Check ${provider} for recent data and Soulanova’s Sleep read access.`
    :status==='no-asleep-samples'?'No usable asleep-stage intervals were returned. In-bed or awake records alone cannot provide sleep duration.'
    :'Readable asleep intervals exist, but none overlap the last 24 hours. This window may differ from the provider’s sleep-day view.';
}
export interface DashboardHealth {
  dayKey: string;
  steps: number | null; distance: number | null; calories: number | null;
  exercise: number | null; stand: number | null; sleep: number | null;
  heartRate: Reading | null; restingHeartRate: Reading | null; weight: Reading | null;
  sleepStatus: SleepStatus;
  summaries: HealthSummary[];
  errors: string[];
}
export function localDayKey(date: Date): string {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export function dailyWindow(now: Date) {
  const from = new Date(now); from.setHours(0,0,0,0);
  return {from, to: new Date(now)};
}
export function verifiedNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}
export function metersToMiles(value: unknown): number | null {
  const number = verifiedNumber(value); return number === null ? null : number / 1609.344;
}
export function kilograms(value: unknown, unit: string): number | null {
  const number = verifiedNumber(value);
  if (number === null || number === 0) return null;
  return unit === 'kg' ? number : unit === 'lb' ? number * 0.45359237 : unit === 'g' ? number / 1000 : null;
}
export function latestReading(samples: readonly HealthSample[], now: Date, mass = false): Reading | null {
  const valid = samples.flatMap(sample => {
    const date = new Date(sample.startDate).getTime();
    const end = new Date(sample.endDate).getTime();
    const value = mass ? kilograms(sample.value,sample.unit ?? '') : verifiedNumber(sample.value);
    return value !== null && value > 0 && Number.isFinite(date) && Number.isFinite(end)
      && end >= date && date <= now.getTime() && end <= now.getTime()
      ? [{value,date:new Date(date).toISOString()}] : [];
  });
  return valid.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0] ?? null;
}
/** Union of asleep (1/3/4/5) intervals only, clipped to the labeled window.
 * In-bed and awake are not sleep. Duplicate sources/stages never add duration.
 */
export function sleepHours(samples: readonly HealthSample[], from: Date, to: Date): number | null {
  const intervals = samples.filter(sample=>[1,3,4,5].includes(sample.value)).flatMap(sample=>{
    const start = Math.max(new Date(sample.startDate).getTime(),from.getTime());
    const end = Math.min(new Date(sample.endDate).getTime(),to.getTime());
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? [[start,end]] : [];
  }).sort((a,b)=>a[0]-b[0]);
  if (!intervals.length) return null;
  let [start,end] = intervals[0], total = 0;
  for (const [nextStart,nextEnd] of intervals.slice(1)) {
    if (nextStart <= end) end = Math.max(end,nextEnd);
    else {total += end-start; start=nextStart; end=nextEnd;}
  }
  return (total+end-start)/3_600_000;
}
/** Diagnostic only: never interprets an empty result as a known read denial. */
export function classifySleep(samples: readonly HealthSample[], from: Date, to: Date): {hours:number|null;status:SleepStatus} {
  const hours=sleepHours(samples,from,to);
  if(hours!==null)return {hours,status:'available'};
  if(!samples.length)return {hours:null,status:'no-samples'};
  const hasUsableAsleep=samples.some(sample=>[1,3,4,5].includes(sample.value)
    && Number.isFinite(new Date(sample.startDate).getTime())
    && new Date(sample.endDate).getTime()>new Date(sample.startDate).getTime());
  return {hours:null,status:hasUsableAsleep?'outside-window':'no-asleep-samples'};
}
export function emptyDashboardHealth(now = new Date()): DashboardHealth {
  return {dayKey:localDayKey(now),steps:null,distance:null,calories:null,exercise:null,stand:null,
    sleep:null,heartRate:null,restingHeartRate:null,weight:null,sleepStatus:'unavailable',summaries:[],errors:[]};
}
export function healthAvailable(api: HealthBackend, platform: string): boolean {
  try {return (platform === 'ios' || platform === 'android') && api.isAvailable();} catch {return false;}
}
export async function requestDashboardHealthAccess(api: HealthBackend, platform: string): Promise<boolean> {
  if (!healthAvailable(api,platform)) return false;
  if(platform==='android'){
    if(!api.requestPermissions)return false;
    // Request only the foreground-read types this dashboard displays. The
    // package's identifier-based Android helper also requests historical-read
    // access; raw permissions avoid silently broadening this prompt.
    const granted=await api.requestPermissions(HEALTH_CONNECT_PERMISSION_NAMES);
    return granted.length>0;
  }
  // Success means the request completed, NOT that read access was granted.
  return api.requestAuthorization({toRead:DASHBOARD_READ_TYPES,toShare:[]});
}
export async function readDashboardHealth(api: HealthBackend, platform: string, now = new Date()): Promise<DashboardHealth> {
  const result = emptyDashboardHealth(now);
  if (!healthAvailable(api,platform)) return result;
  const {from,to} = dailyWindow(now);
  const weekStart = new Date(from); weekStart.setDate(from.getDate()-6);
  const sleepFrom = new Date(now.getTime()-24*3_600_000);
  // The installed native adapter uses strictStartDate. Read a wider window so
  // overnight samples starting before the displayed 24h window are included.
  const sleepQueryFrom = new Date(sleepFrom); sleepQueryFrom.setDate(sleepQueryFrom.getDate()-7);
  async function safely<T>(name: string, query: ()=>Promise<T>): Promise<T | null> {
    try {return await query();} catch {result.errors.push(name); return null;}
  }
  const daily = (type: string, unit: string) => safely(type,()=>api.queryStatistics({type,unit,from,to,options:8})); // cumulativeSum
  const latest = (type: string,unit: string) => safely(type,()=>api.queryQuantitySamples({type,unit,to,limit:10,ascending:false}));
  const isAndroid=platform==='android';
  const androidExercise=async()=>{
    if(!api.getGrantedPermissions||!api.queryWorkouts)return null;
    const granted=await api.getGrantedPermissions();
    if(!granted.includes(HEALTH_CONNECT_EXERCISE_PERMISSION))return null;
    // Include sessions beginning before midnight and count only the time within today.
    const workoutFrom=new Date(from);
    workoutFrom.setDate(from.getDate()-1);
    return {sum:recordedWorkoutMinutes(await api.queryWorkouts({from:workoutFrom,to,limit:0}),from,to)};
  };
  const [steps,distance,calories,exercise,heart,resting,weight,sleep,summaries] = await Promise.all([
    daily(HEALTH_TYPES.steps,'count'),daily(HEALTH_TYPES.distance,'m'),daily(HEALTH_TYPES.calories,'kcal'),
    isAndroid?safely('workouts',androidExercise):daily(HEALTH_TYPES.exercise,'min'),
    latest(HEALTH_TYPES.heartRate,'count/min'),latest(HEALTH_TYPES.restingHeartRate,'count/min'),latest(HEALTH_TYPES.weight,'kg'),
    safely(HEALTH_TYPES.sleep,()=>api.queryCategorySamples({type:HEALTH_TYPES.sleep,from:sleepQueryFrom,to,limit:0})),
    isAndroid?Promise.resolve(null):safely(HEALTH_TYPES.summary,()=>api.queryActivitySummaries({from:weekStart,to})),
  ]);
  const today = summaries?.find(summary=>summary.date===result.dayKey);
  result.steps = verifiedNumber(steps?.sum);
  result.distance = metersToMiles(distance?.sum);
  // Both sources below are HealthKit. Never combine them or add workout rows.
  result.calories = verifiedNumber(calories?.sum) ?? verifiedNumber(today?.activeEnergyBurned);
  result.exercise = verifiedNumber(exercise?.sum) ?? verifiedNumber(today?.appleExerciseTime);
  result.stand = verifiedNumber(today?.appleStandHours);
  result.heartRate = latestReading(heart ?? [],now);
  result.restingHeartRate = latestReading(resting ?? [],now);
  result.weight = latestReading(weight ?? [],now,true);
  const sleepResult=sleep===null?{hours:null,status:'query-error' as const}:classifySleep(sleep,sleepFrom,to);
  result.sleep = sleepResult.hours;
  result.sleepStatus = sleepResult.status;
  result.summaries = (summaries ?? []).map(summary=>summary.date===result.dayKey
    ? {...summary,appleExerciseTime:result.exercise ?? undefined} : summary);
  if (!isAndroid && !today && result.exercise !== null) {
    result.summaries.push({date:result.dayKey,appleExerciseTime:result.exercise});
  }
  return result;
}
