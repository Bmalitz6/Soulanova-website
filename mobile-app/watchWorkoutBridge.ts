import {NativeEventEmitter, NativeModules, Platform} from 'react-native';
import {isValidWatchWorkoutSnapshot,normalizeWatchWorkoutSnapshot,type WatchConnectionStatus,type WatchWorkoutSnapshot} from './watchWorkoutSyncCore';
import type {SoulWalkActivity} from './soulwalkActivityMetrics';
export type WatchCommandResult={status:string;reason?:string;message?:string;connection?:WatchConnectionStatus;snapshot?:WatchWorkoutSnapshot};
export type WatchSnapshotRead={snapshot:WatchWorkoutSnapshot|null;receipt:Record<string,unknown>};

type NativeBridge={
 status:()=>Promise<WatchConnectionStatus>;
 readLatestSnapshot?:()=>Promise<{snapshot:unknown;receipt?:Record<string,unknown>}>;
 retryConnection?:()=>Promise<WatchConnectionStatus>;
 sendCommand:(command:{action:string;sessionId:string;sequence:number})=>Promise<{status:string;reason?:string;message?:string;connection?:WatchConnectionStatus;snapshot?:unknown}>;
 startMirroredWorkout?:()=>Promise<{status:string;reason?:string}>;
 startMirroredWorkoutForActivity?:(activity:SoulWalkActivity)=>Promise<{status:string;reason?:string}>;
 requestSoulWalkMusicAccess?:()=>Promise<boolean>;
 resumeSoulWalkMusic?:(sessionId:string)=>Promise<string>;
 performMirroredCommand?:(command:{action:string;sessionId:string;sequence:number})=>Promise<{status:string;reason?:string;snapshot?:unknown}>;
 addListener?:(eventName:string)=>void;
 removeListeners?:(count:number)=>void;
};
const native=NativeModules.SoulWalkWatchConnectivityModule as NativeBridge|undefined;
const emitter=Platform.OS==='ios'&&native?new NativeEventEmitter(native as never):null;
export type WatchEvent={type:'connection';connection:WatchConnectionStatus}|{type:'snapshot';snapshot:WatchWorkoutSnapshot};
export const watchWorkoutAvailable=Platform.OS==='ios'&&!!native;
export async function readWatchConnection():Promise<WatchConnectionStatus>{
 if(!native)return {supported:false,activated:false,paired:false,appInstalled:false,reachable:false};
 return native.status();
}
export async function readLatestWatchSnapshot():Promise<WatchSnapshotRead>{
 if(!native?.readLatestSnapshot)return {snapshot:null,receipt:{outcome:'unsupported'}};
 const result=await native.readLatestSnapshot();
 const normalized=normalizeWatchWorkoutSnapshot(result.snapshot);
 const valid=isValidWatchWorkoutSnapshot(normalized);
 return {snapshot:valid?normalized:null,receipt:{...(result.receipt??{outcome:'unknown'}),javascriptValidation:result.snapshot==null?'no-snapshot':valid?'accepted':'rejected'}};
}
export async function retryWatchConnection():Promise<WatchConnectionStatus>{
 if(native?.retryConnection)return native.retryConnection();
 return readWatchConnection();
}
export async function sendWatchWorkoutCommand(action:'start'|'pause'|'resume'|'finish',sessionId:string,sequence:number):Promise<WatchCommandResult>{
 if(!native)return {status:'unavailable',reason:'WatchConnectivity is unavailable in this app build.'};
 const result=await native.sendCommand({action,sessionId,sequence});
 const normalized=normalizeWatchWorkoutSnapshot(result.snapshot);
 return {...result,snapshot:isValidWatchWorkoutSnapshot(normalized)?normalized:undefined};
}
export async function launchMirroredWatchWorkout(activity:SoulWalkActivity='outdoor-walk'):Promise<WatchCommandResult>{
 if(native?.startMirroredWorkoutForActivity)return native.startMirroredWorkoutForActivity(activity);
 if(activity==='outdoor-walk'&&native?.startMirroredWorkout)return native.startMirroredWorkout();
 return {status:'unavailable',reason:'This activity requires the updated SoulwalkWatch app. You can track on the phone.'};
}
export async function allowSoulWalkMusicPlayback(){return await native?.requestSoulWalkMusicAccess?.()??false;}
export async function resumeSoulWalkMusicPlayback(sessionId:string){return await native?.resumeSoulWalkMusic?.(sessionId)??'unavailable';}
export async function sendMirroredWorkoutCommand(action:'pause'|'resume'|'finish',sessionId:string,sequence:number):Promise<WatchCommandResult>{
 if(!native?.performMirroredCommand)return {status:'unavailable',reason:'No HealthKit mirrored workout is available in this app build.'};
 const result=await native.performMirroredCommand({action,sessionId,sequence});
 const normalized=normalizeWatchWorkoutSnapshot(result.snapshot);
 return {...result,snapshot:isValidWatchWorkoutSnapshot(normalized)?normalized:undefined};
}
export function subscribeWatchWorkout(listener:(event:WatchEvent)=>void){
 const sub=emitter?.addListener('onSoulWalkWatchWorkout',(event:unknown)=>{
  if(!event||typeof event!=='object')return;
  const item=event as Record<string,unknown>;
  if(item.type==='connection'&&item.connection&&typeof item.connection==='object')listener({type:'connection',connection:item.connection as WatchConnectionStatus});
  if(item.type==='snapshot'){
   const snapshot=normalizeWatchWorkoutSnapshot(item.snapshot);
   if(isValidWatchWorkoutSnapshot(snapshot))listener({type:'snapshot',snapshot});
  }
 });
 return ()=>sub?.remove();
}

export function subscribeSoulGolfWatchRefresh(listener: () => void) {
 const sub = emitter?.addListener('onSoulGolfWatchRefresh', listener);
 return () => sub?.remove();
}
