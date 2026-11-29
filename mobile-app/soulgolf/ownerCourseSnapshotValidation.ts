import {NativeModules,Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';

export type OwnerCourseSnapshotResult=Readonly<{
  validated:boolean;
  failureStage?:string;
  courseIdentity?:Readonly<{publicCourseId:string;courseId:string;name:string}>;
  selectedTeeIds?:readonly string[];
  selectedTeeNames?:readonly string[];
  holeCount?:number;
  geometryHoleCount?:number;
  geometryAvailability?:'available-in-cache'|'not-present-in-cache';
}>;
type SnapshotBridge={deviceCacheWatchV3ValidateSnapshot?:(input:{memberId:string;courseId:string;teeId:string})=>Promise<unknown>};
const id=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=150&&!/[\u0000-\u001f]/.test(value);
const count=(value:unknown):value is number=>Number.isSafeInteger(value)&&(value as number)>=0;

/** Calls only the native local snapshot validator. The bridge type intentionally
 * contains no issuer, renewal, authorization, transport, or Watch-send methods. */
export async function validateOwnerCourseSnapshot(
  input:{memberId:string;courseId:string|null|undefined;teeId:string|null|undefined},
  bridge:SnapshotBridge|undefined=(NativeModules.SoulGolfTransientModule as SnapshotBridge|undefined),
):Promise<OwnerCourseSnapshotResult>{
  if(!ownerFieldTestEnabled||Platform.OS!=='ios')return{validated:false,failureStage:'development-owner-build-required'};
  if(!id(input.memberId)||!id(input.courseId)||!id(input.teeId))return{validated:false,failureStage:'stony-ford-round-selection-unavailable'};
  if(!bridge?.deviceCacheWatchV3ValidateSnapshot)return{validated:false,failureStage:'native-snapshot-validator-unavailable'};
  try{
    const raw=await bridge.deviceCacheWatchV3ValidateSnapshot({memberId:input.memberId,courseId:input.courseId,teeId:input.teeId});
    if(!raw||typeof raw!=='object')return{validated:false,failureStage:'native-snapshot-report-invalid'};
    const result=raw as Record<string,unknown>,teeIds=result.selectedTeeIds,teeNames=result.selectedTeeNames;
    if(result.validated!==true||result.publicCourseId!=='2XS4FGGP'||!id(result.courseId)||!id(result.courseName)||
       !Array.isArray(teeIds)||teeIds.length<1||teeIds.length>2||!teeIds.every(id)||
       !Array.isArray(teeNames)||teeNames.length>2||!teeNames.every(name=>typeof name==='string'&&name.length<=80)||
       !count(result.holeCount)||!count(result.geometryHoleCount)||
       !['available-in-cache','not-present-in-cache'].includes(String(result.geometryAvailability)))
      return{validated:false,failureStage:'native-snapshot-report-invalid'};
    return{validated:true,courseIdentity:{publicCourseId:'2XS4FGGP',courseId:result.courseId,name:result.courseName},
      selectedTeeIds:teeIds,selectedTeeNames:teeNames,holeCount:result.holeCount,geometryHoleCount:result.geometryHoleCount,
      geometryAvailability:result.geometryAvailability as 'available-in-cache'|'not-present-in-cache'};
  }catch(error){
    const code=error&&typeof error==='object'&&'code'in error?String((error as {code?:unknown}).code??''):'';
    return{validated:false,failureStage:/^GOLF_WATCH_V3_[A-Z0-9_]{1,72}$/.test(code)?code:'native-snapshot-validation-failed'};
  }
}
