import {NativeModules,Platform,AppState} from 'react-native';
import type {DeliveredGroup,DeliveryClass} from './realCourseOutline';
import type {WatchDeliveryResult} from './watchDemo';
import {nextRoundRevision} from './roundWatch';
export type PermittedWatchMetadata=Readonly<{sourceClass:DeliveryClass;expiresAt:number;courseName:string;hole:number;par:number|null;referenceYardage:number|null;attribution:string}>;
// Extract synchronously: pending native/auth promises must never retain course coordinate arrays.
export function preparePermittedWatchMetadata(group:DeliveredGroup,holeNumber:number,courseId?:string|number,teeId?:string|number):PermittedWatchMetadata|null{
 const course=courseId===undefined?group.courses[0]:group.courses.find(c=>c.id===courseId),tee=teeId===undefined?course?.tees[0]:course?.tees.find(t=>t.id===teeId),hole=tee?.holes.find(h=>h.number===holeNumber);
 if(!course||!tee||!hole||course.name.length>80)return null;
 return Object.freeze({sourceClass:group.sourceClass,expiresAt:group.expiresAt,courseName:course.name,hole:hole.number,par:hole.par,referenceYardage:hole.publishedYardage,attribution:group.attribution});
}
// Only explicitly permitted derived metadata. No geometry, tokens, storage or GPS ownership change.
export function sendPermittedWatchRound(group:DeliveredGroup,holeNumber:number,courseId?:string|number,teeId?:string|number,isCurrent:()=>boolean=()=>true):Promise<WatchDeliveryResult>{
 const value=preparePermittedWatchMetadata(group,holeNumber,courseId,teeId);return value?sendPermittedWatchMetadata(value,isCurrent):Promise.resolve({accepted:false,reason:'selection-unavailable'});
}
export async function sendPermittedWatchMetadata(value:PermittedWatchMetadata,isCurrent:()=>boolean):Promise<WatchDeliveryResult>{
 if(!__DEV__||Platform.OS!=='ios'||!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(value.sourceClass)||!Number.isFinite(value.expiresAt)||value.expiresAt<=Date.now()||value.expiresAt>Date.now()+600000)return{accepted:false,reason:'round-expired'};
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;if(typeof bridge?.sendGolfDemo!=='function')return{accepted:false,reason:'native-bridge-missing'};
 try{
  if(typeof bridge.status==='function'){const s=await bridge.status();if(s.activated!==true)return{accepted:false,reason:'watch-activating'};if(s.paired!==true)return{accepted:false,reason:'watch-not-paired'};if(s.appInstalled!==true)return{accepted:false,reason:'watch-app-missing'};if(s.reachable!==true)return{accepted:false,reason:'watch-unreachable'};}
  if(AppState.currentState!=='active'||!isCurrent())return{accepted:false,reason:'member-or-lifecycle-changed'};
  if(value.expiresAt<=Date.now())return{accepted:false,reason:'round-expired'};
  const reply=await bridge.sendGolfDemo({type:'golf-permitted-round-v1',schema:1,action:'upsert',sourceClass:value.sourceClass,revision:nextRoundRevision(),sentAt:Date.now(),roundId:'DEV-round-'+value.expiresAt,courseName:value.courseName,hole:value.hole,par:value.par,referenceYardage:value.referenceYardage,referenceUnit:value.sourceClass==='SCHEMA_FIXTURE'?'yd':'source',retainUntil:value.expiresAt,attribution:value.attribution}) as WatchDeliveryResult;
  return reply.accepted?{accepted:true}:{accepted:false,reason:reply.reason==='unreachable'?'watch-unreachable':reply.reason==='delivery-failed'?'message-delivery-failed':'watch-rejected'};
 }catch{return{accepted:false,reason:'message-delivery-failed'};}
}
// Read-only existing bridge diagnostics. Reachability is not a hole acknowledgment.
export async function readPermittedWatchConnection():Promise<{ready:boolean;reason?:string}>{
 if(!__DEV__||Platform.OS!=='ios')return{ready:false,reason:'development-only'};
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;if(typeof bridge?.status!=='function')return{ready:false,reason:'native-bridge-missing'};
 try{const s=await bridge.status();if(s.activated!==true)return{ready:false,reason:'watch-activating'};if(s.paired!==true)return{ready:false,reason:'watch-not-paired'};if(s.appInstalled!==true)return{ready:false,reason:'watch-app-missing'};if(s.reachable!==true)return{ready:false,reason:'watch-unreachable'};return{ready:true};}catch{return{ready:false,reason:'status-unavailable'};}
}
