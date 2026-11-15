import {NativeModules,Platform,AppState} from 'react-native';
import type {DeliveredGroup} from './realCourseOutline';
import type {WatchDeliveryResult} from './watchDemo';
import {nextRoundRevision} from './roundWatch';
// Only explicitly permitted derived metadata. No geometry/identity/token/course dataset persisted or queued.
export async function sendPermittedWatchRound(group:DeliveredGroup,holeNumber:number,courseId?:string|number,teeId?:string|number,isCurrent:()=>boolean=()=>true):Promise<WatchDeliveryResult>{
 if(!__DEV__||Platform.OS!=='ios'||!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(group.sourceClass)||!Number.isFinite(group.expiresAt)||group.expiresAt<=Date.now()||group.expiresAt>Date.now()+600000)return{accepted:false,reason:'round-expired'};
 const course=courseId===undefined?group.courses[0]:group.courses.find(c=>c.id===courseId),tee=teeId===undefined?course?.tees[0]:course?.tees.find(t=>t.id===teeId),hole=tee?.holes.find(h=>h.number===holeNumber);
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;if(!course||!tee||!hole||course.name.length>80)return{accepted:false,reason:'selection-unavailable'};if(typeof bridge?.sendGolfDemo!=='function')return{accepted:false,reason:'native-bridge-missing'};
 try{if(typeof bridge.status==='function'){const s=await bridge.status();if(s.activated!==true)return{accepted:false,reason:'watch-activating'};if(s.paired!==true)return{accepted:false,reason:'watch-not-paired'};if(s.appInstalled!==true)return{accepted:false,reason:'watch-app-missing'};if(s.reachable!==true)return{accepted:false,reason:'watch-unreachable'};}if(AppState.currentState!=='active'||!isCurrent())return{accepted:false,reason:'member-or-lifecycle-changed'};if(group.expiresAt<=Date.now())return{accepted:false,reason:'round-expired'};const reply=await bridge.sendGolfDemo({type:'golf-permitted-round-v1',schema:1,action:'upsert',sourceClass:group.sourceClass,revision:nextRoundRevision(),sentAt:Date.now(),roundId:'DEV-round-'+group.expiresAt,courseName:course.name,hole:hole.number,par:hole.par,referenceYardage:hole.publishedYardage,referenceUnit:group.sourceClass==='SCHEMA_FIXTURE'?'yd':'source',retainUntil:group.expiresAt,attribution:group.attribution}) as WatchDeliveryResult;return reply.accepted?{accepted:true}:{accepted:false,reason:reply.reason==='unreachable'?'watch-unreachable':reply.reason==='delivery-failed'?'message-delivery-failed':'watch-rejected'};}catch{return{accepted:false,reason:'message-delivery-failed'};}
}

// Read-only existing bridge diagnostics. A ready connection is not a hole acknowledgment.
export async function readPermittedWatchConnection():Promise<{ready:boolean;reason?:string}>{
 if(!__DEV__||Platform.OS!=='ios')return{ready:false,reason:'development-only'};
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;if(typeof bridge?.status!=='function')return{ready:false,reason:'native-bridge-missing'};
 try{const s=await bridge.status();if(s.activated!==true)return{ready:false,reason:'watch-activating'};if(s.paired!==true)return{ready:false,reason:'watch-not-paired'};if(s.appInstalled!==true)return{ready:false,reason:'watch-app-missing'};if(s.reachable!==true)return{ready:false,reason:'watch-unreachable'};return{ready:true};}catch{return{ready:false,reason:'status-unavailable'};}
}
