import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source=fs.readFileSync(path.resolve('healthConnectWorkouts.ts'),'utf8');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {uniqueImportedWorkouts,HEALTH_CONNECT_EXERCISE_PERMISSION,healthConnectWorkoutAccessKey}=mod.exports;

test('imported Health Connect workouts deduplicate stable IDs, reject malformed rows, sort newest and cap results',()=>{
 const rows=[
  {uuid:'old',startDate:'2026-01-01T00:00:00Z',endDate:'2026-01-01T00:30:00Z',duration:1800,sourceName:'Garmin Connect'},
  {uuid:'new',startDate:'2026-02-01T00:00:00Z',endDate:'2026-02-01T00:20:00Z',duration:1200,sourceName:'Samsung Health'},
  {uuid:'new',startDate:'2026-02-01T00:00:00Z',endDate:'2026-02-01T00:20:00Z',duration:1200,sourceName:'Duplicate copy'},
  {uuid:'same-activity-copy',startDate:'2026-02-01T00:00:00Z',endDate:'2026-02-01T00:20:00Z',duration:1200,sourceName:'Another app'},
  {uuid:'bad',startDate:'not-a-date',endDate:'2026-02-01T00:20:00Z',duration:10},
  {uuid:'negative',startDate:'2026-02-01T00:00:00Z',endDate:'2026-02-01T00:20:00Z',duration:-1},
 ];
 assert.deepEqual(uniqueImportedWorkouts(rows).map(row=>row.uuid),['new','old']);
 assert.deepEqual(uniqueImportedWorkouts(rows,1).map(row=>row.uuid),['new']);
});

test('workout history uses the narrow Health Connect exercise read permission',()=>{
 assert.equal(HEALTH_CONNECT_EXERCISE_PERMISSION,'android.permission.health.READ_EXERCISE');
 assert.notEqual(healthConnectWorkoutAccessKey('member-a'),healthConnectWorkoutAccessKey('member-b'));
});
