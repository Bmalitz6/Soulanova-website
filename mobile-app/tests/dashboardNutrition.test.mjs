import test from 'node:test';
import assert from 'node:assert/strict';
import {nutritionTotalsForDay,memberScopedValue,memberMeasurementsKey,normalizeLocalMeasurements,calculateBmi,displayWeight,displayHeight,cardUnit,localDiaryDay} from '../dashboardNutrition.ts';

test('nutrition totals use only entries for the selected day and preserve unknown nutrient values',()=>{
 const totals=nutritionTotalsForDay([
  {day:'2026-11-10',calories:300,protein:10,carbs:20,fat:null},
  {day:'2026-11-10',calories:null,protein:5,carbs:0,fat:3},
  {day:'2026-11-09',calories:900,protein:20,carbs:30,fat:10},
 ],'2026-11-10');
 assert.deepEqual(totals,{calories:300,protein:15,carbs:20,fat:3,entryCount:2});
 assert.equal(nutritionTotalsForDay([{day:'2026-11-09',calories:10}],'2026-11-10'),null);
 assert.deepEqual(nutritionTotalsForDay([{day:'2026-11-10',calories:null}],'2026-11-10'),{calories:null,protein:null,carbs:null,fat:null,entryCount:1});
});

test('manual measurement records are member-scoped, validated and distinguish missing values',()=>{
 assert.notEqual(memberMeasurementsKey('member-a'),memberMeasurementsKey('member-b'));
 assert.throws(()=>memberMeasurementsKey(''),/Member identity/);
 assert.deepEqual(normalizeLocalMeasurements({heightCm:172,weightKg:70,weightAt:'2026-11-10T13:00:00Z',systolic:122,diastolic:81,bloodPressureAt:'2026-11-10T14:00:00Z'}),{version:1,heightCm:172,weightKg:70,weightAt:'2026-11-10T13:00:00Z',systolic:122,diastolic:81,bloodPressureAt:'2026-11-10T14:00:00Z'});
 assert.deepEqual(normalizeLocalMeasurements({heightCm:10,weightKg:700,systolic:500,diastolic:10}),{version:1,heightCm:null,weightKg:null,weightAt:null,systolic:null,diastolic:null,bloodPressureAt:null});
 const value={calories:200};assert.equal(memberScopedValue(value,'A','A'),value);assert.equal(memberScopedValue(value,'A','B'),null);assert.equal(memberScopedValue(value,'A',null),null);
});

test('BMI and U.S./metric display conversions use actual weight and entered height only',()=>{
 assert.equal(calculateBmi(68,170),23.5);
 assert.equal(calculateBmi(null,170),null);assert.equal(calculateBmi(68,null),null);assert.equal(calculateBmi(0,170),null);
 assert.equal(displayWeight(70,'us'),154.3);assert.equal(displayWeight(70,'metric'),70);
 assert.equal(displayHeight(172.72,'us'),'5 ft 8 in');assert.equal(displayHeight(172.72,'metric'),'173 cm');
 assert.equal(cardUnit('distance','metric'),'km');assert.equal(cardUnit('weight','us'),'lb');
 assert.equal(localDiaryDay(new Date(2026,10,10,12)),'2026-11-10');
});
