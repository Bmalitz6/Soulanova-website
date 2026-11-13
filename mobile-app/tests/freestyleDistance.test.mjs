import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectFreestyleDistance} from '../freestyleDistance.ts';

const base={currentSessionId:'session-a',watchSessionId:null,watchState:null,watchMiles:null,gpsEnabled:true,gpsMiles:0.42,healthMiles:null};

test('mirrored Watch distance is authoritative over concurrent iPhone GPS without adding the two',()=>{
 const selected=selectFreestyleDistance({...base,watchSessionId:'session-a',watchState:'active',watchMiles:0.19,gpsMiles:0.42});
 assert.equal(selected.miles,0.19);assert.equal(selected.source,'watch');assert.equal(selected.storageSource,'health');
});

test('iPhone-only tracking continues to use GPS distance',()=>{
 const selected=selectFreestyleDistance(base);
 assert.equal(selected.miles,0.42);assert.equal(selected.source,'gps');assert.equal(selected.storageSource,'gps');
});

test('a mismatched Watch session never replaces the current walk distance',()=>{
 const selected=selectFreestyleDistance({...base,watchSessionId:'session-b',watchState:'active',watchMiles:4});
 assert.equal(selected.miles,0.42);assert.equal(selected.source,'gps');
});

test('a confirmed Watch session with missing Watch distance stays unavailable instead of showing phone GPS as Watch data',()=>{
 const selected=selectFreestyleDistance({...base,watchSessionId:'session-a',watchState:'active',watchMiles:null});
 assert.equal(selected.miles,null);assert.equal(selected.source,'watch');
});

test('completed Watch distance remains selected for summary and member history',()=>{
 const selected=selectFreestyleDistance({...base,watchSessionId:'session-a',watchState:'completed',watchMiles:0.19,gpsMiles:0});
 assert.equal(selected.miles,0.19);assert.equal(selected.storageSource,'health');
});

test('the workout UI labels the selected source and saves the same selected distance once',()=>{
 const source=readFileSync(new URL('../FreeWalkScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/Distance · \{selectedDistance\.label\}/);
 assert.match(source,/distance_miles:selectedDistance\.miles,distance_source:selectedDistance\.storageSource/);
 assert.match(source,/DISTANCE · \{selectedDistance\.label\.toUpperCase\(\)\}/);
 assert.doesNotMatch(source,/distance_miles:[^\n]*gpsMiles[^\n]*results/);
 assert.match(source,/if\(result\.snapshot\)watchSnapshotHandler\.current\(result\.snapshot\)/);
});
