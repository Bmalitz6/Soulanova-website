import {AppState, NativeModules, Platform, Pressable, Text, View} from 'react-native';
import React, {useEffect, useState} from 'react';
import {ownerFieldTestEnabled} from './ownerFieldTest';
import {validateSyntheticWatchScorecardV2, type WatchScorecardV2} from './watchScorecardV2';

type NativeScorecardV2 = {
  readScorecardV2Recipient?: () => Promise<
    | {ready: true; watchInstallationScope: string; pairingBindingSHA256: string}
    | {ready: false; reason?: string}
  >;
  sendGolfScorecardV2?: (message: Record<string, unknown>) => Promise<{accepted?: boolean; reason?: string}>;
};
const bridge = () => NativeModules.SoulWalkWatchConnectivityModule as NativeScorecardV2 | undefined;
const SYNTHETIC_PARS=[4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4] as const;
const SYNTHETIC_YARDS=[325,340,155,430,360,335,145,455,350,345,440,160,365,330,375,150,465,355] as const;
const SYNTHETIC_COURSE={id:'fixture-course-soulanova-18',name:'Fictional Test Course'} as const;
const SYNTHETIC_TEE={id:'fixture-tee-blue',name:'Blue'} as const;

/** Sends fictional test data only. This deliberately cannot send STRACKA_INTERNAL. */
export async function sendSyntheticWatchScorecardV2(input: {
  memberId: string;
  sequence: number;
  messageId: string;
  course: {id: string; name: string};
  tee: {id: string; name: string};
  hole: {id: string; number: number; par: number; scorecardDistance: number; distanceUnit: 'yd' | 'm'};
  observedAt: number;
  sourceExpiresAt: number;
  phoneInstallationScope: string;
  currentMember: () => string | null;
}): Promise<{accepted: boolean; reason?: string}> {
  if ((!__DEV__ && !ownerFieldTestEnabled) || Platform.OS !== 'ios') return {accepted: false, reason: 'development-only'};
  const holeIndex=input.hole.number-1;
  if(input.course.id!==SYNTHETIC_COURSE.id||input.course.name!==SYNTHETIC_COURSE.name||
     input.tee.id!==SYNTHETIC_TEE.id||input.tee.name!==SYNTHETIC_TEE.name||
     !Number.isInteger(input.hole.number)||holeIndex<0||holeIndex>=18||input.hole.id!==`fixture-hole-${input.hole.number}`||
     input.hole.par!==SYNTHETIC_PARS[holeIndex]||input.hole.scorecardDistance!==SYNTHETIC_YARDS[holeIndex]||input.hole.distanceUnit!=='yd')
    return {accepted:false,reason:'synthetic-fixture-only'};
  const current = input.currentMember;
  if (!input.memberId || current() !== input.memberId || AppState.currentState !== 'active') return {accepted: false, reason: 'account-or-lifecycle-changed'};
  const native = bridge();
  if (!native?.readScorecardV2Recipient || !native.sendGolfScorecardV2) return {accepted: false, reason: 'native-bridge-missing'};
  let recipient: Awaited<ReturnType<NonNullable<NativeScorecardV2['readScorecardV2Recipient']>>>;
  try { recipient = await native.readScorecardV2Recipient(); } catch { return {accepted: false, reason: 'watch-authorization-unavailable'}; }
  if (!recipient.ready) return {accepted: false, reason: recipient.reason ?? 'watch-authorization-unavailable'};
  if (AppState.currentState !== 'active' || current() !== input.memberId) return {accepted: false, reason: 'account-or-lifecycle-changed'};
  const now = Date.now();
  const message: WatchScorecardV2 = {
    type: 'soulgolf.watch.scorecard.v2', schemaVersion: 2, action: 'upsert', sourceClass: 'SYNTHETIC_FIXTURE',
    messageId: input.messageId, sequence: input.sequence, issuedAt: now, observedAt: input.observedAt, sourceExpiresAt: input.sourceExpiresAt,
    recipient: {memberId: input.memberId, phoneInstallationScope: input.phoneInstallationScope, watchInstallationScope: recipient.watchInstallationScope, pairingBindingSHA256: recipient.pairingBindingSHA256},
    course: input.course, tee: input.tee, hole: input.hole,
    permission: {mode: 'SYNTHETIC_TEST_ONLY', permissionId: `fixture-permission-${input.messageId}`, recipientMemberId: input.memberId,
      recipientPhoneInstallationScope: input.phoneInstallationScope, recipientWatchInstallationScope: recipient.watchInstallationScope,
      recipientPairingBindingSHA256: recipient.pairingBindingSHA256, courseId: input.course.id, teeId: input.tee.id, holeId: input.hole.id,
      allowedFields: ['course.name','tee.name','hole.number','hole.par','hole.scorecardDistance'], expiresAt: Math.min(input.sourceExpiresAt, now + 120_000)}
  };
  if (!validateSyntheticWatchScorecardV2(message, {now, expectedWatchInstallationScope: recipient.watchInstallationScope})) return {accepted: false, reason: 'synthetic-fixture-invalid'};
  try {
    const result = await native.sendGolfScorecardV2(message as unknown as Record<string, unknown>);
    if (AppState.currentState !== 'active' || current() !== input.memberId) return {accepted: false, reason: 'account-or-lifecycle-changed'};
    return result.accepted === true ? {accepted: true} : {accepted: false, reason: result.reason ?? 'watch-rejected'};
  } catch { return {accepted: false, reason: 'message-delivery-failed'}; }
}

/** Sends eighteen explicitly fictional one-hole fixtures over the existing reachable-only message path. */
export async function sendSyntheticWatchScorecardV2Round(input: {
  memberId:string; phoneInstallationScope:string; currentMember:()=>string|null;
}):Promise<{accepted:boolean;reason?:string}> {
  const now=Date.now(), sequenceBase=now, sourceExpiresAt=now+300_000;
  for(let index=0;index<18;index++){
    const number=index+1, messageId=`fixture-round-${now}-${number}`;
    const result=await sendSyntheticWatchScorecardV2({memberId:input.memberId,currentMember:input.currentMember,
      phoneInstallationScope:input.phoneInstallationScope,sequence:sequenceBase+number,messageId,
      course:SYNTHETIC_COURSE,tee:SYNTHETIC_TEE,
      hole:{id:`fixture-hole-${number}`,number,par:SYNTHETIC_PARS[index],scorecardDistance:SYNTHETIC_YARDS[index],distanceUnit:'yd'},
      observedAt:Date.now(),sourceExpiresAt});
    if(!result.accepted){
      if(input.currentMember()===input.memberId)await clearSyntheticWatchScorecardV2({memberId:input.memberId,currentMember:input.currentMember,sequence:sequenceBase+20,reason:'course-changed'});
      return {accepted:false,reason:`hole-${number}:${result.reason??'watch-rejected'}`};
    }
  }
  return {accepted:true};
}

/** Best-effort reachable-only volatile clear; expiry remains the fallback when disconnected. */
export async function clearSyntheticWatchScorecardV2(input: {memberId: string; currentMember: () => string | null; sequence: number; reason: 'account-changed'|'course-changed'|'authorization-invalid'}): Promise<boolean> {
  if ((!__DEV__ && !ownerFieldTestEnabled) || Platform.OS !== 'ios' || !input.memberId) return false;
  const native = bridge(); if (!native?.readScorecardV2Recipient || !native.sendGolfScorecardV2) return false;
  try {
    const recipient = await native.readScorecardV2Recipient();
    if (!recipient.ready) return false;
    const reply = await native.sendGolfScorecardV2({type:'soulgolf.watch.scorecard.v2',schemaVersion:2,action:'clear',sourceClass:'SYNTHETIC_FIXTURE',messageId:`fixture-clear-${Date.now()}`,sequence:input.sequence,issuedAt:Date.now(),reason:input.reason,recipient:{memberId:input.memberId,phoneInstallationScope:'fixture-phone-clear',watchInstallationScope:recipient.watchInstallationScope,pairingBindingSHA256:recipient.pairingBindingSHA256}});
    return reply.accepted === true;
  } catch { return false; }
}

export function SyntheticWatchScorecardV2Test({memberId, currentMember}: {memberId:string; currentMember:()=>string|null}) {
  const [status, setStatus] = useState('Synthetic test only; sends no provider data.');
  useEffect(() => () => { if (currentMember() !== memberId) void clearSyntheticWatchScorecardV2({memberId,currentMember,sequence:Date.now(),reason:'account-changed'}); }, [memberId,currentMember]);
  const send = async () => {
    const now=Date.now();
    const result=await sendSyntheticWatchScorecardV2({memberId,currentMember,phoneInstallationScope:'fixture-phone-owner-test',sequence:now,messageId:`fixture-${now}`,
      course:SYNTHETIC_COURSE,tee:SYNTHETIC_TEE,
      hole:{id:'fixture-hole-1',number:1,par:4,scorecardDistance:325,distanceUnit:'yd'},observedAt:now,sourceExpiresAt:now+60_000});
    setStatus(result.accepted?'Synthetic scorecard delivered. No licensed course data sent.':`Synthetic test unavailable: ${result.reason??'Watch rejected the message'}.`);
  };
  const sendRound = async () => {
    setStatus('Sending 18 fictional holes over the reachable Watch connection…');
    const result=await sendSyntheticWatchScorecardV2Round({memberId,phoneInstallationScope:'fixture-phone-owner-test',currentMember});
    setStatus(result.accepted?'18-hole fictional scorecard delivered. No licensed course data sent.':`Synthetic test unavailable: ${result.reason??'Watch rejected the message'}.`);
  };
  return <View style={{padding:12,gap:8}}>
    <Text accessibilityRole="header">Watch V2 · synthetic test</Text>
    <Text accessibilityLiveRegion="polite">{status}</Text>
    <Pressable accessibilityRole="button" onPress={()=>void send()} style={{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:12,backgroundColor:'#174D43'}}>
      <Text style={{color:'#FFF',fontWeight:'600'}}>Send fictional scorecard to Watch</Text>
    </Pressable>
    <Pressable accessibilityRole="button" onPress={()=>void sendRound()} style={{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:12,backgroundColor:'#174D43'}}>
      <Text style={{color:'#FFF',fontWeight:'600'}}>Send 18-hole synthetic scorecard</Text>
    </Pressable>
  </View>;
}
