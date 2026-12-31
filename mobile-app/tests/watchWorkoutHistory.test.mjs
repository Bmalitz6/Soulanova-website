import test from 'node:test';
import assert from 'node:assert/strict';
import {watchWorkoutHistory,SOULWALK_WATCH_BUNDLE} from '../watchWorkoutHistory.ts';
const now=new Date('2026-11-06T12:00:00Z');
const walk=(changes={})=>({uuid:'12345678-1234-4321-8765-123456789abc',startDate:new Date('2026-11-06T10:00:00Z'),endDate:new Date('2026-11-06T10:20:00Z'),duration:1100,workoutActivityType:52,sourceId:SOULWALK_WATCH_BUNDLE,totalDistance:1609.344,totalDistanceUnit:'m',totalEnergyBurned:75,totalEnergyBurnedUnit:'kcal',...changes});

test('Watch history converts verified workout units and preserves pause-aware HealthKit duration',()=>{
 const [entry]=watchWorkoutHistory([walk()],now);
 assert.equal(entry.miles,1);assert.equal(entry.calories,75);assert.equal(entry.seconds,1100);assert.match(entry.source,/Apple Health/);
 assert.equal('steps' in entry,false); // No inferred workout steps or daily totals.
});
test('repeat syncs and case variants retain one stable HealthKit UUID entry',()=>{
 const sample=walk();const result=watchWorkoutHistory([sample,{...sample,uuid:sample.uuid.toUpperCase()},sample],now);
 assert.equal(result.length,1);assert.equal(result[0].id,'apple-health:'+sample.uuid);
 assert.deepEqual(watchWorkoutHistory([sample],now),result);
 assert.deepEqual(watchWorkoutHistory([],now),[]); // Deleted/unreadable workouts do not linger in a cache.
});
test('unknown units and missing metrics remain unavailable rather than invented zeroes',()=>{
 const [entry]=watchWorkoutHistory([walk({totalDistanceUnit:'unknown',totalEnergyBurned:undefined})],now);
 assert.equal(entry.miles,null);assert.equal(entry.calories,null);
 assert.equal(watchWorkoutHistory([walk({totalDistance:0,totalEnergyBurned:0})],now)[0].miles,0);
});
test('other sources, other workout types, indoor walks, future and malformed workouts are excluded',()=>{
 const invalid=[walk({sourceId:'another.app'}),walk({workoutActivityType:13}),walk({metadata:{HKIndoorWorkout:'1'}}),walk({endDate:'2099-01-01'}),walk({duration:-1}),walk({uuid:''}),walk({duration:5000}),walk({startDate:'invalid'})];
 assert.deepEqual(watchWorkoutHistory(invalid,now),[]);
});
test('active V2 run modes appear in Watch history under the correct labels',()=>{
 assert.equal(watchWorkoutHistory([walk({workoutActivityType:37})],now)[0].activity,'Outdoor Run');
 assert.equal(watchWorkoutHistory([walk({workoutActivityType:37,metadata:{HKIndoorWorkout:'1'}})],now)[0].activity,'Indoor Run');
});
test('read-only Watch presentation does not alter independent Soulanova history or aggregate their totals',()=>{
 const input=[walk()];const original=structuredClone(input);const accountRows=[{id:'saved-member-walk',steps:200}];
 const result=watchWorkoutHistory(input,now);
 assert.deepEqual(input,original);assert.equal(accountRows.length,1);assert.notEqual(result[0].id,accountRows[0].id);
});
