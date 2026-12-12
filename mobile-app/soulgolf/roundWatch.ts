import {NativeModules,Platform} from 'react-native';
import type {CourseExplorerSnapshot} from './canonical/src/domain/explorerSnapshot';
import type {WatchDeliveryResult} from './watchDemo';
// Public fictional round metadata only, in RAM. Never tokens, GPS, licensed geometry or disk storage.
let revision=0,currentCourse:string|null=null,currentRound:string|null=null;
let selection:{courseId:string|number;teeId:string|number;hole:number}|undefined;
export function nextRoundRevision(){return revision=Math.max(revision+1,Date.now());}
export function currentSyntheticSelection(){return selection?{...selection}:undefined;}
export async function publishSyntheticRound(event:CourseExplorerSnapshot):Promise<WatchDeliveryResult>{
 const r=event.round,now=Date.now();
 if(!Number.isFinite(event.sampledAt)||event.sampledAt>now||now-event.sampledAt>=30000||event.sourceExpiresAt<=now||!__DEV__||Platform.OS!=='ios'||event.kind!=='snapshot'||event.classification!=='SYNTHETIC'||!event.courseId.startsWith('DEMO:')||!r||!r.courseName.startsWith('DEMO')||r.courseName.length>80||!Number.isInteger(event.hole)||event.hole<1||event.hole>18||r.par!==null&&(!Number.isInteger(r.par)||r.par<3||r.par>6)||r.referenceYardage!==null&&(!Number.isFinite(r.referenceYardage)||r.referenceYardage<0||r.referenceYardage>1000))return{accepted:false,reason:'round-unavailable'};
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;if(typeof bridge?.sendGolfDemo!=='function')return{accepted:false,reason:'native-bridge-missing'};
 if(currentCourse!==event.courseId||!currentRound){currentCourse=event.courseId;currentRound='DEMO-round-'+Date.now()+'-'+Math.random().toString(36).slice(2,12);}
 selection={courseId:r.selectionCourseId??101,teeId:event.teeId??10,hole:event.hole};
 try{return await bridge.sendGolfDemo({type:'golf-round-v1',schema:1,simulated:true,action:'upsert',roundId:currentRound,revision:nextRoundRevision(),sentAt:Date.now(),courseName:r.courseName,hole:event.hole,par:r.par,referenceYardage:r.referenceYardage}) as WatchDeliveryResult;}catch{return{accepted:false,reason:'message-delivery-failed'};}
}
// Explicit End Round and account invalidation only. Screen/background cleanup never calls this.
export async function endSyntheticRound():Promise<WatchDeliveryResult>{
 currentCourse=null;currentRound=null;selection=undefined;
 const bridge=NativeModules.SoulWalkWatchConnectivityModule;
 if(!__DEV__||Platform.OS!=='ios'||typeof bridge?.sendGolfDemo!=='function')return{accepted:false};
 try{return await bridge.sendGolfDemo({type:'golf-round-v1',schema:1,simulated:true,action:'end',clear:true,revision:nextRoundRevision(),sentAt:Date.now()}) as WatchDeliveryResult;}catch{return{accepted:false,reason:'message-delivery-failed'};}
}
