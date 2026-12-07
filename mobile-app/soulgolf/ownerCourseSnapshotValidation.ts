import {NativeModules,Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';
import {nativeSnapshotFailureDiagnostic} from './nativeSnapshotFailureDiagnostic';

export type OwnerHoleAssociation=Readonly<{
  canonicalHoleNumber:number;
  rootCanonicalHoleNumber:number|null;
  rootHoleId:string|null;
  rootHoleIdJSONType:string;
  frontAssociationExpected:boolean;
  frontRowCountAtNumber:number;
  frontHoleIds:readonly (string|null)[];
  frontHoleIdJSONTypes:readonly string[];
  frontSourceHoleNumber:number|string|null;
  frontSourceAltHoleNumber:number|string|null;
  frontMatchesRoot:boolean;
  backAssociationExpected:boolean;
  backRowCountAtNumber:number;
  backHoleIds:readonly (string|null)[];
  backHoleIdJSONTypes:readonly string[];
  backSourceHoleNumber:number|string|null;
  backSourceAltHoleNumber:number|string|null;
  backMatchesRoot:boolean;
  mismatches:readonly string[];
}>;
export type OwnerCacheCardRow=Readonly<{rowIndex:number;canonicalHoleNumber:number|null;holeId:string|null;holeIdJSONType:string;sourceHoleNumber:number|string|null;sourceAltHoleNumber:number|string|null}>;
export type OwnerTeeCardCandidate=Readonly<{courseId:string|null;teeId:string|null;rowCount:number}>;
export type OwnerCourseSnapshotResult=Readonly<{
  validated:boolean;
  reportAvailable?:boolean;
  failureStage?:string;
  normalizedCacheSHA256?:string;
  signedPermissionSHA256?:string;
  signedAcquisitionSHA256?:string;
  signedAccessSHA256?:string;
  nativeSnapshotValidationFailure?:string;
  rootHoleCount?:number;
  rootIdentitySetValid?:boolean;
  frontCanonicalCoverageValid?:boolean;
  backCanonicalCoverageValid?:boolean;
  pairHoleIdsDisjoint?:boolean;
  associationMatchesRootAtEveryHole?:boolean;
  joinedHoleIdsUnique?:boolean;
  roundTeeMatchesFront?:boolean;
  currentTeeBelongsToPair?:boolean;
  frontCardRowCount?:number;
  backCardRowCount?:number;
  frontCardRows?:readonly OwnerCacheCardRow[];
  backCardRows?:readonly OwnerCacheCardRow[];
  frontTeeCardCandidates?:readonly OwnerTeeCardCandidate[];
  backTeeCardCandidates?:readonly OwnerTeeCardCandidate[];
  holes?:readonly OwnerHoleAssociation[];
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
    const holes=result.holes;
    const validCardRows=(value:unknown):value is OwnerCacheCardRow[]=>Array.isArray(value)&&value.length<=9&&value.every(row=>!!row&&typeof row==='object'&&
      Number.isSafeInteger((row as Record<string,unknown>).rowIndex)&&
      ((row as Record<string,unknown>).canonicalHoleNumber===null||Number.isSafeInteger((row as Record<string,unknown>).canonicalHoleNumber))&&
      ((row as Record<string,unknown>).holeId===null||id((row as Record<string,unknown>).holeId))&&
      typeof (row as Record<string,unknown>).holeIdJSONType==='string');
    const validCandidates=(value:unknown):value is OwnerTeeCardCandidate[]=>Array.isArray(value)&&value.length<=6400&&value.every(row=>!!row&&typeof row==='object'&&
      ((row as Record<string,unknown>).courseId===null||id((row as Record<string,unknown>).courseId))&&
      ((row as Record<string,unknown>).teeId===null||id((row as Record<string,unknown>).teeId))&&Number.isSafeInteger((row as Record<string,unknown>).rowCount));
    if(result.reportAvailable!==true||result.readOnly!==true||result.cryptographicCacheReadVerified!==true||
       result.publicCourseId!=='2XS4FGGP'||!id(result.courseId)||!id(result.courseName)||
       !Array.isArray(teeIds)||teeIds.length<1||teeIds.length>2||!teeIds.every(id)||
       !Array.isArray(teeNames)||teeNames.length>2||!teeNames.every(name=>typeof name==='string'&&name.length<=80)||
       !count(result.holeCount)||!count(result.geometryHoleCount)||!count(result.rootHoleCount)||
       !validCardRows(result.frontCardRows)||!validCardRows(result.backCardRows)||
       !validCandidates(result.frontTeeCardCandidates)||!validCandidates(result.backTeeCardCandidates)||
       !Array.isArray(holes)||holes.length!==18||!holes.every((row,index)=>!!row&&typeof row==='object'&&
         (row as Record<string,unknown>).canonicalHoleNumber===index+1&&
         Number.isSafeInteger((row as Record<string,unknown>).frontRowCountAtNumber)&&
         Number.isSafeInteger((row as Record<string,unknown>).backRowCountAtNumber)&&
         typeof (row as Record<string,unknown>).frontAssociationExpected==='boolean'&&
         typeof (row as Record<string,unknown>).backAssociationExpected==='boolean'&&
         typeof (row as Record<string,unknown>).frontMatchesRoot==='boolean'&&
         typeof (row as Record<string,unknown>).backMatchesRoot==='boolean'&&
         Array.isArray((row as Record<string,unknown>).frontHoleIds)&&Array.isArray((row as Record<string,unknown>).backHoleIds)&&
         Array.isArray((row as Record<string,unknown>).mismatches)&&((row as Record<string,unknown>).mismatches as unknown[]).every(v=>typeof v==='string'))||
       !['available-in-cache','not-present-in-cache'].includes(String(result.geometryAvailability)))
      return{validated:false,failureStage:'native-snapshot-report-invalid'};
    return{validated:result.validated===true,reportAvailable:true,failureStage:result.validated===true?undefined:String(result.nativeSnapshotValidationFailure??'snapshot-validation-failed'),
      nativeSnapshotValidationFailure:String(result.nativeSnapshotValidationFailure??'snapshot-validation-failed'),
      normalizedCacheSHA256:typeof result.normalizedCacheSHA256==='string'?result.normalizedCacheSHA256:undefined,
      signedPermissionSHA256:typeof result.signedPermissionSHA256==='string'?result.signedPermissionSHA256:undefined,
      signedAcquisitionSHA256:typeof result.signedAcquisitionSHA256==='string'?result.signedAcquisitionSHA256:undefined,
      signedAccessSHA256:typeof result.signedAccessSHA256==='string'?result.signedAccessSHA256:undefined,
      rootHoleCount:result.rootHoleCount as number,rootIdentitySetValid:result.rootIdentitySetValid===true,
      frontCanonicalCoverageValid:result.frontCanonicalCoverageValid===true,backCanonicalCoverageValid:result.backCanonicalCoverageValid===true,
      pairHoleIdsDisjoint:result.pairHoleIdsDisjoint===true,associationMatchesRootAtEveryHole:result.associationMatchesRootAtEveryHole===true,
      joinedHoleIdsUnique:result.joinedHoleIdsUnique===true,roundTeeMatchesFront:result.roundTeeMatchesFront===true,
      currentTeeBelongsToPair:result.currentTeeBelongsToPair===true,frontCardRowCount:result.frontCardRowCount as number,backCardRowCount:result.backCardRowCount as number,
      frontCardRows:result.frontCardRows,backCardRows:result.backCardRows,frontTeeCardCandidates:result.frontTeeCardCandidates,backTeeCardCandidates:result.backTeeCardCandidates,
      holes:holes as OwnerHoleAssociation[],courseIdentity:{publicCourseId:'2XS4FGGP',courseId:result.courseId,name:result.courseName},
      selectedTeeIds:teeIds,selectedTeeNames:teeNames,holeCount:result.holeCount,geometryHoleCount:result.geometryHoleCount,
      geometryAvailability:result.geometryAvailability as 'available-in-cache'|'not-present-in-cache'};
  }catch(error){
    // Keep native errors useful to owner support while exposing only the
    // finite, privacy-safe categories. Never pass native descriptions through.
    return{validated:false,failureStage:nativeSnapshotFailureDiagnostic(error)};
  }
}
