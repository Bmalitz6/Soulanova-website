import {NativeModules,Platform} from 'react-native';
import type {DeliveredGroup} from './realCourseOutline';
import {nextRoundRevision} from './roundWatch';
// Only explicitly permitted derived metadata. No geometry/identity/token/course dataset persisted or queued.
export async function sendPermittedWatchRound(group:DeliveredGroup,holeNumber:number,courseId?:string|number,teeId?:string|number){
 if(!__DEV__||Platform.OS!=='ios'||!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(group.sourceClass)||!Number.isFinite(group.expiresAt)||group.expiresAt<=Date.now()||group.expiresAt>Date.now()+600000)return{accepted:false};
 const course=courseId===undefined?group.courses[0]:group.courses.find(c=>c.id===courseId),tee=teeId===undefined?course?.tees[0]:course?.tees.find(t=>t.id===teeId),hole=tee?.holes.find(h=>h.number===holeNumber);
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;if(!course||!tee||!hole||course.name.length>80||typeof bridge?.sendGolfDemo!=='function')return{accepted:false};
 try{return await bridge.sendGolfDemo({type:'golf-permitted-round-v1',schema:1,action:'upsert',sourceClass:group.sourceClass,revision:nextRoundRevision(),sentAt:Date.now(),roundId:'DEV-round-'+group.expiresAt,courseName:course.name,hole:hole.number,par:hole.par,referenceYardage:hole.publishedYardage,referenceUnit:group.sourceClass==='SCHEMA_FIXTURE'?'yd':'source',retainUntil:group.expiresAt,attribution:group.attribution}) as {accepted:boolean};}catch{return{accepted:false};}
}
