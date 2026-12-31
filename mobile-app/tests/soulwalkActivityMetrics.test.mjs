import test from 'node:test';
import assert from 'node:assert/strict';
import {METERS_PER_MILE, addSplitProgress, appendRouteFixes, completedSplits, emptyRoute, emptySplits, heartRateSummary} from '../soulwalkActivityMetrics.ts';

const fix=(longitude,timestamp,altitude=100)=>({latitude:40,longitude,timestamp,altitude,altitudeAccuracy:5,accuracy:8});

test('GPS retains both route legs and excludes the distance and time during a pause',()=>{
 const first=appendRouteFixes(emptyRoute(),[fix(-74,1000),fix(-73.99,101000,110)]);
 const paused={...first,lastFix:null,elevationAnchor:null};
 const resumed=appendRouteFixes(paused,[fix(-73.51,800000,230),fix(-73.5,900000,220),fix(-73.49,1000000,225)],900000);
 assert.equal(resumed.legs.length,2);
 assert.equal(resumed.seconds,200);
 assert.equal(resumed.elevationGainMeters,15);
 assert.ok(resumed.meters>1609&&resumed.meters<1900);
 assert.equal(resumed.splits.length,1);
 assert.equal(first.legs[0].length,2);
});

test('a stale, inaccurate or implausible GPS fix cannot add a false segment',()=>{
 const good=appendRouteFixes(emptyRoute(),[fix(-74,1000),fix(-73.9999,7000)]);
 const checked=appendRouteFixes(good,[fix(-73.9998,6000),{...fix(-73.9995,8000),accuracy:150},fix(-70,9000)]);
 assert.equal(checked.meters,good.meters);
 assert.equal(checked.legs[0].length,2);
});

test('cumulative Watch or GPS readings interpolate full miles and preserve a partial finish',()=>{
 let splits=addSplitProgress(emptySplits(),METERS_PER_MILE*0.7,420);
 splits=addSplitProgress(splits,METERS_PER_MILE*2.5,1500);
 assert.deepEqual(completedSplits(splits,false).map(split=>Math.round(split.seconds)),[600,600]);
 assert.deepEqual(completedSplits(splits,true).map(split=>[split.miles,Math.round(split.seconds)]),[[1,600],[1,600],[0.5,300]]);
 assert.equal(addSplitProgress(splits,METERS_PER_MILE*2,1800),splits);
});

test('heart rate zones never assign time across pauses or missing readings',()=>{
 const intervals=[{start:1000,end:60000},{start:100000,end:140000}];
 const readings=[{at:2000,bpm:110},{at:7000,bpm:170},{at:47000,bpm:140},{at:70000,bpm:200},{at:105000,bpm:170},{at:115000,bpm:175}];
 const summary=heartRateSummary(readings,intervals,190);
 assert.deepEqual(summary.zoneSeconds,[5,0,0,10,0]);
 assert.equal(summary.maxHeartRate,175);
 assert.equal(heartRateSummary(readings,intervals,null).zoneSeconds.every(seconds=>seconds===0),true);
 assert.equal(heartRateSummary([],intervals,null).averageBpm,null);
});
