import React, {useCallback, useRef, useState} from 'react';
import {NativeModules, Pressable, Text, View} from 'react-native';
import {colors, spacing, typography} from '../design/tokens';
import type {PhoneFieldRoundStorage} from './phoneRoundStorage';
import {readOwnerStonyFordReadiness, type OwnerRoundReadiness} from './ownerRoundReadiness';

type NativeRoundReaders = Pick<PhoneFieldRoundStorage, 'readPhoneFieldRounds'|'readPhoneRoundEvents'>;
const unavailable: OwnerRoundReadiness = Object.freeze({course:'Unavailable',tee:'Unavailable',activeIncomplete:false,serverRevisionValid:false,pendingScoreEventCount:null,ready:false});

/** Physical-device verification only. There is no sync, write, Watch send, or provider path here. */
export function OwnerWatchReadinessDiagnostic({
  enabled,
  memberId,
  currentMember,
  verifySession,
  selectedRoundId,
  selectedCourseId,
  selectedTeeId,
}: {
  enabled: boolean;
  memberId: string;
  currentMember: () => string | null;
  verifySession: () => Promise<void>;
  selectedRoundId?: string | null;
  selectedCourseId?: string | number | null;
  selectedTeeId?: string | number | null;
}) {
  const [result,setResult]=useState<OwnerRoundReadiness>(unavailable);
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false);
  const refresh=useCallback(async()=>{
    if(!enabled||busyRef.current||currentMember()!==memberId)return;
    busyRef.current=true;
    setBusy(true);
    try{
      await verifySession();
      if(currentMember()!==memberId)return;
      const native=NativeModules.SoulWalkWatchConnectivityModule as NativeRoundReaders|undefined;
      const next=await readOwnerStonyFordReadiness(native,{memberId,currentMember,sessionCurrent:()=>currentMember()===memberId,selectedRoundId,selectedCourseId,selectedTeeId});
      await verifySession();
      if(currentMember()===memberId)setResult(next);
    }catch{
      if(currentMember()===memberId)setResult(unavailable);
    }finally{busyRef.current=false;setBusy(false);}
  },[enabled,currentMember,memberId,selectedRoundId,selectedCourseId,selectedTeeId,verifySession]);

  if(!enabled)return null;
  return <View accessibilityLabel="Owner Watch round readiness" style={{marginTop:spacing.md,padding:spacing.md,borderRadius:14,borderWidth:1,borderColor:colors.controlBorder,backgroundColor:colors.onDark,gap:8}}>
    <Text style={{...typography.section,color:colors.ink}}>Watch Round Readiness · Development</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Course: {result.course} · Tee: {result.tee}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Active / incomplete: {result.activeIncomplete?'Yes':'No'}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Server revision valid: {result.serverRevisionValid?'Yes':'No'}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Pending score events: {result.pendingScoreEventCount??'Unavailable'}</Text>
    <Text accessibilityLiveRegion="polite" style={{...typography.section,color:result.ready?colors.forest:colors.error}}>{result.ready?'READY':'NOT READY'}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Refresh Readiness" disabled={busy} onPress={()=>void refresh()} style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start',paddingHorizontal:12,borderRadius:10,backgroundColor:colors.forest}}>
      <Text style={{...typography.caption,color:colors.onDark}}>{busy?'Reading encrypted state…':'Refresh Readiness'}</Text>
    </Pressable>
  </View>;
}
