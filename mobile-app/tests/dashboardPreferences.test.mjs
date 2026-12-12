import test from 'node:test';
import assert from 'node:assert/strict';
import {HEALTH_CARDS,defaultDashboardPreferences,normalizeDashboardPreferences,moveDashboardCard,loadDashboardPreferences,saveDashboardPreferences,dashboardPreferencesKey} from '../dashboardPreferences.ts';
const memory=()=>{const data=new Map();return {data,getItem:async key=>data.get(key)??null,setItem:async(key,value)=>{data.set(key,value);}};};

test('recommended defaults show six member-selected cards, preserve optional cards and rings without shared mutable arrays',()=>{
 const first=defaultDashboardPreferences(),next=defaultDashboardPreferences();
 assert.equal(first.rings,true);assert.equal(first.order.length,14);assert.deepEqual(first.order.slice(0,6),['steps','heartRate','foodCalories','protein','carbs','exercise']);assert.deepEqual(first.hidden,['fat','distance','weight','bmi','bloodPressure','sleep','activeCalories','restingHeartRate']);assert.equal(first.units,'us');assert.deepEqual(first.goals,{});
 first.order.reverse();first.hidden.push('steps');assert.deepEqual(next.order,HEALTH_CARDS.map(card=>card.id));assert.equal(next.hidden.length,8);
});
test('ordering is stable, deduplicates unknown cards, and includes newly supported cards',()=>{
 const prefs=normalizeDashboardPreferences({version:1,order:['weight','unknown','weight','steps'],hidden:['sleep','invented','sleep'],goals:{steps:8000,stand:99}});
 assert.deepEqual(prefs.order.slice(0,2),['weight','steps']);assert.equal(new Set(prefs.order).size,14);assert.deepEqual(prefs.hidden,['sleep']);assert.deepEqual(prefs.goals,{steps:8000});
 const moved=moveDashboardCard(prefs,'steps',-1);assert.equal(moved.order[0],'steps');assert.equal(prefs.order[0],'weight');
 assert.equal(moveDashboardCard(moved,'steps',-1),moved);
});
test('member preferences survive reopening and stay isolated from another member and guests',async()=>{
 const storage=memory();const prefs={...defaultDashboardPreferences(),rings:false,hidden:['sleep'],goals:{steps:9000,movement:650}};
 prefs.order=moveDashboardCard(prefs,'heartRate',-1).order;
 await saveDashboardPreferences(storage,'member-A',prefs);
 assert.deepEqual(await loadDashboardPreferences(storage,'member-A'),prefs);
 assert.deepEqual(await loadDashboardPreferences(storage,'member-B'),defaultDashboardPreferences());
 assert.notEqual(dashboardPreferencesKey('member-A'),dashboardPreferencesKey('member-B'));
 assert.throws(()=>dashboardPreferencesKey(''),/Sign in/);
 assert.deepEqual([...storage.data.keys()],[dashboardPreferencesKey('member-A')]);
});
test('restore recommended defaults clears custom layout and goals persistently',async()=>{
 const storage=memory();await saveDashboardPreferences(storage,'A',{...defaultDashboardPreferences(),hidden:['steps'],rings:false,goals:{steps:7000}});
 await saveDashboardPreferences(storage,'A',defaultDashboardPreferences());
 assert.deepEqual(await loadDashboardPreferences(storage,'A'),defaultDashboardPreferences());
});
test('legacy goals migrate for the same member only; malformed or unsupported schemas use defaults',async()=>{
 const storage=memory();storage.data.set('soulanova-dashboard-goals-v1:A',JSON.stringify({movement:650,exercise:45,stand:10}));
 assert.deepEqual((await loadDashboardPreferences(storage,'A')).goals,{movement:650,exercise:45,stand:10});
 assert.deepEqual((await loadDashboardPreferences(storage,'B')).goals,{});
 storage.data.set(dashboardPreferencesKey('A'),'{bad');assert.deepEqual(await loadDashboardPreferences(storage,'A'),defaultDashboardPreferences());
 assert.deepEqual(normalizeDashboardPreferences({version:9,hidden:['steps']}),defaultDashboardPreferences());
});
test('storage failure is surfaced instead of claiming preferences persisted',async()=>{
 await assert.rejects(saveDashboardPreferences({setItem:async()=>{throw Error('disk full');}},'A',defaultDashboardPreferences()),/disk full/);
});

test('legacy active-calorie card preference migrates without replacing it with calories eaten',()=>{
 const migrated=normalizeDashboardPreferences({version:1,order:['calories','steps'],hidden:['calories'],goals:{steps:7500}});
 assert.equal(migrated.order[0],'activeCalories');assert.equal(migrated.hidden[0],'activeCalories');assert.equal(migrated.goals.steps,7500);
 assert.ok(migrated.order.includes('foodCalories'));
});
