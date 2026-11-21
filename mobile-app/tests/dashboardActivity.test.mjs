import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  buildActivitySnapshot,
  buildSevenDayTrend,
  sumLoggedWorkoutMinutes,
  safeGoal,
  combineMemberSoulWalkHistory,
  countProgramsWithActivity,
  programProgressSummary,
  additionalMetricGoalLabel,
} from '../dashboardActivity.ts';

const today = new Date(2026, 10, 6, 12);
const todayKey = '2026-11-06';
const summary = {
  date: todayKey,
  activeEnergyBurned: 240,
  appleExerciseTime: 26,
  appleStandHours: 8,
  activeEnergyBurnedGoal: 500,
  appleExerciseTimeGoal: 30,
  appleStandHoursGoal: 12,
};
const workouts = [
  { id: 'a', workout_name: 'Tai Chi', category: 'Tai Chi', duration_minutes: 20, completed_at: '2026-11-06T11:00:00' },
  { id: 'a', workout_name: 'Tai Chi duplicate query row', category: 'Tai Chi', duration_minutes: 20, completed_at: '2026-11-06T11:00:00' },
  { id: 'b', workout_name: 'Guided Meditation', category: 'Meditation', duration_minutes: 10, completed_at: '2026-11-06T10:00:00' },
  { id: 'c', workout_name: 'Strength', category: 'Strength', duration_minutes: 25, completed_at: '2026-11-05T10:00:00' },
];

test('HealthKit rings remain authoritative and are not added to Supabase workout minutes', () => {
  assert.deepEqual(buildActivitySnapshot(todayKey, summary, workouts, true), {
    source: 'apple-health',
    activeCalories: 240,
    exerciseMinutes: 26,
    standHours: 8,
  });
});

test('Soulanova fallback uses only unique completed workout rows and excludes meditation', () => {
  assert.equal(sumLoggedWorkoutMinutes(workouts, todayKey), 20);
  assert.deepEqual(buildActivitySnapshot(todayKey, null, workouts, true), {
    source: 'soulanova-workouts',
    activeCalories: null,
    exerciseMinutes: 20,
    standHours: null,
  });
});

test('unreadable metrics stay unavailable instead of becoming zero', () => {
  const result = buildActivitySnapshot(todayKey, {
    ...summary,
    activeEnergyBurned: Number.NaN,
    appleExerciseTime: -1,
    appleStandHours: undefined,
  }, workouts, true);
  assert.deepEqual(result, {
    source: 'apple-health',
    activeCalories: null,
    exerciseMinutes: null,
    standHours: null,
  });
});

test('seven-day trend uses one source and leaves missing HealthKit days unavailable', () => {
  const result = buildSevenDayTrend(today, [summary], workouts, true);
  assert.equal(result.source, 'apple-health');
  assert.equal(result.days.length, 7);
  assert.equal(result.days.at(-1).exerciseMinutes, 26);
  assert.equal(result.days[0].exerciseMinutes, null);
});

test('seven-day fallback shows saved workout minutes without importing SoulWalk or HealthKit totals', () => {
  const result = buildSevenDayTrend(today, [], workouts, true);
  assert.equal(result.source, 'soulanova-workouts');
  assert.equal(result.days.at(-1).exerciseMinutes, 20);
  assert.equal(result.days.at(-2).exerciseMinutes, 25);
});

test('goal values are constrained and invalid goals are rejected', () => {
  assert.equal(safeGoal(30, 5, 180), 30);
  assert.equal(safeGoal('12', 1, 24), 12);
  assert.equal(safeGoal(0, 1, 24), null);
  assert.equal(safeGoal(4.5, 1, 24), null);
});

test('saved walk metrics use unique sessions today and leave missing measurements unavailable', async () => {
  const {savedWalkMetrics} = await import('../dashboardActivity.ts');
  const walks = [
    {id:'w1',created_at:'2026-11-06T09:00:00',steps:1200,distance_miles:0.75},
    {id:'w1',created_at:'2026-11-06T09:00:00',steps:1200,distance_miles:0.75},
    {id:'w2',created_at:'2026-11-05T09:00:00',steps:9000,distance_miles:4},
    {id:'w3',created_at:'2026-11-06T10:00:00',steps:NaN,distance_miles:-2},
  ];
  assert.deepEqual(savedWalkMetrics(walks,todayKey),{steps:1200,distance:0.75});
  assert.deepEqual(savedWalkMetrics([],todayKey),{steps:null,distance:null});
  assert.deepEqual(savedWalkMetrics([{id:'zero',created_at:todayKey,steps:0}],todayKey),{steps:0,distance:null});
});

test('program progress isolates categories, deduplicates completed sessions, and rejects invalid duration', async () => {
  const {programProgress} = await import('../dashboardActivity.ts');
  assert.deepEqual(programProgress(workouts,'Tai Chi'),{count:1,minutes:20});
  assert.deepEqual(programProgress(workouts,'SoulStrength'),{count:1,minutes:25});
  assert.deepEqual(programProgress(workouts,'Yoga'),{count:0,minutes:null});
  assert.deepEqual(programProgress([{id:'bad',category:'Pilates',completed_at:todayKey,duration_minutes:-1},{id:'incomplete',category:'Pilates'}],'Pilates'),{count:1,minutes:null});
});

test('Freestyle history maps into SoulWalk progress with member isolation and minutes conversion',()=>{
 const guided=[{id:'guided-1',user_id:'member-a',created_at:'2026-11-06T09:00:00Z',duration_minutes:30,steps:1200,distance_miles:0.8}];
 const freestyle=[
  {id:'free-1',user_id:'member-a',activity_type:'walk',duration_seconds:1500,created_at:'2026-11-06T10:00:00Z',steps:900,distance_miles:0.6},
  {id:'private',user_id:'member-b',activity_type:'run',duration_seconds:1800,created_at:'2026-11-06T11:00:00Z'},
 ];
 assert.deepEqual(combineMemberSoulWalkHistory(guided,freestyle,'member-a'),[
  {id:'free-1',created_at:'2026-11-06T10:00:00Z',duration_minutes:25,steps:900,distance_miles:0.6},
  {id:'guided-1',user_id:'member-a',created_at:'2026-11-06T09:00:00Z',duration_minutes:30,steps:1200,distance_miles:0.8},
 ]);
 assert.deepEqual(combineMemberSoulWalkHistory(guided,freestyle,''),[]);
});

test('collapsed progress counts programs with activity and reports incomplete load states honestly',()=>{
 const programs=['SoulWalk','SoulStrength','Tai Chi','Meditation'];
 const sessions=[
  {id:'s1',category:'Strength',completed_at:'2026-11-06T11:00:00Z',duration_minutes:25},
  {id:'t1',category:'Tai Chi',completed_at:'2026-11-06T12:00:00Z',duration_minutes:20},
 ];
 const walks=[{id:'w1',created_at:'2026-11-06T09:00:00Z',duration_minutes:30}];
 assert.equal(countProgramsWithActivity(programs,sessions,walks),3);
 assert.equal(programProgressSummary('ready','ready',3),'3 programs with recorded activity');
 assert.equal(programProgressSummary('loading','ready',3),'Loading saved progress…');
 assert.equal(programProgressSummary('ready','error',3),'Saved progress unavailable');
 assert.equal(programProgressSummary('signed-out','ready',3),'Sign in to view saved progress');
});

test('Steps has one dedicated goal caption while other configured goals keep their labels',()=>{
 assert.equal(additionalMetricGoalLabel('steps',10000,'steps'),null);
 assert.equal(additionalMetricGoalLabel('exercise',45,'min'),'Daily goal · 45 min');
 assert.equal(additionalMetricGoalLabel('foodCalories',undefined,'kcal'),null);
});

test('dashboard progress details are accessible, collapsible, and retain the seven-day chart',()=>{
 const source=readFileSync(new URL('../DashboardScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/accessibilityState=\{\{expanded:progressExpanded\}\}/);
 assert.match(source,/onPress=\{\(\)=>setProgressExpanded\(value=>!value\)\}/);
 assert.match(source,/\{progressExpanded&&<>[\s\S]*?programs\.map\(program=>/);
 assert.match(source,/<TrendChart trend=\{trend\} provider=\{healthProvider\}\/>/);
});

test('dashboard reads both Guided and Freestyle history for the current member',()=>{
 const source=readFileSync(new URL('../DashboardScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/from\('soulwalk_sessions'\)[^\n]*\.eq\('user_id',userId\)/);
 assert.match(source,/from\('freestyle_sessions'\)[^\n]*\.eq\('user_id',userId\)/);
 assert.match(source,/combineMemberSoulWalkHistory\(/);
});

test('combined dashboard history handles empty history', async () => {
  const {combineMemberWorkoutHistory,isMissingWorkoutSessionsTable} = await import('../dashboardActivity.ts');
  assert.deepEqual(combineMemberWorkoutHistory([], [], 'member-a'), []);
  assert.deepEqual(combineMemberWorkoutHistory([{id:'private',user_id:'member-a'}], [], ''), []);
  assert.equal(isMissingWorkoutSessionsTable({code:'PGRST205',message:"Could not find the table 'public.workout_sessions' in the schema cache"}),true);
  assert.equal(isMissingWorkoutSessionsTable({code:'42501',message:'permission denied'}),false);
  assert.equal(isMissingWorkoutSessionsTable({code:'PGRST205',message:"Could not find the table 'public.strength_workout_completions'"}),false);
});

test('combined totals count each regular and SoulStrength completion once', async () => {
  const {combineMemberWorkoutHistory, programProgress} = await import('../dashboardActivity.ts');
  const history=combineMemberWorkoutHistory(
    [
      {id:'session-1',user_id:'member-a',category:'Tai Chi',duration_minutes:20,completed_at:'2026-11-06T10:00:00Z'},
      {id:'session-1',user_id:'member-a',category:'Tai Chi',duration_minutes:20,completed_at:'2026-11-06T10:00:00Z'},
    ],
    [
      {completion_id:'strength-1',user_id:'member-a',workout_title:'Strength Foundations',duration_minutes:35,completed_at:'2026-11-06T11:00:00Z'},
      {completion_id:'strength-1',user_id:'member-a',workout_title:'Strength Foundations',duration_minutes:35,completed_at:'2026-11-06T11:00:00Z'},
      {completion_id:'strength-2',user_id:'member-a',workout_title:'Strength Foundations',duration_minutes:40,completed_at:'2026-11-07T11:00:00Z'},
    ],
    'member-a',
  );
  assert.equal(history.length,3);
  assert.deepEqual(programProgress(history,'Tai Chi'),{count:1,minutes:20});
  assert.deepEqual(programProgress(history,'Strength'),{count:2,minutes:75});
});

test('combined dashboard history filters both sources to the authenticated member', async () => {
  const {combineMemberWorkoutHistory, programProgress} = await import('../dashboardActivity.ts');
  const history=combineMemberWorkoutHistory(
    [
      {id:'session-a',user_id:'member-a',category:'Yoga',duration_minutes:15,completed_at:'2026-11-06'},
      {id:'session-b',user_id:'member-b',category:'Tai Chi',duration_minutes:60,completed_at:'2026-11-06'},
    ],
    [
      {completion_id:'strength-a',user_id:'member-a',workout_title:'Foundations',duration_minutes:30,completed_at:'2026-11-06'},
      {completion_id:'strength-b',user_id:'member-b',workout_title:'Private workout',duration_minutes:90,completed_at:'2026-11-06'},
    ],
    'member-a',
  );
  assert.equal(history.length,2);
  assert.deepEqual(programProgress(history,'Strength'),{count:1,minutes:30});
  assert.deepEqual(programProgress(history,'Tai Chi'),{count:0,minutes:null});
});

test('a high-confidence legacy Strength duplicate is counted once across sources', async () => {
  const {combineMemberWorkoutHistory,programProgress} = await import('../dashboardActivity.ts');
  const at='2026-11-06T11:00:00.000Z';
  const history=combineMemberWorkoutHistory(
    [{id:'legacy-strength',user_id:'member-a',category:'Strength',workout_name:'Strength Foundations',duration_minutes:35,completed_at:at}],
    [{completion_id:'strength-new',user_id:'member-a',workout_title:'Strength Foundations',duration_minutes:35,completed_at:'2026-11-06T11:00:30.000Z'}],
    'member-a',
  );
  assert.equal(history.length,1);
  assert.deepEqual(programProgress(history,'Strength'),{count:1,minutes:35});
});
