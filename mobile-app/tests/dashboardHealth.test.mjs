import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEALTH_TYPES, DASHBOARD_READ_TYPES, dailyWindow, localDayKey, verifiedNumber,
  metersToMiles, kilograms, latestReading, sleepHours, readDashboardHealth,
  requestDashboardHealthAccess, classifySleep, healthAvailable, HEALTH_CONNECT_PERMISSION_NAMES, dashboardHealthAccessKey, restoreDashboardHealthAccess,
} from '../dashboardHealth.ts';

const now=new Date('2026-11-06T15:00:00Z');
const sample=(value,start,end=start,unit='count/min')=>({value,startDate:start,endDate:end,unit});
function backend(overrides={}) {
  return {
    isAvailable:()=>true,
    requestAuthorization:async()=>true,
    queryStatistics:async()=>({}),
    queryQuantitySamples:async()=>[],
    queryCategorySamples:async()=>[],
    queryActivitySummaries:async()=>[],
    ...overrides,
  };
}

test('distance and body mass conversions retain precision and reject invalid/missing values',()=>{
  assert.equal(metersToMiles(1609.344),1);
  assert.equal(metersToMiles(0),0);
  assert.equal(kilograms(100,'lb'),45.359237);
  assert.equal(kilograms(72000,'g'),72);
  assert.equal(kilograms(72,'kg'),72);
  for(const value of [null,undefined,NaN,Infinity,-1,'100']) {
    assert.equal(metersToMiles(value),null);
    assert.equal(kilograms(value,'kg'),null);
  }
  assert.equal(kilograms(0,'kg'),null);
  assert.equal(kilograms(100,'oz'),null);
  assert.equal(verifiedNumber(undefined),null);
});

test('daily totals use local midnight and HealthKit cumulative statistics, not raw source sums',async()=>{
  const calls=[];
  const from=dailyWindow(now).from;
  assert.equal(from.getHours(),0);
  assert.equal(from.getMinutes(),0);
  assert.equal(localDayKey(from),localDayKey(now));
  const api=backend({queryStatistics:async options=>{calls.push(options);return {sum:options.type===HEALTH_TYPES.distance?1609.344:42};}});
  const data=await readDashboardHealth(api,'ios',now);
  assert.equal(calls.length,4);
  assert.ok(calls.every(call=>call.options===8&&+call.from===+from&&+call.to===+now));
  assert.deepEqual(calls.map(call=>call.unit),['count','m','kcal','min']);
  assert.equal(data.distance,1);
  assert.equal(data.steps,42);
  assert.equal(data.exercise,42);
  assert.equal(data.stand,null,'Never derive standing hours from steps, stand minutes or exercise');
});

test('rings use daily statistics once and actual summary stand hours; goals remain available',async()=>{
  const api=backend({
    queryStatistics:async()=>({sum:30}),
    queryActivitySummaries:async()=>[{date:localDayKey(now),activeEnergyBurned:100,appleExerciseTime:25,appleStandHours:6,activeEnergyBurnedGoal:500}],
  });
  const data=await readDashboardHealth(api,'ios',now);
  assert.equal(data.calories,30);
  assert.equal(data.exercise,30);
  assert.equal(data.stand,6);
  assert.equal(data.summaries[0].appleExerciseTime,30);
  assert.equal(data.summaries[0].activeEnergyBurnedGoal,500);
});

test('sleep unions asleep stages, duplicates and sources, clips boundaries, and excludes awake/in-bed',()=>{
  const from=new Date('2026-11-05T15:00:00Z');
  const samples=[
    sample(0,'2026-11-05T20:00:00Z','2026-11-06T09:00:00Z'), // in bed
    sample(1,'2026-11-05T23:00:00Z','2026-11-06T06:00:00Z'),
    sample(3,'2026-11-06T00:00:00Z','2026-11-06T02:00:00Z'),
    sample(4,'2026-11-06T02:00:00Z','2026-11-06T03:00:00Z'),
    sample(5,'2026-11-06T05:00:00Z','2026-11-06T07:00:00Z'),
    sample(2,'2026-11-06T07:00:00Z','2026-11-06T09:00:00Z'), // awake
    sample(3,'invalid','2026-11-06T08:00:00Z'),
    sample(3,'2026-11-06T08:00:00Z','2026-11-06T07:00:00Z'),
  ];
  assert.equal(sleepHours(samples,from,now),8);
  assert.equal(sleepHours([sample(1,'2026-11-05T14:00:00Z','2026-11-05T16:00:00Z'),sample(5,'2026-11-06T14:00:00Z','2026-11-06T16:00:00Z')],from,now),2);
  assert.equal(sleepHours([samples[0],samples[5]],from,now),null);
  assert.equal(sleepHours([],from,now),null);
});

test('latest measurements are timestamped, not future/stale daily totals, and weight is normalized',()=>{
  const samples=[sample(55,'2026-11-04T12:00:00Z'),sample(62,'2026-11-06T12:00:00Z'),sample(90,'2026-11-07T12:00:00Z'),sample(NaN,'2026-11-06T14:00:00Z')];
  assert.deepEqual(latestReading(samples,now),{value:62,date:'2026-11-06T12:00:00.000Z'});
  assert.deepEqual(latestReading([sample(100,'2026-11-04T12:00:00Z',undefined,'lb')],now,true),{value:45.359237,date:'2026-11-04T12:00:00.000Z'});
  assert.equal(latestReading([],now),null);
  assert.equal(latestReading([sample(0,'2026-11-06T12:00:00Z')],now),null);
});

test('empty or denied reads stay unavailable; native errors are isolated and never trigger permission prompts',async()=>{
  let prompts=0;
  const api=backend({requestAuthorization:async()=>{prompts++;return true;},queryStatistics:async options=>{
    if(options.type===HEALTH_TYPES.steps)return {sum:4445};
    throw Error('denied');
  },queryCategorySamples:async()=>{throw Error('locked');}});
  const data=await readDashboardHealth(api,'ios',now);
  assert.equal(prompts,0);
  assert.equal(data.steps,4445);
  for(const key of ['distance','calories','exercise','stand','sleep','heartRate','restingHeartRate','weight'])assert.equal(data[key],null);
  assert.equal(data.errors.length,4);
  const empty=await readDashboardHealth(backend(),'ios',now);
  assert.equal(empty.steps,null);
  assert.equal(empty.exercise,null);
});

test('explicit permission request has only the nine required read types, no writes; completion is not a grant',async()=>{
  let options;
  const api=backend({requestAuthorization:async next=>{options=next;return false;}});
  assert.equal(await requestDashboardHealthAccess(api,'ios'),false);
  assert.equal(options.toRead.length,9);
  assert.deepEqual(options.toRead,DASHBOARD_READ_TYPES);
  assert.deepEqual(options.toShare,[]);
  await assert.rejects(requestDashboardHealthAccess(backend({requestAuthorization:async()=>{throw Error('cancelled');}}),'ios'),/cancelled/);
});

test('unavailable simulator, native availability errors and non-iOS never prompt or query',async()=>{
  let calls=0;
  for(const platform of ['ios','android','web']){
    const api=backend({isAvailable:()=>false,requestAuthorization:async()=>{calls++;},queryStatistics:async()=>{calls++;}});
    assert.equal(await requestDashboardHealthAccess(api,platform),false);
    assert.equal((await readDashboardHealth(api,platform,now)).steps,null);
  }
  assert.equal((await readDashboardHealth(backend({isAvailable:()=>{throw Error('module missing');}}),'ios',now)).steps,null);
  assert.equal(calls,0);
});

test('daily query failures can use an actual summary but never invent missing readings or query other dates as today',async()=>{
  const data=await readDashboardHealth(backend({queryActivitySummaries:async()=>[
    {date:'2000-01-01',appleExerciseTime:99,appleStandHours:12},
    {date:localDayKey(now),activeEnergyBurned:0,appleExerciseTime:0},
  ]}),'ios',now);
  assert.equal(data.calories,0);
  assert.equal(data.exercise,0);
  assert.equal(data.stand,null);
});

test('query identifiers and cumulative-sum option match the installed native library contract',async()=>{
  const {QuantityType,CategoryType,ActivitySummaryType,StatisticsOption}=await import('../node_modules/@appeeky/expo-healthkit/build/identifiers.js');
  assert.equal(StatisticsOption.cumulativeSum,8);
  assert.deepEqual(DASHBOARD_READ_TYPES,[QuantityType.stepCount,QuantityType.distanceWalkingRunning,QuantityType.activeEnergyBurned,QuantityType.appleExerciseTime,QuantityType.heartRate,QuantityType.restingHeartRate,QuantityType.bodyMass,CategoryType.sleepAnalysis,ActivitySummaryType.activitySummary]);
});

test('verified exercise statistics populate today in the seven-day trend even without an activity summary',async()=>{
  const data=await readDashboardHealth(backend({queryStatistics:async options=>options.type===HEALTH_TYPES.exercise?{sum:22}:{}}),'ios',now);
  assert.deepEqual(data.summaries,[{date:localDayKey(now),appleExerciseTime:22}]);
});


test('sleep diagnostics distinguish missing, awake-only, outside-window and overlapping asleep samples',()=>{
  const from=new Date('2026-11-06T00:00:00Z');
  const to=new Date('2026-11-07T00:00:00Z');
  assert.deepEqual(classifySleep([],from,to),{hours:null,status:'no-samples'});
  assert.equal(classifySleep([sample(0,from,to),sample(2,from,to)],from,to).status,'no-asleep-samples');
  assert.equal(classifySleep([sample(3,'2026-11-04T22:00:00Z','2026-11-05T06:00:00Z')],from,to).status,'outside-window');
  assert.deepEqual(classifySleep([
    sample(1,'2026-11-05T23:00:00Z','2026-11-06T06:00:00Z'),
    sample(3,'2026-11-06T01:00:00Z','2026-11-06T04:00:00Z'),
    sample(5,'2026-11-06T04:00:00Z','2026-11-06T06:00:00Z'),
  ],from,to),{hours:6,status:'available'});
});

test('sleep query failure stays unavailable while independent verified readings survive',async()=>{
  const data=await readDashboardHealth(backend({
    queryCategorySamples:async()=>{throw Error('locked');},
    queryStatistics:async options=>options.type===HEALTH_TYPES.steps?{sum:4445}:{},
  }),'ios',now);
  assert.equal(data.sleep,null);
  assert.equal(data.sleepStatus,'query-error');
  assert.equal(data.steps,4445);
});

test('Stand only uses the current-day activity summary, never exercise minutes',async()=>{
  const data=await readDashboardHealth(backend({
    queryStatistics:async()=>({sum:120}),
    queryActivitySummaries:async()=>[{date:localDayKey(now),appleExerciseTime:120,appleStandHours:3}],
  }),'ios',now);
  assert.equal(data.stand,3);
  const missing=await readDashboardHealth(backend({queryStatistics:async()=>({sum:120})}),'ios',now);
  assert.equal(missing.stand,null);
});

test('Android Health Connect reads supported metrics without Apple-only summaries or ring semantics',async()=>{
  const calls=[];
  const api=backend({
    queryStatistics:async options=>{calls.push(options.type);return {sum:options.type===HEALTH_TYPES.steps?1200:options.type===HEALTH_TYPES.distance?1600:options.type===HEALTH_TYPES.calories?240:null};},
    queryActivitySummaries:async()=>{throw Error('Apple-only API must not be called on Android');},
  });
  assert.equal(healthAvailable(api,'android'),true);
  const data=await readDashboardHealth(api,'android',now);
  assert.equal(data.steps,1200);assert.equal(data.distance,1600/1609.344);assert.equal(data.calories,240);
  assert.equal(data.exercise,null);assert.equal(data.stand,null);assert.deepEqual(data.summaries,[]);
  assert.equal(calls.includes(HEALTH_TYPES.exercise),false);
  assert.equal(calls.includes(HEALTH_TYPES.summary),false);
});

test('Android consent requests only declared foreground Health Connect reads and never requests history access',async()=>{
  let requested;
  const api=backend({requestPermissions:async permissions=>{requested=[...permissions];return permissions.slice(0,2);}});
  assert.equal(await requestDashboardHealthAccess(api,'android'),true);
  assert.deepEqual(requested,HEALTH_CONNECT_PERMISSION_NAMES);
  assert.ok(!requested.includes('android.permission.health.READ_HEALTH_DATA_HISTORY'));
  assert.equal(await requestDashboardHealthAccess(backend(),'android'),false,'missing raw Android permission API fails closed');
});

test('Android workout time requires exercise access and counts only unique recorded minutes today',async()=>{
  const {from}=dailyWindow(now);
  const minutes=(date,offset)=>new Date(date.getTime()+offset*60_000);
  let reads=0;
  const queryWorkouts=async options=>{
    reads++;
    assert.ok(options.from<from);
    assert.equal(options.to.getTime(),now.getTime());
    return [
      {startDate:minutes(from,-10),endDate:minutes(from,15)},
      {startDate:minutes(from,10),endDate:minutes(from,25)},
      {startDate:minutes(from,10),endDate:minutes(from,25)},
      {startDate:minutes(now,-5),endDate:minutes(now,5)},
    ];
  };
  const denied=await readDashboardHealth(backend({getGrantedPermissions:async()=>[],queryWorkouts}),'android',now);
  assert.equal(denied.exercise,null);
  assert.equal(reads,0);
  const granted=await readDashboardHealth(backend({getGrantedPermissions:async()=>['android.permission.health.READ_EXERCISE'],queryWorkouts}),'android',now);
  assert.equal(granted.exercise,30);
  assert.deepEqual(granted.summaries,[]);
  assert.equal(reads,1);
});

test('health connection preference is member scoped without storing health readings',()=>{
  assert.notEqual(dashboardHealthAccessKey('member-a'),dashboardHealthAccessKey('member-b'));
  assert.match(dashboardHealthAccessKey('member-a'),/member-a$/);
});

test('legacy Dashboard Health consent migrates only to the explicitly designated owner account',async()=>{
  const values=new Map([['soulanova-dashboard-health-read-v2','true']]);
  const storage={getItem:async key=>values.get(key)??null,setItem:async(key,value)=>values.set(key,value)};
  assert.equal(await restoreDashboardHealthAccess(storage,'owner-id','owner-id'),true);
  assert.equal(values.get(dashboardHealthAccessKey('owner-id')),'true');
  assert.equal(await restoreDashboardHealthAccess(storage,'other-id','owner-id'),false);
  assert.equal(values.has(dashboardHealthAccessKey('other-id')),false);
  assert.equal(await restoreDashboardHealthAccess(storage,'owner-id',null),true);
});

test('returning beta members restore their own Health access on either screen without an owner ID',async()=>{
  const values=new Map([[dashboardHealthAccessKey('beta-member'),'true']]);
  const storage={
    getItem:async key=>values.get(key)??null,
    setItem:async()=>assert.fail('Restoring a saved member preference should not migrate legacy access'),
  };
  assert.equal(await restoreDashboardHealthAccess(storage,'beta-member',null),true);
  assert.equal(await restoreDashboardHealthAccess(storage,'beta-member','owner-id'),true);
  assert.equal(await restoreDashboardHealthAccess(storage,'another-member',null),false);
  assert.equal(await restoreDashboardHealthAccess(storage,null,'owner-id'),false);
});
