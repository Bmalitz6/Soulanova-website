import React,{useRef,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {colors,spacing,typography} from '../design/tokens';
import {validateOwnerCourseSnapshot,type OwnerCourseSnapshotResult} from './ownerCourseSnapshotValidation';

export function OwnerCourseSnapshotDiagnostic({enabled,memberId,courseId,teeId,verifySession}:{enabled:boolean;memberId:string;courseId:string|null;teeId:string|null;verifySession:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[result,setResult]=useState<OwnerCourseSnapshotResult|null>(null),inFlight=useRef(false);
 if(!enabled)return null;
 const available=!!courseId&&!!teeId;
 const run=async()=>{if(inFlight.current||!available)return;inFlight.current=true;setBusy(true);try{await verifySession();setResult(await validateOwnerCourseSnapshot({memberId,courseId,teeId}));await verifySession();}catch{setResult({validated:false,failureStage:'authenticated-member-session-unavailable'});}finally{inFlight.current=false;setBusy(false);}};
 return <View accessibilityLabel="Owner local course snapshot validation" style={{marginTop:spacing.sm,padding:spacing.md,borderRadius:14,borderWidth:1,borderColor:colors.controlBorder,backgroundColor:colors.onDark,gap:6}}>
  <Text style={{...typography.section,color:colors.ink}}>Validate Course Snapshot · Development</Text>
  <Text style={{...typography.caption,color:colors.ink}}>Local encrypted-cache validation only. This does not renew a profile, contact an authorization service, request provider data, or send anything to Apple Watch.</Text>
  {!available&&<Text style={{...typography.caption,color:colors.muted}}>Open the existing Stony Ford round first to select its course and tee.</Text>}
  {available&&<Text style={{...typography.caption,color:colors.ink}}>Selected round identity: course {courseId} · tee {teeId}</Text>}
  {result&&<>
   <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:result.validated?colors.forest:colors.error}}>{result.validated?'Snapshot validation passed':'Snapshot validation failed'}{result.failureStage?` · ${result.failureStage}`:''}</Text>
   {!result.validated&&<Text style={{...typography.caption,color:colors.muted}}>Verified hole count and cached geometry: unavailable because validation did not complete.</Text>}
   {result.validated&&result.courseIdentity&&<>
    <Text style={{...typography.caption,color:colors.ink}}>Course: {result.courseIdentity.name} · {result.courseIdentity.publicCourseId} · course {result.courseIdentity.courseId}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Selected tee IDs: {result.selectedTeeIds?.join(', ')}{result.selectedTeeNames?.length?` · ${result.selectedTeeNames.join(', ')}`:''}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Verified holes: {result.holeCount} · geometry: {result.geometryAvailability==='available-in-cache'?`${result.geometryHoleCount} holes in cache`:'not present in cached normalized course data'}</Text>
   </>}
  </>}
  <Pressable accessibilityRole="button" accessibilityLabel="Validate Course Snapshot" onPress={()=>void run()} disabled={busy||!available} style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start',paddingHorizontal:12,borderRadius:10,backgroundColor:busy||!available?colors.muted:colors.forest}}>
   <Text style={{...typography.caption,color:colors.onDark}}>{busy?'Validating local cache…':'Validate Course Snapshot'}</Text>
  </Pressable>
 </View>;
}
