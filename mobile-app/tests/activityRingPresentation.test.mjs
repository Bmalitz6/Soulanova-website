import test from 'node:test';
import assert from 'node:assert/strict';
import {activityRingGoals,activityRingReadings,activityRingDescription,DEFAULT_ACTIVITY_GOALS} from '../activityRingPresentation.ts';

test('Home and Dashboard use member goals before actual Health goals and recommended defaults',()=>{
 const summary={date:'2026-11-06',activeEnergyBurnedGoal:600,appleExerciseTimeGoal:40,appleStandHoursGoal:10};
 assert.deepEqual(activityRingGoals({movement:700,steps:9000},summary),{movement:700,exercise:40,stand:10,steps:9000});
 assert.deepEqual(activityRingGoals({},null),DEFAULT_ACTIVITY_GOALS);
 assert.deepEqual(activityRingGoals({movement:-1,exercise:Infinity,stand:25,steps:0},null),DEFAULT_ACTIVITY_GOALS);
});

test('only current-day verified Health totals populate the rings, including genuine zeros',()=>{
 const readings={dayKey:'2026-11-06',calories:125,exercise:8,stand:2};
 assert.deepEqual(activityRingReadings('2026-11-06',readings),{source:'apple-health',activeCalories:125,exerciseMinutes:8,standHours:2});
 assert.deepEqual(activityRingReadings('2026-11-07',readings),{source:'apple-health',activeCalories:null,exerciseMinutes:null,standHours:null});
 const missing=activityRingReadings('2026-11-06',{...readings,calories:0,exercise:NaN,stand:null});
 assert.equal(missing.activeCalories,0);assert.equal(missing.exerciseMinutes,null);assert.equal(missing.standHours,null);
});

test('single hero accessibility label includes real progress, goal units and explicit missing readings',()=>{
 const description=activityRingDescription({source:'apple-health',activeCalories:100,exerciseMinutes:0,standHours:null},DEFAULT_ACTIVITY_GOALS);
 assert.match(description,/Movement: 100 kcal, goal 500 kcal/);
 assert.match(description,/Exercise: 0 minutes, goal 30 minutes/);
 assert.match(description,/Stand: unavailable, goal 12 hours/);
});
