import test from 'node:test';
import assert from 'node:assert/strict';
import {APPROVED_PROGRAMS,findApprovedProgram} from '../programLineup.ts';
import {programProgress} from '../dashboardActivity.ts';

test('active lineup contains all current programs and retires only Pilates',()=>{
 assert.deepEqual(APPROVED_PROGRAMS.map(program=>program.title),['SoulWalk','SoulStrength','SoulFuel','Tai Chi','Yoga','Stretching','Meditation']);
 for(const removed of ['Pilates','Boot Camp','Bootcamp'])assert.equal(findApprovedProgram(removed),undefined);
});

test('available program screens are navigable while unimplemented programs remain placeholders',()=>{
 assert.deepEqual(APPROVED_PROGRAMS.filter(program=>program.screen!==null).map(program=>[program.title,program.screen]),[['SoulWalk','walk'],['SoulStrength','strength'],['SoulFuel','fuel'],['Tai Chi','taichi'],['Stretching','stretching'],['Meditation','meditation']]);
 assert.equal(findApprovedProgram('Yoga').screen,null);
 assert.equal(findApprovedProgram('Yoga').image,'yoga');
 assert.equal(findApprovedProgram('Stretching').image,null);
});

test('retired program history remains intact and cannot become another program’s progress',()=>{
 const history=[{id:'pilates',category:'Pilates',duration_minutes:25,completed_at:'2026-11-06T12:00:00Z'},
 {id:'boot',category:'Boot Camp',duration_minutes:40,completed_at:'2026-11-06T12:00:00Z'},
 {id:'stretch',category:'Stretching',duration_minutes:10,completed_at:'2026-11-06T12:00:00Z'}];
 const original=structuredClone(history);
 assert.deepEqual(programProgress(history,'Pilates'),{count:1,minutes:25});
 assert.deepEqual(programProgress(history,'Boot Camp'),{count:1,minutes:40});
 assert.deepEqual(programProgress(history,'Stretching'),{count:1,minutes:10});
 assert.deepEqual(programProgress(history,'SoulStrength'),{count:0,minutes:null});
 assert.deepEqual(history,original);
});
