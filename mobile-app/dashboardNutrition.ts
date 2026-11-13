import type {HealthCardId} from './dashboardPreferences.ts';

export type DiaryEntry = {day?:unknown;calories?:unknown;protein?:unknown;carbs?:unknown;fat?:unknown};
export type NutritionTotals = {calories:number|null;protein:number|null;carbs:number|null;fat:number|null;entryCount:number};
export function memberScopedValue<T>(value:T,ownerId:string|null,currentUserId:string|null):T|null {
  return currentUserId!==null&&ownerId===currentUserId?value:null;
}
const finiteNonnegative=(value:unknown):number|null=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
export function localDiaryDay(date:Date){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');}

/** Sum only values that are actually logged for the selected local calendar day. */
export function nutritionTotalsForDay(entries:readonly DiaryEntry[],day:string):NutritionTotals|null {
  const todays=entries.filter(entry=>entry.day===day);
  if(!todays.length)return null;
  const sum=(key:'calories'|'protein'|'carbs'|'fat')=>{
    const values=todays.map(entry=>finiteNonnegative(entry[key])).filter((value):value is number=>value!==null);
    return values.length?values.reduce((total,value)=>total+value,0):null;
  };
  return {calories:sum('calories'),protein:sum('protein'),carbs:sum('carbs'),fat:sum('fat'),entryCount:todays.length};
}

export type LocalMeasurements={version:1;heightCm:number|null;weightKg:number|null;weightAt:string|null;systolic:number|null;diastolic:number|null;bloodPressureAt:string|null};
export const emptyLocalMeasurements=():LocalMeasurements=>({version:1,heightCm:null,weightKg:null,weightAt:null,systolic:null,diastolic:null,bloodPressureAt:null});
export function memberMeasurementsKey(userId:string){if(!userId)throw Error('Member identity is required.');return `soulanova-dashboard-measurements-v1:${userId}`;}
export function normalizeLocalMeasurements(value:unknown):LocalMeasurements {
  if(!value||typeof value!=='object')return emptyLocalMeasurements();
  const input=value as Partial<LocalMeasurements>;
  const height=finiteNonnegative(input.heightCm),weight=finiteNonnegative(input.weightKg),sys=finiteNonnegative(input.systolic),dia=finiteNonnegative(input.diastolic);
  const validHeight=height!==null&&height>=80&&height<=250?height:null;
  const validWeight=weight!==null&&weight>=20&&weight<=500?weight:null;
  const validBp=sys!==null&&dia!==null&&sys>=50&&sys<=300&&dia>=30&&dia<=200?{systolic:Math.round(sys),diastolic:Math.round(dia)}:null;
  const date=typeof input.bloodPressureAt==='string'&&Number.isFinite(Date.parse(input.bloodPressureAt))?input.bloodPressureAt:null;
  const weightDate=typeof input.weightAt==='string'&&Number.isFinite(Date.parse(input.weightAt))?input.weightAt:null;
  return {version:1,heightCm:validHeight,weightKg:validWeight,weightAt:validWeight?weightDate:null,systolic:validBp?.systolic??null,diastolic:validBp?.diastolic??null,bloodPressureAt:validBp?date:null};
}
export function calculateBmi(weightKg:number|null,heightCm:number|null):number|null {
  if(typeof weightKg!=='number'||!Number.isFinite(weightKg)||weightKg<=0||typeof heightCm!=='number'||!Number.isFinite(heightCm)||heightCm<80||heightCm>250)return null;
  const meters=heightCm/100;
  return Math.round((weightKg/(meters*meters))*10)/10;
}
export function displayWeight(kg:number|null,units:'us'|'metric'):number|null {
  if(typeof kg!=='number'||!Number.isFinite(kg)||kg<=0)return null;
  return units==='us'?Math.round(kg*2.2046226218*10)/10:Math.round(kg*10)/10;
}
export function displayHeight(cm:number|null,units:'us'|'metric'):string|null {
  if(typeof cm!=='number'||!Number.isFinite(cm)||cm<80||cm>250)return null;
  if(units==='metric')return `${Math.round(cm)} cm`;
  const totalInches=Math.round(cm/2.54),feet=Math.floor(totalInches/12),inches=totalInches%12;
  return `${feet} ft ${inches} in`;
}

export function cardUnit(id:HealthCardId,units:'us'|'metric') {
  const unitsById:Partial<Record<HealthCardId,{us:string;metric:string}>>={distance:{us:'mi',metric:'km'},weight:{us:'lb',metric:'kg'}};
  const fixedUnits:Record<HealthCardId,string>={steps:'steps',heartRate:'bpm',foodCalories:'kcal',protein:'g',carbs:'g',fat:'g',exercise:'min',distance:'mi',weight:'kg',bmi:'',bloodPressure:'mmHg',sleep:'hr',activeCalories:'kcal',restingHeartRate:'bpm'};
  return unitsById[id]?.[units]??fixedUnits[id];
}
