import {createMemberBagCloud} from './touchTarget/memberBagCloud';
import {createPersistentMemberBag} from './touchTarget/persistentMemberBag';
import {createCompleteGateway,type CompleteNativeBridge} from './completeCourse/nativeGateway';
import type {MemberCourseV2Bridge} from './completeCourse/memberV2Gateway';
import {withDeviceCourseCache} from './courseCache/gateway';
import {ownerFieldCacheOnlyGeometry,ownerFieldCacheReplacementEnabled,ownerFieldTestEnabled} from './ownerFieldTest';
import {createCacheReplacementTransaction} from './courseCache/replacementTransaction.mjs';
import type {NativeDiscoveryBridge} from './memberCourses/discovery';
import {MemberCoursesScreen} from './memberCourses/MemberCoursesScreen';
import {createMemberCourseFlow,type ResumeCourseSelection} from './memberCourses/flow';
import {createMemberCourseGateway,type MemberCourseNativeBridge} from './memberCourses/nativeGateway';
import {NativeOutlineDevelopment} from './outlinesV1/NativeOutlineDevelopment';
import type {GPSHost} from './outlinesV1/nativeClient';
import {premiumSyntheticSummary,type PremiumRoundSummary} from './premiumRoundSummary';
import {SoulGolfRoundOverview} from './SoulGolfRoundOverview';
import {colors,spacing,typography} from '../design/tokens';
import {SoulGolfClubhouse} from './SoulGolfClubhouse';
import {SoulGolfPlayScreen} from './SoulGolfPlayScreen';
import {canOpenGolfDevelopment} from './developmentAccess';
import {TeeTimesScreen,initialTeeSession} from './canonical/src/components/TeeTimesScreen';
import {CourseBookingDiscovery} from './canonical/src/data/teeTimes/discovery';
import {MappedCourseDirectory} from './fairwaymapper/directory';
import {ZippopotamusProvider} from './canonical/src/data/zip';
import {createNativeNearbyLocation,createNativeCourseFix,nearbyLocationAlreadyPermitted} from './nearbyNative';
import React, { useEffect, useRef, useState, useMemo, useSyncExternalStore, useCallback } from 'react';
import { AppState, NativeEventEmitter, NativeModules, Platform, Pressable, SafeAreaView, Text, View } from 'react-native';

import { supabase, supabaseProjectUrl } from '../supabase';
import { createCheckpointGolfAuth } from './hostCheckpoint';
import { createGolfGPSAdapter } from './integration';
import { createGolfPermissionAdapter } from './permissions';
import { createGolfNavigation } from './navigation';
import { SoulGolfBetaNavigator } from './SoulGolfBetaNavigator';
import { SoulGolfCourseSelection } from './SoulGolfCourseSelection';
import { SoulGolfPhotographicHeader } from './SoulGolfPhotographicHeader';
import { Bag } from './canonical/src/components/Bag';
import type { Club } from './canonical/src/integration/courseExplorer';
import { foregroundLocationOwnership } from '../ownedLocation';
import { createNativeGolfWatchDemo } from './watchDemoNative';
import { SyntheticWatchScorecardV2Test } from './watchScorecardV2Native';
import { createOSMWatchAdapter } from './osmWatchSnapshot';
import type { OSMPreviewMeasurement } from './osmWatchSnapshot';
import { createGolfWatchSnapshotAdapter } from './watchSnapshot';
import {permittedWatchFeedback} from './watchFeedback';
import {preparePermittedWatchMetadata,sendPermittedWatchMetadata,permittedCourseRoundId,readPermittedWatchConnection} from './permittedWatchRound';
import {validateWatchRoundEvents,type SyncedWatchScore} from './watchRoundEvents';
import {createPhoneRoundSyncClient,developmentRoundSyncAllowed,isPhoneRoundServerReady} from './roundSync';
import type {FieldRound} from './fieldRound';
import {createDeliveredCourseState} from './deliveredCourseState';
import {DeliveredCourseExplorer} from './DeliveredCourseExplorer';
import type {DeliveredGroup} from './realCourseOutline';

import {boundedWatchReply} from './watchReceipt';
import {OwnerCourseDelivery} from './OwnerCourseDelivery';
import {SoulGolfConnectionSetup} from './SoulGolfConnectionSetup';
import {OwnerDeviceMetadataExport} from './OwnerDeviceMetadataExport';
import {OwnerWatchReadinessDiagnostic} from './OwnerWatchReadinessDiagnostic';
import {bindDevelopmentOwnerDelivery} from './nativeTransientModule';
import {publishSyntheticRound,endSyntheticRound} from './roundWatch';
import {prepareDirectCacheWatchV3,sendPreparedDirectCacheWatchV3,type PreparedDirectCacheV3} from './directCacheWatchV3';
import {canOpenGolfDevelopmentMember,canOpenGolfOwnerPreview} from './ownerPreview';
import {readWatchConnection,subscribeWatchWorkout} from '../watchWorkoutBridge';
import {createWatchRoundDeliveryRetry,type WatchRoundDeliveryIntent} from './watchRoundDeliveryRetry';
import {recordWatchV3Diagnostic} from './watchV3RequestDiagnostics';
import {buildMemberCourseV2HoleProjection,waitForMemberCourseV2Hole} from './memberCourseV2HoleProjection';
import {profileRenewalFailureDetails} from './profileRenewalFailure';
import {enrollDevelopmentPairedWatch} from './watchPairingEnrollmentV1';
import {nativeSnapshotFailureDiagnostic} from './nativeSnapshotFailureDiagnostic';
import {OwnerWatchV3RequestDiagnostic} from './OwnerWatchV3RequestDiagnostic';
import {OwnerCourseSnapshotDiagnostic} from './OwnerCourseSnapshotDiagnostic';
import {readReadyStonyFordRoundForWatch} from './watchRoundRecovery';
import {currentMemberPhoneRound,fieldRoundCurrentHole,readMemberPhoneRounds} from './phoneRoundStorage';
import {isStonyFordWhiteRound} from './ownerRoundReadiness';
import {createWatchRoundDeliveryIntent} from './watchRoundIntent';
import type {PhoneFieldRoundStorage} from './phoneRoundStorage';
import type {GolfWatchObservation,WatchDeliveryResult} from './watchDemo';
import type {GolfOwnerContext} from './ownerPreview';
import type { SnapshotListener } from './canonical/src/domain/explorerSnapshot';

type Controller = ReturnType<typeof createGolfNavigation>;
type PhoneRoundIdentity = {memberId:string;roundId:string;publicId:string;courseId:string|number;teeId:string|number;backTeeId?:string|number;courseName:string;hole:number;par:number|null;serverReady?:boolean;serverRevision?:number};
type BagCloud = ReturnType<typeof createPersistentMemberBag>;
type BagState = ReturnType<BagCloud['read']>;
const EMPTY_BAG: Club[] = [];
const IDLE_BAG_STATE: BagState = {phase:'idle',revision:null,message:'',confirmedSave:false};
function PersistentBagPanel({clubs,state,onSave,onRetry}:{clubs:Club[];state:BagState;onSave:(clubs:Club[])=>Promise<void>;onRetry:()=>void}){
 const saveDisabled=state.revision===null||state.phase==='loading'||state.phase==='saving';
 return <SafeAreaView style={{flex:1,minHeight:0}}>{(state.phase==='loading'||state.phase==='saving')&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted,paddingVertical:3}}>{state.phase==='loading'?'Loading Golf Bag…':'Verifying save…'}</Text>}{state.phase==='error'&&<View><Text accessibilityRole="alert" style={{...typography.caption,color:colors.error}}>{state.message}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={{minHeight:44,justifyContent:'center'}}><Text>Retry loading saved bag</Text></Pressable></View>}<Bag key={`${state.confirmedSave?'saved':'unsaved'}:${state.revision??'unknown'}`} sessionOnly={false} saveDisabled={saveDisabled} stickySave saveVerified={state.confirmedSave} clubs={clubs} unit="yd" onSave={onSave}/></SafeAreaView>;
}
export default function SoulGolfHostScreen({ memberId, currentMemberId, ownerContext, onBack, diagnosticOnly=false }: { memberId: string; currentMemberId: () => string | null; ownerContext?:()=>GolfOwnerContext; onBack: () => void; diagnosticOnly?: boolean }) {
  const memberCourseRef=useRef<ReturnType<typeof createMemberCourseFlow>|null>(null);
  const [bagData,setBagData]=useState<{memberId:string;clubs:Club[]}|null>(null);
  const publishBag=useCallback((clubs:Club[])=>setBagData({memberId,clubs}),[memberId]);
  // The Supabase client/project URL are module-scoped configuration; only member/session callbacks vary per host.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const memberBag=useMemo<BagCloud|null>(()=>{
    if((!__DEV__&&!ownerFieldTestEnabled)||!supabase||!supabaseProjectUrl||memberId!==currentMemberId())return null;
    const client=supabase;
    let project='';try{const url=new URL(supabaseProjectUrl);if(url.protocol!=='https:'||url.username||url.password)return null;project=url.hostname.split('.')[0]??'';}catch{return null;}
    if(project!=='rhkaerduobytsmezllpe')return null;
    const rpc=async(name:'soulgolf_get_bag'|'soulgolf_save_bag',args?:{p_clubs:import('./canonical/src/domain/types').Club[];p_expected_revision:number})=>{
      const result=args?await client.rpc(name,args):await client.rpc(name);
      return{data:result.data as unknown,error:result.error?{code:result.error.code}:null};
    };
    const cloud=createMemberBagCloud(memberId,currentMemberId,rpc);
    return createPersistentMemberBag(memberId,currentMemberId,cloud,publishBag);
  },[memberId,currentMemberId,publishBag]);
  const bagState=useSyncExternalStore(cb=>memberBag?.subscribe(cb)??(()=>{}),()=>memberBag?.read()??IDLE_BAG_STATE,()=>memberBag?.read()??IDLE_BAG_STATE);
  const bagClubs=bagData?.memberId===memberId&&currentMemberId()===memberId?bagData.clubs:EMPTY_BAG;
  const syncPhoneRound=useCallback(async(round:FieldRound,currentHole:number)=>{
    if(diagnosticOnly)return{ok:false as const,reason:'not-configured' as const};
    const origin='https://rhkaerduobytsmezllpe.supabase.co';
    if(!developmentRoundSyncAllowed({development:__DEV__,ownerFieldTest:ownerFieldTestEnabled,supabaseUrl:supabaseProjectUrl})||!supabase||currentMemberId()!==memberId)return{ok:false as const,reason:'not-configured' as const};
    try{const result=await supabase.auth.getSession(),session=result.data.session;if(result.error||!session||session.user.is_anonymous||session.user.id!==memberId||currentMemberId()!==memberId)return{ok:false as const,reason:'account-changed' as const};
      const client=createPhoneRoundSyncClient({origin,enabled:true,memberId,currentMember:currentMemberId,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',accessToken:async()=>{const latest=await supabase!.auth.getSession();const value=latest.data.session;return latest.error||!value?null:{token:value.access_token,memberId:value.user.id,anonymous:value.user.is_anonymous===true};}});
      return await client.sync(round,currentHole);
    }catch{return{ok:false as const,reason:'unavailable' as const};}
  },[memberId,currentMemberId,diagnosticOnly]);
  const startPhoneRound=useCallback(async(round:FieldRound,currentHole:number)=>{
    if(diagnosticOnly)return{ok:false as const,reason:'not-configured' as const};
    const origin='https://rhkaerduobytsmezllpe.supabase.co';
    if(!developmentRoundSyncAllowed({development:__DEV__,ownerFieldTest:ownerFieldTestEnabled,supabaseUrl:supabaseProjectUrl})||!supabase||currentMemberId()!==memberId)return{ok:false as const,reason:'not-configured' as const};
    try{const result=await supabase.auth.getSession(),session=result.data.session;if(result.error||!session||session.user.is_anonymous||session.user.id!==memberId||currentMemberId()!==memberId)return{ok:false as const,reason:'account-changed' as const};
      const client=createPhoneRoundSyncClient({origin,enabled:true,memberId,currentMember:currentMemberId,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',accessToken:async()=>{const latest=await supabase!.auth.getSession();const value=latest.data.session;return latest.error||!value?null:{token:value.access_token,memberId:value.user.id,anonymous:value.user.is_anonymous===true};}});
      return await client.start(round,currentHole);
    }catch{return{ok:false as const,reason:'unavailable' as const};}
  },[memberId,currentMemberId,diagnosticOnly]);
  const loadPhoneRoundHistory=useCallback(async()=>{
    if(diagnosticOnly)return{ok:false as const,reason:'not-configured' as const};
    const origin='https://rhkaerduobytsmezllpe.supabase.co';
    if(!developmentRoundSyncAllowed({development:__DEV__,ownerFieldTest:ownerFieldTestEnabled,supabaseUrl:supabaseProjectUrl})||!supabase||currentMemberId()!==memberId)return{ok:false as const,reason:'not-configured' as const};
    try{const result=await supabase.auth.getSession(),session=result.data.session;if(result.error||!session||session.user.is_anonymous||session.user.id!==memberId||currentMemberId()!==memberId)return{ok:false as const,reason:'account-changed' as const};
      const client=createPhoneRoundSyncClient({origin,enabled:true,memberId,currentMember:currentMemberId,publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',accessToken:async()=>{const latest=await supabase!.auth.getSession();const value=latest.data.session;return latest.error||!value?null:{token:value.access_token,memberId:value.user.id,anonymous:value.user.is_anonymous===true};}});
      return await client.history();
    }catch{return{ok:false as const,reason:'unavailable' as const};}
  },[memberId,currentMemberId,diagnosticOnly]);
  const [runtime, setRuntime] = useState<{ nav: Controller; auth: ReturnType<typeof createCheckpointGolfAuth>['boundary']; onSnapshot: (event:Parameters<SnapshotListener>[0])=>Promise<{accepted:boolean;reason?:string}>; onOSMMeasurement: (value:OSMPreviewMeasurement)=>void; onSourceChange: (source:'osm'|'synthetic'|'none')=>void; onConnectionObservation:(value:GolfWatchObservation)=>Promise<{accepted:boolean}> } | null>(null);
  const [homeHistory,setHomeHistory]=useState<{memberId:string;summary:string}|null>(null);
  const subscribeNavigation=useCallback((listener:()=>void)=>runtime?.nav.subscribe(listener)??(()=>{}),[runtime]);
  const readNavigation=useCallback(()=>runtime?.nav.getSnapshot()??null,[runtime]);
  const navigationSnapshot=useSyncExternalStore(subscribeNavigation,readNavigation,readNavigation);
  useEffect(()=>{
    if(diagnosticOnly||!runtime||navigationSnapshot?.view!=='home'||currentMemberId()!==memberId||!runtime.auth.isCurrent())return;
    let active=true;
    const load=async()=>{
      try{
        await runtime.auth.verify();
        if(!active||currentMemberId()!==memberId||!runtime.auth.isCurrent())return;
        const result=await loadPhoneRoundHistory();
        if(!active||currentMemberId()!==memberId||!runtime.auth.isCurrent())return;
        setHomeHistory({memberId,summary:result.ok?`${result.value.statistics.completedRounds} completed rounds · ${result.value.statistics.totalStrokes} strokes recorded`:'Account history is temporarily unavailable. Saved rounds remain available in Rounds.'});
      }catch{
        if(active&&currentMemberId()===memberId)setHomeHistory({memberId,summary:'Account history is temporarily unavailable. Saved rounds remain available in Rounds.'});
      }
    };
    void load();
    return()=>{active=false;};
  },[runtime,navigationSnapshot?.view,memberId,currentMemberId,loadPhoneRoundHistory,diagnosticOnly]);
  useEffect(()=>{if(diagnosticOnly||!memberBag)return;void memberBag.load().catch(()=>{});return()=>memberBag.dispose();},[memberBag,diagnosticOnly]);
  const [activeRound,setActiveRound]=useState<{memberId:string;value:PremiumRoundSummary}|null>(null);
  const [requestedResumeRoundId,setRequestedResumeRoundId]=useState<string|null>(null);
  const [courseRoundResumeRequest,setCourseRoundResumeRequest]=useState<{requestId:string;selection:ResumeCourseSelection}|null>(null);
  const [courseResumeNotice,setCourseResumeNotice]=useState<string|null>(null);
  const [phoneRoundIdentity,setPhoneRoundIdentity]=useState<PhoneRoundIdentity|null>(null);
  const phoneRoundIdentityRef=useRef<PhoneRoundIdentity|null>(null);
  const memberCourseWatchSequenceRef=useRef(0);
  const profileRenewalRef=useRef<{memberId:string;promise:Promise<boolean>|null;validUntil:number;retryAfter:number}>({memberId:'',promise:null,validUntil:0,retryAfter:0});
  const restoringWatchRoundRef=useRef(false);
  const [watchRoundDeliveryStatus,setWatchRoundDeliveryStatus]=useState('No active phone round.');
  const publishPhoneRoundIdentity=useCallback((value:PhoneRoundIdentity|null)=>{phoneRoundIdentityRef.current=value;setPhoneRoundIdentity(value);if(!value)setActiveRound(null);setWatchRoundDeliveryStatus(!value?'No active phone round.':value.publicId==='2XS4FGGP'&&!value.serverReady?'Your round is saved on this iPhone. Sync it to your account before starting the Watch round.':value.publicId==='2XS4FGGP'?'Your round is synced to your account. Watch course delivery has not been confirmed.':'Your round is saved on this iPhone. Watch course delivery is unavailable for this course.');},[]);
  const publishPhoneHoleScore=useCallback((round:FieldRound,nextHole:number)=>{if(round.memberId!==memberId||currentMemberId()!==memberId||!round.publicId)return;const hole=Math.max(1,Math.min(round.holesToPlay===9?9:18,nextHole));publishPhoneRoundIdentity({memberId,roundId:round.id,publicId:round.publicId,courseId:round.courseId,teeId:round.teeId,backTeeId:round.backTeeId,courseName:round.courseName,hole,par:round.holes[hole-1]?.par??null,serverReady:isPhoneRoundServerReady(round),serverRevision:round.serverRevision});},[memberId,currentMemberId,publishPhoneRoundIdentity]);
  const [watchRoundScores,setWatchRoundScores]=useState<{roundId:string;events:SyncedWatchScore[]}|null>(null);
  const [teeSession,setTeeSession]=useState(initialTeeSession);
  const teeDiscovery=useMemo(()=>new CourseBookingDiscovery(new MappedCourseDirectory(),new ZippopotamusProvider()),[]);
  const phoneScoreSessionCurrent=useCallback(()=>!!runtime&&runtime.auth.isCurrent()&&currentMemberId()===memberId,[runtime,currentMemberId,memberId]);
  const runtimeRef=useRef(runtime);useEffect(()=>{runtimeRef.current=runtime;},[runtime]);
  const requestSavedPhoneRoundResume=useCallback((roundId:string)=>{
    if(!roundId||currentMemberId()!==memberId||!runtime?.auth.isCurrent())return;
    setCourseResumeNotice(null);
    setRequestedResumeRoundId(roundId);
    void runtime.nav.open('rounds');
  },[memberId,currentMemberId,runtime]);
  const consumeSavedPhoneRoundResume=useCallback((roundId:string)=>setRequestedResumeRoundId(current=>current===roundId?null:current),[]);
  const showRestoredRoundOnMap=useCallback((round:FieldRound,hole:number)=>{
    if(!runtimeRef.current?.auth.isCurrent()||currentMemberId()!==memberId||round.memberId!==memberId||!round.publicId||(round.publicId!=='2XS4FGGP'&&round.publicId!=='2FYFPX7Z'))return;
    consumeSavedPhoneRoundResume(round.id);
    setCourseResumeNotice(null);
    setCourseRoundResumeRequest({requestId:`${round.id}:${Date.now()}`,selection:{publicId:round.publicId as ResumeCourseSelection['publicId'],courseId:round.courseId,teeId:round.teeId,backTeeId:round.backTeeId,hole}});
    void runtimeRef.current.nav.open('courses');
  },[memberId,currentMemberId,consumeSavedPhoneRoundResume]);
  const finishCourseRoundResume=useCallback((requestId:string,opened:boolean)=>{
    if(opened){setCourseRoundResumeRequest(current=>current?.requestId===requestId?null:current);setCourseResumeNotice(null);return;}
    // Keep the saved-round context on failure. Clearing it silently returned the
    // member to the course directory and made Resume appear to have selected a
    // different round. Retry is explicit; the saved round remains untouched.
    setCourseResumeNotice('Your saved round and scores are safe, but course details could not be restored. Check your connection and try again.');
  },[]);
  const retryCourseRoundResume=useCallback(()=>{
    setCourseResumeNotice(null);
    setCourseRoundResumeRequest(current=>current?{...current,requestId:`${current.selection.publicId}:${Date.now()}`} : current);
  },[]);
  const renewEnrollmentProfile=useCallback(async():Promise<boolean>=>{
    if(process.env.EXPO_PUBLIC_SOULGOLF_PROFILE_RENEWAL_ENABLED!=='true')return true;
    const cached=profileRenewalRef.current;
    if(cached.memberId===memberId&&cached.validUntil>Date.now())return true;
    if(cached.memberId===memberId&&cached.promise)return cached.promise;
    if(cached.memberId===memberId&&cached.retryAfter>Date.now())return false;
    const state={memberId,promise:null as Promise<boolean>|null,validUntil:0,retryAfter:0};
    const operation=(async()=>{
      const activeRuntime=runtimeRef.current;
      const native=NativeModules.SoulGolfTransientModule as {deviceCacheEnsureEnrollmentProfile?:(value:{memberId:string;developmentProjectRef:string;accessToken:string})=>Promise<{status:string;mode?:string;providerRequests:number;courseDataRead:boolean}>}|undefined;
      if(!ownerFieldTestEnabled||!supabase||Platform.OS!=='ios'||!native?.deviceCacheEnsureEnrollmentProfile||!activeRuntime?.auth.isCurrent()||currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'native_bridge_missing','device_enrollment_or_renewal_unavailable','profile_renewal');return false;}
      try{
        await activeRuntime.auth.verify();
        const sessionResult=await supabase.auth.getSession(),session=sessionResult.data.session;
        if(sessionResult.error||!session||session.user.is_anonymous||session.user.id!==memberId||currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'round_preflight_rejected','profile_renewal_member_session_invalid','profile_renewal');return false;}
        recordWatchV3Diagnostic(memberId,'profile_or_challenge_call_started','device_enrollment_or_renewal_started','profile_renewal');
        const result=await native.deviceCacheEnsureEnrollmentProfile({memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken:session.access_token});
        if(!['verified','enrolled'].includes(result?.status)||result.providerRequests!==0||result.courseDataRead!==false||currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'client_flow_failed','device_enrollment_or_renewal_unverified','profile_renewal');return false;}
        recordWatchV3Diagnostic(memberId,'profile_or_challenge_call_returned',result.status==='enrolled'?'first_time_device_enrollment_completed':'existing_device_profile_renewed','profile_renewal');
        // Enrollment is sufficient for authenticated course access. Pairing is
        // a separate Watch-delivery prerequisite and must never block cache
        // recovery or a first-time member opening course maps on iPhone.
        return true;
      }catch(error){const failure=profileRenewalFailureDetails(error);recordWatchV3Diagnostic(memberId,'client_flow_failed','device_enrollment_or_renewal_failed','profile_renewal',failure.httpStatus,failure);return false;}
    })();
    state.promise=operation;profileRenewalRef.current=state;
    const verified=await operation;
    if(profileRenewalRef.current===state){state.promise=null;state.validUntil=verified?Date.now()+60_000:0;state.retryAfter=verified?0:Date.now()+15_000;}
    return verified;
  },[memberId,currentMemberId]);
  const delivered=useMemo(()=>createDeliveredCourseState(memberId,currentMemberId),[memberId,currentMemberId]);
  const received=useSyncExternalStore(delivered.subscribe,delivered.getSnapshot,()=>null);
  const diagnostic=useSyncExternalStore(delivered.subscribe,delivered.getDiagnosticsSnapshot,delivered.getDiagnosticsSnapshot);
  const markView=useCallback(()=>delivered.mark('view-mounted'),[delivered]);
  const markMap=useCallback(()=>delivered.mark('map-laid-out'),[delivered]);
  useEffect(()=>{if(diagnosticOnly)return;const sub=AppState.addEventListener('change',s=>{if(s!=='active'){delivered.background();return;}const activeRuntime=runtimeRef.current;if(!activeRuntime)return;void activeRuntime.auth.verify().then(()=>{const context=ownerContextRef.current?.();if(AppState.currentState==='active'&&currentMemberId()===memberId&&activeRuntime.auth.isCurrent()&&context&&canOpenGolfDevelopmentMember(context)){delivered.foreground();return;}if(currentMemberId()!==memberId||!context||!canOpenGolfDevelopmentMember(context))delivered.clear('auth-invalidated');}).catch(()=>{if(currentMemberId()!==memberId)delivered.clear('account-change');});});return()=>{sub.remove();delivered.clear('host-exit');};},[delivered,memberId,currentMemberId,diagnosticOnly]);
  const [error, setError] = useState('Verifying your Development membership…');
  const ownerContextRef=useRef(ownerContext);
  // Keep authorization callbacks pointed at the latest signed-in owner context without rebuilding the native runtime.
  // eslint-disable-next-line react-hooks/immutability
  useEffect(()=>{ownerContextRef.current=ownerContext;},[ownerContext]);
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true, nav: Controller | null = null;
    let visibleSource: 'osm'|'synthetic'|'none' = 'none';
    const link = createCheckpointGolfAuth(client, memberId, currentMemberId);
    const watch = createNativeGolfWatchDemo(async () => { await link.boundary.verify(); return active && AppState.currentState === 'active' && nav?.getSnapshot().view === 'courses' && visibleSource === 'synthetic' && link.boundary.isCurrent(); });
    const snapshots = createGolfWatchSnapshotAdapter(watch, () => active && AppState.currentState === 'active' && nav?.getSnapshot().view === 'courses' && visibleSource === 'synthetic' && link.boundary.isCurrent());
    const osmWatch = createNativeGolfWatchDemo(async () => { await link.boundary.verify(); return active && AppState.currentState === 'active' && nav?.getSnapshot().view === 'courses' && visibleSource === 'osm' && link.boundary.isCurrent(); }, 'OSM_PREVIEW');
    const osmSnapshot = createOSMWatchAdapter(osmWatch, () => active && AppState.currentState === 'active' && nav?.getSnapshot().view === 'courses' && visibleSource === 'osm' && link.boundary.isCurrent());
    const connectionWatch=createNativeGolfWatchDemo(async()=>{await link.boundary.verify();const context=ownerContextRef.current?.();return active&&AppState.currentState==='active'&&nav?.getSnapshot().view==='development'&&link.boundary.isCurrent()&&!!context&&canOpenGolfOwnerPreview(context);});
    const clearWatch = () => { if(diagnosticOnly)return;void snapshots.clear().catch(() => {}); void osmWatch.clear().catch(() => {}); void connectionWatch.clear().catch(()=>{}); };
    let stopNavigation: (() => void) | null = null;
    const invalidated = link.boundary.onInvalidate(() => { setBagData(null);delivered.clear('auth-invalidated');setActiveRound(null);clearWatch(); if (active) onBack(); });
    // Synthetic Beta has no native GPS watcher, OS permission request or live yardage.
    const gps = createGolfGPSAdapter({ auth: link.boundary, controller: { async start() { throw Error('Live GPS is disabled in synthetic Beta.'); }, stop() {}, dispose() {} }, acquire: () => foregroundLocationOwnership.acquireGolfForeground() });
    const permission = createGolfPermissionAdapter({ auth: link.boundary, api: { current: async () => ({ status: 'denied', canAskAgain: false }), request: async () => ({ status: 'denied', canAskAgain: false }) } });
    void (async () => {
      try {
        await link.boundary.verify(); if (!active) return;
        nav = createGolfNavigation({ initialView: diagnosticOnly?'development':'home',developmentEnabled:()=>canOpenGolfDevelopment(ownerContextRef.current?.(),__DEV__||ownerFieldTestEnabled,ownerFieldTestEnabled||process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'||process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true'), auth: link.boundary, gps, permission, privateBetaEnabled: () => active && currentMemberId() === memberId, resetCanonicalState() {}, onExit: () => { active = false;delivered.clear('host-exit'); visibleSource = 'none'; clearWatch(); onBack(); } });
        let previousView=nav.getSnapshot().view;
        stopNavigation = nav.subscribe(() => {const view=nav!.getSnapshot().view;if(!diagnosticOnly&&['nearby','courses'].includes(previousView)&&!['nearby','courses'].includes(view))memberCourseRef.current?.leave();if(!diagnosticOnly&&(view!=='courses'||previousView==='development'))clearWatch();previousView=view;});
        await nav.verify(); if (!active || !link.boundary.isCurrent()) return;
        await nav.visibility({ focused: true, foreground: AppState.currentState === 'active' });
        if (active) setRuntime({ nav, auth: link.boundary, onSnapshot: async event => {if(event.round&&event.kind==='snapshot'){await link.boundary.verify();const context=ownerContextRef.current?.();if(!active||AppState.currentState!=='active'||nav?.getSnapshot().view!=='courses'||!context||!canOpenGolfOwnerPreview(context))return{accepted:false,reason:'member-or-lifecycle-changed'};const summary=premiumSyntheticSummary(event);if(summary)setActiveRound({memberId,value:summary});const roundResult=await publishSyntheticRound(event);if(!roundResult.accepted)return roundResult;}return snapshots.snapshot(event).catch(()=>{clearWatch();return{accepted:false,reason:'message-delivery-failed'};});}, onOSMMeasurement: event => { void osmSnapshot(event).catch(clearWatch); }, onConnectionObservation:value=>connectionWatch.publish(value), onSourceChange: source => { if(visibleSource!==source){visibleSource = source; clearWatch();} } });
      } catch { if (active) setError('Member verification unavailable. Return to Programs and sign in normally.'); }
    })();
    const visibility = AppState.addEventListener('change', state => { if (state !== 'active') clearWatch(); void nav?.visibility({ focused: true, foreground: state === 'active' }).catch(() => {}); });
    return () => { active = false; stopNavigation?.(); if(!diagnosticOnly){void snapshots.dispose().catch(() => {}); void osmWatch.dispose().catch(() => {}); void connectionWatch.dispose().catch(()=>{});} visibility.remove(); invalidated(); nav?.dispose(); permission.dispose(); gps.dispose(); link.dispose(); };
  }, [memberId, currentMemberId, onBack,delivered,diagnosticOnly]);
  const presentDelivered=(group:DeliveredGroup,hole:number,courseId:string|number,teeId:string|number,isCurrentScope:()=>boolean)=>{
    const context=ownerContextRef.current?.();if(!runtime||!isCurrentScope()||!runtime.auth.isCurrent()||AppState.currentState!=='active'||runtime.nav.getSnapshot().view!=='development'||!context||!canOpenGolfOwnerPreview(context))return false;
    if(!delivered.accept(group,{courseId,teeId,hole}))return false;setActiveRound(null);
    // Publish and navigate immediately. Start one authenticated Watch handoff
    // from the host-owned receipt; the Development panel is about to unmount.
    void runtime.nav.open('courses').then(opened=>{
      if(!opened){delivered.navigationFailed();return;}
      void sendDelivered(group,hole,courseId,teeId).catch(()=>undefined);
    }).catch(()=>delivered.navigationFailed());return true;
  };
  const prepareDirectV3Round=useCallback(async(intent:WatchRoundDeliveryIntent):Promise<{accepted:false;reason?:string}|{expiresAt:number;value:PreparedDirectCacheV3}>=>{
    if(diagnosticOnly)return{accepted:false,reason:'diagnostic-only-entry'};
    const active=phoneRoundIdentityRef.current;
    const runtimeNow=runtimeRef.current;
    if(AppState.currentState!=='active'){recordWatchV3Diagnostic(memberId,'round_preflight_rejected','phone_not_foregrounded');return{accepted:false,reason:'phone-not-foregrounded'};}
    if(!active||active.memberId!==memberId||active.roundId!==intent.roundId||active.publicId!=='2XS4FGGP'||
       String(active.courseId)!==intent.courseId||String(active.teeId)!==intent.teeId||active.serverRevision!==intent.roundRevision||currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'round_preflight_rejected','round_identity_or_selection_mismatch');return{accepted:false,reason:'round-selection-mismatch'};}
    if(!active.serverReady||!Number.isSafeInteger(active.serverRevision)||!runtimeNow?.auth.isCurrent()){recordWatchV3Diagnostic(memberId,'round_preflight_rejected','server_revision_or_session_unavailable');return{accepted:false,reason:'account-round-revision-unavailable'};}
    if(!ownerFieldTestEnabled){recordWatchV3Diagnostic(memberId,'feature_gate_rejected','owner_local_snapshot_unavailable');return{accepted:false,reason:'direct-cache-v3-disabled'};}
    const native=NativeModules.SoulGolfTransientModule as {
      deviceCacheValidateAuthorizedSnapshot?:(value:{memberId:string;courseId:string;teeId:string})=>Promise<{holesSnapshotSHA256:string}>;
    }|undefined;
    // Renew the existing device's metadata-only enrollment profile before
    // consulting historical course data. A stale or structurally invalid
    // cache must not block independent profile renewal or a later fresh
    // acquisition. This operation reads no course facts, makes no provider
    // request, and sends nothing to Watch.
    if(!await renewEnrollmentProfile())return{accepted:false,reason:'profile-renewal-unavailable'};
    if(!native?.deviceCacheValidateAuthorizedSnapshot){recordWatchV3Diagnostic(memberId,'native_bridge_missing','local_snapshot_validation_method_missing');return{accepted:false,reason:'verified-cache-selection-unavailable'};}
    // Validate the encrypted local course cache independently. Failure stops
    // this Watch authorization cycle, but leaves profile renewal and the
    // separate fresh-acquisition workflow available.
    let snapshot:{holesSnapshotSHA256:string};
    try{snapshot=await native.deviceCacheValidateAuthorizedSnapshot({memberId,courseId:intent.courseId,teeId:intent.teeId});}
    catch(error){recordWatchV3Diagnostic(memberId,'client_flow_failed',nativeSnapshotFailureDiagnostic(error));return{accepted:false,reason:'verified-cache-selection-unavailable'};}
    recordWatchV3Diagnostic(memberId,'cache_snapshot_verified','cache_digest_available');
    // The subsequent metadata-only V3 challenge method reuses a valid
    // course-bound session or renews it once if needed. Do not invoke the
    // same V3 renewal twice here.
    // Local validation runs independently. Only after it passes do we consult
    // the separate Watch-delivery gate; a closed gate creates no network call.
    if(process.env.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED!=='true'){
      recordWatchV3Diagnostic(memberId,'feature_gate_rejected','owner_development_v3_gate_off');
      return{accepted:false,reason:'direct-cache-v3-disabled'};
    }
    if(!supabase||Platform.OS!=='ios'){recordWatchV3Diagnostic(memberId,'round_preflight_rejected','authenticated_ios_client_unavailable');return{accepted:false,reason:'authorization-service-unavailable'};}
    try{
      recordWatchV3Diagnostic(memberId,'authorization_preflight_started','session_check_started');
      try{await runtimeNow.auth.verify();}
      catch{recordWatchV3Diagnostic(memberId,'round_preflight_rejected','member_session_verification_failed');return{accepted:false,reason:'authenticated-session-required'};}
      let sessionResult:Awaited<ReturnType<typeof supabase.auth.getSession>>;
      try{sessionResult=await supabase.auth.getSession();}
      catch{recordWatchV3Diagnostic(memberId,'round_preflight_rejected','member_session_read_failed');return{accepted:false,reason:'authenticated-session-required'};}
      const session=sessionResult.data.session;
      if(sessionResult.error||!session||session.user.is_anonymous||session.user.id!==memberId||currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'round_preflight_rejected','member_session_invalid');return{accepted:false,reason:'account-changed'};}
      const input={memberId,accessToken:session.access_token,roundId:intent.roundId,roundRevision:intent.roundRevision,courseId:intent.courseId,teeId:intent.teeId,holesSnapshotSHA256:snapshot.holesSnapshotSHA256,
        currentMember:currentMemberId,currentRound:()=>phoneRoundIdentityRef.current?.roundId??null,
        currentSelection:()=>{
          const latest=phoneRoundIdentityRef.current;
          return currentMemberId()===memberId&&latest?.memberId===memberId&&latest.roundId===intent.roundId&&latest.publicId==='2XS4FGGP'&&
            String(latest.courseId)===intent.courseId&&String(latest.teeId)===intent.teeId&&latest.serverReady===true&&latest.serverRevision===intent.roundRevision;
        }};
      const result=await prepareDirectCacheWatchV3(input,{onStage:(stage,code,route,httpStatus)=>recordWatchV3Diagnostic(memberId,stage,code,route,httpStatus)});
      if(!('prepared'in result))return{accepted:false,reason:result.reason??result.stage};
      return{expiresAt:result.prepared.expiresAt,value:result.prepared};
    }catch(error){
      const code=error&&typeof error==='object'&&'code'in error?String((error as {code?:unknown}).code??''):'';
      const diagnosticCode:Record<string,string>={GOLF_WATCH_V3_SERVICE_UNAVAILABLE:'native_service_unavailable',GOLF_WATCH_V3_AUTH_REQUIRED:'native_authentication_required',GOLF_WATCH_V3_SOURCE_EXPIRED:'source_authorization_expired',GOLF_WATCH_V3_SOURCE_REJECTED:'source_evidence_rejected',GOLF_WATCH_V3_CHALLENGE_FAILED:'native_challenge_failed'};
      recordWatchV3Diagnostic(memberId,'client_flow_failed',diagnosticCode[code]??'challenge_stage_failed','watch_authorization');
      const reason:Record<string,string>={GOLF_WATCH_V3_SERVICE_UNAVAILABLE:'authorization-service-unavailable',GOLF_WATCH_V3_AUTH_REQUIRED:'authenticated-session-required',GOLF_WATCH_V3_SOURCE_EXPIRED:'source-authorization-expired',GOLF_WATCH_V3_SOURCE_REJECTED:'source-evidence-invalid'};
      return{accepted:false,reason:reason[code]??'authorization-service-unavailable'};
    }
  },[memberId,currentMemberId,diagnosticOnly,renewEnrollmentProfile]);
  const sendDirectV3Round=useCallback(async(intent:WatchRoundDeliveryIntent,authorized:{expiresAt:number;value:unknown}):Promise<{accepted:boolean;reason?:string}>=>{
    if(diagnosticOnly)return{accepted:false,reason:'diagnostic-only-entry'};
    const active=phoneRoundIdentityRef.current;
    const prepared=authorized.value as PreparedDirectCacheV3;
    if(!active||active.memberId!==memberId||active.roundId!==intent.roundId||active.publicId!=='2XS4FGGP'||
       String(active.courseId)!==intent.courseId||String(active.teeId)!==intent.teeId||active.serverRevision!==intent.roundRevision||!active.serverReady||currentMemberId()!==memberId)
      return{accepted:false,reason:'round-selection-mismatch'};
    const runtimeNow=runtimeRef.current;
    if(!runtimeNow?.auth.isCurrent()||!supabase||Platform.OS!=='ios')return{accepted:false,reason:'member-or-lifecycle-changed'};
    try{
      const sessionResult=await supabase.auth.getSession(),session=sessionResult.data.session;
      if(sessionResult.error||!session||session.user.is_anonymous||session.user.id!==memberId||currentMemberId()!==memberId)return{accepted:false,reason:'account-changed'};
      const input={memberId,roundId:intent.roundId,roundRevision:intent.roundRevision,courseId:intent.courseId,teeId:intent.teeId,holesSnapshotSHA256:prepared.holesSnapshotSHA256,
        currentMember:currentMemberId,currentRound:()=>phoneRoundIdentityRef.current?.roundId??null,
        currentSelection:()=>{
          const latest=phoneRoundIdentityRef.current;
          return currentMemberId()===memberId&&latest?.memberId===memberId&&latest.roundId===intent.roundId&&latest.publicId==='2XS4FGGP'&&
            String(latest.courseId)===intent.courseId&&String(latest.teeId)===intent.teeId&&latest.serverReady===true&&latest.serverRevision===intent.roundRevision;
        }};
      const result=await sendPreparedDirectCacheWatchV3(input,prepared,{onStage:(stage,code,route,httpStatus)=>recordWatchV3Diagnostic(memberId,stage,code,route,httpStatus)});
      return result.accepted?{accepted:true}:{accepted:false,reason:result.reason??result.stage};
    }catch{recordWatchV3Diagnostic(memberId,'client_flow_failed','watch_delivery_native_error','watch_authorization');return{accepted:false,reason:'direct-watch-delivery-unavailable'};}
  },[memberId,currentMemberId,diagnosticOnly]);
  const [watchRoundRetry]=useState(()=>createWatchRoundDeliveryRetry({
    isReachable:async()=>{const status=await readWatchConnection();return status.supported&&status.activated&&status.paired&&status.appInstalled&&status.reachable;},
    prepare:async()=>({accepted:false,reason:'delivery-handler-not-ready'}),
    deliver:async()=>({accepted:false,reason:'delivery-handler-not-ready'}),
    onStatus:setWatchRoundDeliveryStatus,
  }));
  const prepareMemberCourseV2Watch=useCallback(async(intent:WatchRoundDeliveryIntent):Promise<{accepted:false;reason?:string}|{expiresAt:number;value:Record<string,unknown>}>=>{
    recordWatchV3Diagnostic(memberId,'v2_prepare_started','active_course_hole','watch_v2_delivery');
    const reject=(reason:string)=>{recordWatchV3Diagnostic(memberId,'v2_prepare_rejected',reason,'watch_v2_delivery');return{accepted:false as const,reason};};
    const activeRuntime=runtime;
    if(!activeRuntime)return reject('authenticated_runtime_unavailable');
    try{await activeRuntime.auth.verify();}catch{return reject('member_auth_verification_failed');}
    if(!activeRuntime.auth.isCurrent())return reject('authenticated_runtime_not_current');
    if(currentMemberId()!==memberId)return reject('member_session_mismatch');
    const identity=phoneRoundIdentityRef.current;
    if(!identity)return reject('active_round_identity_unavailable');
    if(identity.memberId!==memberId)return reject('active_round_member_mismatch');
    if(identity.roundId!==intent.roundId)return reject('active_round_id_mismatch');
    if(identity.publicId!==intent.publicId||String(identity.courseId)!==intent.courseId||String(identity.teeId)!==intent.teeId||String(identity.backTeeId??'')!==String(intent.backTeeId??''))return reject('active_course_selection_mismatch');
    if(identity.hole!==intent.holeNumber)return reject('active_hole_mismatch');
    const sourceTeeId=intent.holeNumber>=10?(intent.backTeeId??intent.teeId):intent.teeId;
    const selection={publicId:intent.publicId,courseId:intent.courseId,teeId:sourceTeeId,holeNumber:intent.holeNumber};
    const selected=await waitForMemberCourseV2Hole(
      ()=>memberCourseRef.current?.getSnapshot().map?.complete?.readHole?.(intent.holeNumber)??null,
      selection,
      ()=>AppState.currentState==='active'&&currentMemberId()===memberId&&runtimeRef.current?.auth.isCurrent()===true&&
        phoneRoundIdentityRef.current?.memberId===memberId&&phoneRoundIdentityRef.current.roundId===intent.roundId&&
        phoneRoundIdentityRef.current.hole===intent.holeNumber,
    );
    if('reason'in selected)return reject(selected.reason);
    const {view,teeName}=selected;
    const hole=buildMemberCourseV2HoleProjection(view,teeName);
    recordWatchV3Diagnostic(memberId,'v2_preparation_ready','authorized_hole_projection_ready','watch_v2_delivery');
    return{expiresAt:selected.expiresAt,value:hole};
  },[memberId,currentMemberId,runtime]);
  const deliverMemberCourseV2Watch=useCallback(async(intent:WatchRoundDeliveryIntent,prepared:{value:unknown}):Promise<{accepted:boolean;reason?:string}>=>{
    recordWatchV3Diagnostic(memberId,'v2_delivery_started','paired_watch_direct','watch_v2_delivery');
    const reject=(reason:string)=>{recordWatchV3Diagnostic(memberId,'v2_delivery_rejected',reason,'watch_v2_delivery');return{accepted:false,reason};};
    const activeRuntime=runtime;
    if(!activeRuntime)return reject('authenticated_runtime_unavailable');
    try{await activeRuntime.auth.verify();}catch{return reject('member_auth_verification_failed');}
    if(!activeRuntime.auth.isCurrent())return reject('authenticated_runtime_not_current');
    if(currentMemberId()!==memberId)return reject('member_session_mismatch');
    const active=phoneRoundIdentityRef.current;
    if(!active||active.memberId!==memberId||active.roundId!==intent.roundId||active.hole!==intent.holeNumber)return reject('active_round_identity_mismatch');
    const native=NativeModules.SoulGolfTransientModule as {memberCourseV2SendWatch?:(value:{developmentProjectRef:string;memberId:string;publicId:string;roundId:string;courseId:string;teeId:string;holeNumber:number;sequence:number;hole:Record<string,unknown>})=>Promise<{accepted:boolean;reason?:string}>}|undefined;
    if(typeof native?.memberCourseV2SendWatch!=='function')return reject('native_bridge_missing');
    try{
      const sequence=Math.max(Date.now(),memberCourseWatchSequenceRef.current+1);memberCourseWatchSequenceRef.current=sequence;
      recordWatchV3Diagnostic(memberId,'v2_native_send_started','native_sender_invoked','watch_v2_delivery');
      const result=await native.memberCourseV2SendWatch({developmentProjectRef:'rhkaerduobytsmezllpe',memberId,publicId:intent.publicId,
        roundId:intent.roundId,courseId:intent.courseId,teeId:intent.holeNumber>=10?(intent.backTeeId??intent.teeId):intent.teeId,holeNumber:intent.holeNumber,sequence,hole:prepared.value as Record<string,unknown>});
      recordWatchV3Diagnostic(memberId,'v2_native_send_returned',result?.accepted===true?'receiver_acknowledged':'receiver_rejected','watch_v2_delivery');
      if(result?.accepted===true)return{accepted:true};
      const reason=result?.reason??'watch-rejected';
      recordWatchV3Diagnostic(memberId,'v2_delivery_rejected',reason.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,64),'watch_v2_delivery');
      return{accepted:false,reason};
    }catch{return reject('native_watch_transport_failed');}
  },[memberId,currentMemberId,runtime]);
  const resumeWatchRoundDelivery=useCallback(()=>{
    void (async()=>{
      recordWatchV3Diagnostic(memberId,'v2_round_resume_callback_entered','start_round_callback','watch_v2_delivery');
      if(diagnosticOnly){recordWatchV3Diagnostic(memberId,'v2_round_resume_rejected','diagnostic_only_entry','watch_v2_delivery');return;}
      const activeRuntime=runtime;
      if(!activeRuntime){setWatchRoundDeliveryStatus('Sign in to the account that owns this round to connect your Watch.');recordWatchV3Diagnostic(memberId,'v2_round_resume_rejected','authenticated_runtime_unavailable','watch_v2_delivery');return;}
      try{await activeRuntime.auth.verify();}catch{setWatchRoundDeliveryStatus('Your account session could not be verified. Your round remains on iPhone.');recordWatchV3Diagnostic(memberId,'v2_round_resume_rejected','member_auth_verification_failed','watch_v2_delivery');return;}
      if(!activeRuntime.auth.isCurrent()){setWatchRoundDeliveryStatus('Sign in to the account that owns this round to connect your Watch.');recordWatchV3Diagnostic(memberId,'v2_round_resume_rejected','authenticated_runtime_not_current','watch_v2_delivery');return;}
      if(currentMemberId()!==memberId){setWatchRoundDeliveryStatus('Sign in to the account that owns this round to connect your Watch.');recordWatchV3Diagnostic(memberId,'v2_round_resume_rejected','member_session_mismatch','watch_v2_delivery');return;}
      const active=phoneRoundIdentityRef.current;
      if(!active){recordWatchV3Diagnostic(memberId,'round_intent_blocked','active_round_identity_unavailable','watch_v2_delivery');return;}
      if(active.memberId!==memberId){recordWatchV3Diagnostic(memberId,'round_intent_blocked','active_round_member_mismatch','watch_v2_delivery');return;}
      const selected=createWatchRoundDeliveryIntent(active,memberId);
      if(!selected.eligible){recordWatchV3Diagnostic(memberId,'round_intent_blocked',selected.reason,'watch_v2_delivery');return;}
      try{
        const resumed=watchRoundRetry.resume(selected.intent);
        recordWatchV3Diagnostic(memberId,'coordinator_resume_requested',resumed?'member_cache_watch_transfer_started':'member_cache_watch_transfer_joined_inflight');
        recordWatchV3Diagnostic(memberId,'v2_coordinator_started',resumed?'bounded_cycle_started':'inflight_cycle_joined','watch_v2_delivery');
      }catch{setWatchRoundDeliveryStatus('Course access could not be prepared for Apple Watch. Your round remains on iPhone.');recordWatchV3Diagnostic(memberId,'v2_round_resume_rejected','coordinator_start_failed','watch_v2_delivery');}
    })();
  },[memberId,currentMemberId,watchRoundRetry,diagnosticOnly,runtime]);
  const onPhoneRoundResumeRequested=useCallback((round:FieldRound)=>{if(round.memberId!==memberId||currentMemberId()!==memberId)return;},[memberId,currentMemberId]);
  useEffect(()=>{if(diagnosticOnly)return;watchRoundRetry.setHandlers({prepare:prepareMemberCourseV2Watch,deliver:deliverMemberCourseV2Watch});},[watchRoundRetry,prepareMemberCourseV2Watch,deliverMemberCourseV2Watch,diagnosticOnly]);
  const restoreWatchRoundIntent=useCallback(async(reason:'host-ready'|'phone-foreground'|'watch-reachable')=>{
    if(diagnosticOnly)return;
    if(AppState.currentState!=='active'){recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','phone_not_foregrounded');return;}
    if(currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','member_session_mismatch');return;}
    const current=phoneRoundIdentityRef.current;
    if(current&&current.memberId!==memberId){recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','active_round_member_mismatch');return;}
    const activeRuntime=runtime;
    if(!activeRuntime){recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','authenticated_runtime_unavailable');return;}
    if(restoringWatchRoundRef.current){recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','round_restore_inflight');return;}
    restoringWatchRoundRef.current=true;
    recordWatchV3Diagnostic(memberId,'round_state_restore_started',reason);
    try{
      await activeRuntime.auth.verify();
      if(!activeRuntime.auth.isCurrent()||currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','authenticated_member_context_invalid');return;}
      const storage=NativeModules.SoulWalkWatchConnectivityModule as PhoneFieldRoundStorage|undefined;
      const rounds=await readMemberPhoneRounds(storage,{memberId,currentMember:currentMemberId,sessionCurrent:()=>runtime?.auth.isCurrent()===true});
      const round=currentMemberPhoneRound(rounds,current?.roundId);
      if(AppState.currentState!=='active'||currentMemberId()!==memberId||!runtime?.auth.isCurrent()){
        recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','member_context_changed_after_read');return;
      }
      if(!round){
        watchRoundRetry.setIntent(null);
        recordWatchV3Diagnostic(memberId,'round_state_restore_rejected',current?'saved_round_unavailable':'no_active_round');
        if(current)publishPhoneRoundIdentity(current);
        return;
      }
      const hole=fieldRoundCurrentHole(round);
      recordWatchV3Diagnostic(memberId,'round_state_restored','encrypted_ready_round_recovered');
      const identity={memberId,roundId:round.id,publicId:round.publicId!,courseId:round.courseId,teeId:round.teeId,backTeeId:round.backTeeId,
        courseName:round.courseName,hole,par:round.holes[hole-1]?.par??null,serverReady:isPhoneRoundServerReady(round),serverRevision:round.serverRevision};
      publishPhoneRoundIdentity(identity);
      if((reason==='host-ready'||reason==='phone-foreground')&&['development','courses','rounds'].includes(activeRuntime.nav.getSnapshot().view))showRestoredRoundOnMap(round,hole);
      const intentChanged=watchRoundRetry.setIntent({memberId,roundId:round.id,publicId:round.publicId!,roundRevision:Number(round.serverRevision??0),courseId:String(round.courseId),teeId:String(round.teeId),...(round.backTeeId!==undefined?{backTeeId:String(round.backTeeId)}:{}),holeNumber:hole});
      if(intentChanged)recordWatchV3Diagnostic(memberId,'v2_coordinator_started','restored_round_intent_started','watch_v2_delivery');
      if(reason==='phone-foreground'&&!intentChanged){
        recordWatchV3Diagnostic(memberId,'app_foregrounded','coordinator_resume_requested');
        watchRoundRetry.foregrounded();
        recordWatchV3Diagnostic(memberId,'v2_coordinator_started','foreground_retry_requested','watch_v2_delivery');
      }
    }catch{
      watchRoundRetry.setIntent(null);
      if(current)publishPhoneRoundIdentity({...current,serverReady:false});
      recordWatchV3Diagnostic(memberId,'round_state_restore_rejected','authenticated_round_restore_failed');
    }
    finally{restoringWatchRoundRef.current=false;}
  },[memberId,currentMemberId,publishPhoneRoundIdentity,watchRoundRetry,diagnosticOnly,runtime,showRestoredRoundOnMap]);
  useEffect(()=>{
    if(diagnosticOnly)return;
    const subscription=subscribeWatchWorkout(event=>{
      if(event.type==='connection'){
        const reachable=!!(event.connection.supported&&event.connection.activated&&event.connection.paired&&event.connection.appInstalled&&event.connection.reachable);
        watchRoundRetry.reachabilityChanged(reachable);
        if(reachable)void restoreWatchRoundIntent('watch-reachable');
      }
    });
    const appState=AppState.addEventListener('change',state=>{if(state==='active'){recordWatchV3Diagnostic(memberId,'app_foregrounded','app_active');void restoreWatchRoundIntent('phone-foreground');}else recordWatchV3Diagnostic(memberId,'app_backgrounded','app_inactive');});
    void readWatchConnection().then(status=>watchRoundRetry.reachabilityChanged(!!(status.supported&&status.activated&&status.paired&&status.appInstalled&&status.reachable))).catch(()=>{});
    if(AppState.currentState==='active')void restoreWatchRoundIntent('host-ready');
    return()=>{subscription();appState.remove();watchRoundRetry.cancel();};
  },[watchRoundRetry,memberId,restoreWatchRoundIntent,runtime,diagnosticOnly]);
  useEffect(()=>{
    if(diagnosticOnly)return;
    const identity=phoneRoundIdentity;
    const result=createWatchRoundDeliveryIntent(identity,memberId);
    if(!result.eligible){
      if(identity)recordWatchV3Diagnostic(memberId,'round_intent_blocked',result.reason);
      watchRoundRetry.setIntent(null);
      return;
    }
    if(currentMemberId()!==memberId){recordWatchV3Diagnostic(memberId,'round_intent_blocked','current_member_mismatch');watchRoundRetry.setIntent(null);queueMicrotask(()=>setWatchRoundDeliveryStatus('Sign in to the account that owns this round to connect Apple Watch.'));return;}
    recordWatchV3Diagnostic(memberId,'round_intent_armed','eligible_member_course_round_selected');
    const started=watchRoundRetry.setIntent(result.intent);
    if(started)recordWatchV3Diagnostic(memberId,'v2_coordinator_started','eligible_round_intent_started','watch_v2_delivery');
  },[phoneRoundIdentity,memberId,currentMemberId,watchRoundRetry,diagnosticOnly]);
  useEffect(()=>{
    if(!diagnosticOnly||!runtime)return;
    let active=true;
    void (async()=>{
      try{
        await runtime.auth.verify();
        const storage=NativeModules.SoulWalkWatchConnectivityModule as PhoneFieldRoundStorage|undefined;
        const rounds=await readMemberPhoneRounds(storage,{memberId,currentMember:currentMemberId,sessionCurrent:()=>runtimeRef.current?.auth.isCurrent()===true});
        const activeRound=currentMemberPhoneRound(rounds);
        const round=activeRound&&isStonyFordWhiteRound(activeRound)&&!activeRound.completedAt&&!activeRound.deletion?activeRound:null;
        if(!active||!round||currentMemberId()!==memberId||!runtime.auth.isCurrent())return;
        const hole=fieldRoundCurrentHole(round);
        publishPhoneRoundIdentity({memberId,roundId:round.id,publicId:round.publicId!,courseId:round.courseId,teeId:round.teeId,backTeeId:round.backTeeId,
          courseName:round.courseName,hole,par:round.holes[hole-1]?.par??null,serverReady:isPhoneRoundServerReady(round),serverRevision:round.serverRevision});
      }catch{/* The local diagnostic keeps its unavailable selection state; no sync or Watch action is attempted. */}
    })();
    return()=>{active=false;};
  },[diagnosticOnly,runtime,memberId,currentMemberId,publishPhoneRoundIdentity]);
  const sendDelivered=async(group:DeliveredGroup,hole:number,courseId?:string|number,teeId?:string|number,isCurrentScope?:()=>boolean):Promise<WatchDeliveryResult>=>{
    if(!runtime)return{accepted:false,reason:'member-or-lifecycle-changed'};
    try{const context=ownerContextRef.current?.();const scopeValid=isCurrentScope?isCurrentScope():delivered.getSnapshot()?.group===group;
      if(!scopeValid||!runtime.auth.isCurrent()||AppState.currentState!=='active'||!['development','courses','rounds'].includes(runtime.nav.getSnapshot().view)||!context||!canOpenGolfDevelopmentMember(context))return{accepted:false,reason:'member-or-lifecycle-changed'};
      if(group.sourceClass==='STRACKA_INTERNAL'&&(courseId===undefined||teeId===undefined||!delivered.accept(group,{courseId,teeId,hole})))return{accepted:false,reason:'round-expired'};
      if(group.sourceClass==='STRACKA_INTERNAL'){
        // Real Stony Ford delivery is round-driven. The automatic direct-cache
        // coordinator above it owns authorization, bounded retry and ACK status.
        return{accepted:false,reason:'automatic-member-round-delivery'};
      }
      // The receipt was already authenticated/validated by Status. Publish before Watch I/O so navigation cannot discard it.
      const metadata=preparePermittedWatchMetadata(group,hole,courseId,teeId);if(!metadata)return{accepted:false,reason:'selection-unavailable'};
      const activePhoneRound=phoneRoundIdentity?.memberId===memberId?phoneRoundIdentity:null;
      const sameActiveSelection=!!activePhoneRound&&activePhoneRound.publicId===group.publicId&&String(activePhoneRound.courseId)===String(courseId)&&String(activePhoneRound.teeId)===String(teeId);
      if(activePhoneRound&&!sameActiveSelection)return{accepted:false,reason:'round-selection-mismatch'};
      // Real signed course packets must be bound to the phone's persisted scoring round.
      // A derived course/expiry ID is not a phone round and Watch score events would fail
      // the phone's encrypted member-bound round lookup.
      const roundId=sameActiveSelection?activePhoneRound!.roundId:permittedCourseRoundId(group.publicId,group.expiresAt);
      if(!roundId)return{accepted:false,reason:'round-not-active'};
      if(roundId)setActiveRound({memberId,value:{courseName:metadata.courseName,hole:metadata.hole,par:metadata.par,source:metadata.sourceClass==='STRACKA_INTERNAL'?'STRACKA reference':'SIMULATED',roundId}});
      const request=courseId===undefined||teeId===undefined?null:delivered.watchStart({courseId,teeId,hole});let attemptOpen=true;
      const result=await boundedWatchReply(async()=>{
        await runtime.auth.verify();const latest=ownerContextRef.current?.();if(!attemptOpen||AppState.currentState!=='active'||metadata.expiresAt<=Date.now()||!latest||!canOpenGolfDevelopmentMember(latest)||!(request!==null?delivered.isWatchCurrent(request):isCurrentScope?.()===true))return{accepted:false,reason:'member-or-lifecycle-changed'};
        if(request!==null)delivered.watchSending(request);
        const stillCurrent=()=>{const owner=ownerContextRef.current?.();return attemptOpen&&runtime.auth.isCurrent()&&!!owner&&canOpenGolfDevelopmentMember(owner)&&(request!==null?delivered.isWatchCurrent(request):isCurrentScope?.()===true);};
        return sendPermittedWatchMetadata(metadata,stillCurrent);
      },metadata.expiresAt);attemptOpen=false;
      if(request!==null)delivered.watchComplete(request,result);return result;
    }catch{if(delivered.getSnapshot()?.group===group)delivered.clear('auth-invalidated');return{accepted:false,reason:'member-or-lifecycle-changed'};}
  };
  const sendDeliveredRef=useRef<typeof sendDelivered|null>(null);
  // Keep the effect-only auto-handoff callback current without restarting the effect for each render.
  useEffect(()=>{sendDeliveredRef.current=sendDelivered;});
  const lastWatchRoundHandoff=useRef<string|null>(null);
  useEffect(()=>{
    if(diagnosticOnly)return;
    const identity=phoneRoundIdentity,receipt=received;
    if(!identity||identity.memberId!==memberId||identity.publicId==='2XS4FGGP')return;
    const report=(status:string)=>queueMicrotask(()=>setWatchRoundDeliveryStatus(status));
    if(currentMemberId()!==memberId){report('Watch update not attempted: the signed-in account does not match this round.');return;}
    if(!runtime?.auth.isCurrent()){report('Watch update not attempted: the current member session is not verified.');return;}
    if(identity.publicId==='2XS4FGGP'&&!identity.serverReady){report('Your round is saved on this iPhone. Sync it to your account before starting the Watch round.');return;}
    if(!receipt){report(identity.publicId==='2XS4FGGP'?'Round saved on iPhone. Stony Ford has no signed Watch packet in this session; no background delivery is queued.':'Round saved on iPhone. No verified course receipt is available for Watch delivery.');return;}
    if(identity.publicId!==receipt.group.publicId||String(identity.courseId)!==String(receipt.selection.courseId)||String(identity.teeId)!==String(receipt.selection.teeId)){
      report('Round saved on iPhone. The current verified course receipt does not match this course and tee; nothing was sent to Watch.');return;
    }
    const key=`${identity.roundId}:${identity.hole}:${receipt.group.expiresAt}`;
    if(lastWatchRoundHandoff.current===key)return;
    lastWatchRoundHandoff.current=key;
    report('Requesting the currently authorized hole for Watch…');
    const send=sendDeliveredRef.current;if(!send){report('Round saved on iPhone. Watch delivery handler is unavailable; no course packet was queued.');return;}
    void send(receipt.group,identity.hole,identity.courseId,identity.teeId,()=>currentMemberId()===memberId&&phoneRoundIdentity?.roundId===identity.roundId).then(result=>{
      setWatchRoundDeliveryStatus(result.accepted?'Your Watch received the selected course hole.':'Your round is saved on this iPhone. The Watch could not receive the course. Try again later.');
    }).catch(()=>setWatchRoundDeliveryStatus('Your round is saved on this iPhone. The Watch could not receive the course. Try again later.'));
  },[phoneRoundIdentity,received,memberId,currentMemberId,runtime,diagnosticOnly]);
  const watchConnectionStatus=useCallback(async()=>{const v=await readPermittedWatchConnection();return v.ready?'Watch reachable; no new hole has been sent.':permittedWatchFeedback({accepted:false,reason:v.reason});},[]);
  const outlineHost=useMemo<GPSHost>(()=>({
    visibility:()=>AppState.currentState==='active'?'active':AppState.currentState==='inactive'?'inactive':AppState.currentState==='background'?'background':'unknown',
    memberId,currentMember:currentMemberId,
    ownerAllowed:()=>{const context=ownerContextRef.current?.();return (__DEV__||ownerFieldTestEnabled)&&!!context&&canOpenGolfDevelopmentMember(context)&&runtime?.auth.isCurrent()===true;},
    foreground:()=>AppState.currentState==='active'&&runtime?.nav.getSnapshot().view==='development',
    verifyMember:async()=>{if(!runtime)throw Error('Current member required');await runtime.auth.verify();},
    accessToken:async()=>{if(!supabase)return null;const result=await supabase.auth.getSession();const session=result.data.session;return !result.error&&session?.user.id===memberId&&!session.user.is_anonymous?session.access_token:null;},
  }),[memberId,currentMemberId,runtime]);
  const targetReadFix=useCallback((signal?:AbortSignal)=>createNativeCourseFix(outlineHost.verifyMember,()=>runtime?.auth.isCurrent()===true&&currentMemberId()===memberId&&AppState.currentState==='active'&&['nearby','courses'].includes(runtime?.nav.getSnapshot().view??''))(signal),[outlineHost,runtime,currentMemberId,memberId]);
  const [memberCourses,setMemberCourses]=useState<ReturnType<typeof createMemberCourseFlow>|null>(null);
  useEffect(()=>{
    if(diagnosticOnly)return;
    const host={...outlineHost,foreground:()=>AppState.currentState==='active'&&['nearby','courses'].includes(runtime?.nav.getSnapshot().view??'')};
    const native=Platform.OS==='ios'?NativeModules.SoulGolfTransientModule as (MemberCourseNativeBridge&NativeDiscoveryBridge&CompleteNativeBridge&Partial<MemberCourseV2Bridge>)|undefined:undefined;
    const compatible=native&&typeof native.gpsCoursePrepare==='function'&&typeof native.gpsCourseReceive==='function'&&typeof native.gpsCourseStatus==='function'&&typeof native.gpsCourseClear==='function'?native:null;
    const cacheBridgeAvailable=!!native&&native.deviceCourseCacheVersion==='soulgolf.device-course-cache.v1'&&typeof native.deviceCacheOpen==='function'&&typeof native.deviceCacheCommit==='function'&&typeof native.deviceCacheClear==='function'&&typeof native.deviceCacheSelect==='function';
    const v2MemberBridgeAvailable=!!native&&typeof native.memberCourseV2Acquire==='function'&&typeof native.memberCourseV2Open==='function'&&typeof native.memberCourseV2Store==='function';
    const completeBridgeAvailable=v2MemberBridgeAvailable||(!!native&&typeof native.completeCoursePrepare==='function'&&typeof native.completeCourseReceive==='function'&&typeof native.completeCourseStatus==='function'&&typeof native.completeCourseClear==='function');
    // A course-selection flow needs the unified native operation: it renews a
    // stored profile or performs first-time enrollment. Migration alone cannot
    // enroll a member who has no device identity yet.
    const enrollmentBridgeAvailable=!!native&&typeof native.deviceCacheEnsureEnrollmentProfile==='function';
    recordWatchV3Diagnostic(memberId,'native_bridge_availability_checked',!native?'native_module_missing':v2MemberBridgeAvailable?'member_course_v2_bridge_available':!cacheBridgeAvailable?'course_cache_bridge_incomplete':!completeBridgeAvailable?'complete_course_bridge_incomplete':!enrollmentBridgeAvailable?'enrollment_bridge_missing':'course_enrollment_and_cache_bridges_available','course_acquisition');
    let mounted=true,flow:ReturnType<typeof createMemberCourseFlow>|null=null;
    const canUseOwnerReplacement=!!native&&ownerFieldTestEnabled&&ownerFieldCacheReplacementEnabled&&
      typeof native.deviceCacheReplacementAuthority==='function'&&typeof native.deviceCacheReplacementStage==='function'&&
      typeof native.deviceCacheReplacementPreflight==='function'&&
      typeof native.deviceCacheReplacementSignProof==='function'&&typeof native.deviceCacheReplacementRecordProof==='function'&&
      typeof native.deviceCacheReplacementMarkCommitAttempted==='function'&&typeof native.deviceCacheReplacementPending==='function'&&
      typeof native.deviceCacheReplacementV2Readback==='function'&&
      typeof native.deviceCacheReplacementActivate==='function'&&typeof native.deviceCacheReplacementDiscard==='function';
    const replacement=canUseOwnerReplacement?createCacheReplacementTransaction({native,host,
      enabled:true,environment:'development-owner-field-test',projectRef:'rhkaerduobytsmezllpe',
      // Bind the replacement transaction to this authenticated account, rather
      // than requiring the signed-in member to equal the field-test owner.
      ownerMemberId:memberId,
      publishableKey:process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}):null;
    // Use the full course-selection coordinator whenever the native bridge is
    // present. Cache-replacement readiness controls persistence only; it must
    // not prevent a new member from enrolling or reaching signed acquisition
    // preparation. Keep cache-only behavior solely for older native bridges.
    const fieldCache=native&&ownerFieldTestEnabled&&!completeBridgeAvailable?withDeviceCourseCache(native,host,ownerFieldCacheOnlyGeometry):null;
    void host.verifyMember().then(()=>{if(!mounted)return;flow=createMemberCourseFlow({member:memberId,currentMember:currentMemberId,verify:host.verifyMember,foreground:host.foreground,provider:teeDiscovery,discoveryCacheMs:120000,onPerformance:timing=>{if(__DEV__)console.info('[SoulGolf discovery timing]',timing);},onDiagnostic:(stage,code)=>recordWatchV3Diagnostic(memberId,stage,code,'course_acquisition'),nearbyPermitted:nearbyLocationAlreadyPermitted,nearby:createNativeNearbyLocation(host.verifyMember,()=>runtime?.auth.isCurrent()===true&&currentMemberId()===memberId&&host.foreground(),true),geometry:fieldCache??(completeBridgeAvailable&&native?createCompleteGateway(native,host,createNativeCourseFix(host.verifyMember,()=>runtime?.auth.isCurrent()===true&&currentMemberId()===memberId&&host.foreground()),{...(replacement?{replacement:input=>replacement.replace(input),recoverReplacement:()=>replacement.recover(),requirePersistence:true,preflightPermission:true}:{}),diagnostic:code=>recordWatchV3Diagnostic(memberId,code as Parameters<typeof recordWatchV3Diagnostic>[1],code,'course_acquisition'),nativeDiagnostic:recordWatchV3Diagnostic}):createMemberCourseGateway(compatible,host))});
    memberCourseRef.current=flow;setMemberCourses(flow);}).catch(()=>{recordWatchV3Diagnostic(memberId,'course_selection_completed','course_flow_initialization_failed','course_acquisition');});return()=>{mounted=false;memberCourseRef.current=null;flow?.dispose();};
  },[outlineHost,runtime,memberId,currentMemberId,teeDiscovery,diagnosticOnly]);
  const endDelivered=async()=>{setActiveRound(null);delivered.clear();return endSyntheticRound();};
  // A selected/authorized course is not itself an active round. Home may show Resume
  // only for an actual phone round or an explicitly active synthetic workout session.
  const summary:PremiumRoundSummary|null=phoneRoundIdentity?.memberId===memberId&&currentMemberId()===memberId?{courseName:phoneRoundIdentity.courseName,hole:phoneRoundIdentity.hole,par:phoneRoundIdentity.par,source:'Stony Ford field round',roundId:phoneRoundIdentity.roundId}:activeRound?.memberId===memberId&&currentMemberId()===memberId?activeRound.value:null;
  const verifiedRoundPars=useMemo<Readonly<Record<number,number>>>(()=>{if(!received||currentMemberId()!==memberId)return{};const course=received.group.courses.find(value=>value.id===received.selection.courseId),tee=course?.tees.find(value=>value.id===received.selection.teeId);if(!tee)return{};return Object.fromEntries(tee.holes.filter(value=>Number.isInteger(value.par)&&value.par!==null).map(value=>[value.number,value.par as number]));},[received,memberId,currentMemberId]);
  useEffect(()=>{
    if(diagnosticOnly)return;
    const roundId=summary?.roundId,module=NativeModules.SoulWalkWatchConnectivityModule as ({addListener:(eventName:string)=>void;removeListeners:(count:number)=>void;readGolfRoundEvents?:(config:{memberScope:string;roundId:string})=>Promise<{roundId:string;events:unknown}>})|undefined;
    if(!(__DEV__||ownerFieldTestEnabled)||!runtime||!roundId||!module?.readGolfRoundEvents||currentMemberId()!==memberId)return;
    let active=true;
    const publish=async(raw:unknown)=>{try{await runtime.auth.verify();if(!active||currentMemberId()!==memberId||!runtime.auth.isCurrent())return;const events=validateWatchRoundEvents(raw,roundId);setWatchRoundScores({roundId,events});}catch{if(active)setWatchRoundScores({roundId,events:[]});}};
    const refresh=async()=>{try{await runtime.auth.verify();if(!active||currentMemberId()!==memberId)return;const result=await module.readGolfRoundEvents!({memberScope:memberId,roundId});if(result.roundId===roundId)await publish(result.events);}catch{if(active)setWatchRoundScores({roundId,events:[]});}};
    const emitter=new NativeEventEmitter(module),subscription=emitter.addListener('onSoulGolfRoundEvent',(value:{roundId?:string;events?:unknown})=>{if(value?.roundId===roundId)void publish(value.events);});
    void refresh();return()=>{active=false;subscription.remove();};
  },[memberId,currentMemberId,runtime,summary?.roundId,diagnosticOnly]);
  const layoutOwner=ownerContext?.(),ownerLayoutsAllowed=(__DEV__||process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST==='true')&&!!layoutOwner&&canOpenGolfOwnerPreview(layoutOwner)&&runtime?.auth.isCurrent()===true&&currentMemberId()===memberId;
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas, padding: spacing.sm }}>{runtime ? <SoulGolfBetaNavigator controller={runtime.nav} diagnosticOnly={diagnosticOnly} developmentAvailable={canOpenGolfDevelopment(ownerContext?.(),__DEV__||ownerFieldTestEnabled,ownerFieldTestEnabled||process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'||process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true')} bagPersistenceVerified={bagState.confirmedSave} syntheticOnly privateBetaAvailable onExit={onBack} renderers={{
    Clubhouse: props => <SoulGolfClubhouse {...props} activeRound={summary} roundHistorySummary={homeHistory?.memberId===memberId&&currentMemberId()===memberId?homeHistory.summary:undefined} onResumeRound={requestSavedPhoneRoundResume}/>,
    Header: () => <SoulGolfPhotographicHeader/>,
    CourseExplorer: () => <DeliveredCourseExplorer onBack={()=>{void runtime.nav.back();}} key={received?.group.expiresAt??'no-receipt'} received={received} diagnostic={diagnostic} onViewMounted={markView} onGeometryLayout={markMap} onHole={(h,c,t)=>received?sendDelivered(received.group,h,c,t):Promise.resolve({accepted:false,reason:'round-expired'})} onEnd={endDelivered} memberPresentation memberSearch={memberCourses?<MemberCoursesScreen targetMemberScope={memberId} currentMember={currentMemberId} memberSessionCurrent={phoneScoreSessionCurrent} onPhoneRoundSaved={publishPhoneHoleScore} onStartRoundWatchDelivery={resumeWatchRoundDelivery} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={bagClubs} ownerLayoutsAllowed={ownerLayoutsAllowed} flow={memberCourses} resumeRoundRequest={courseRoundResumeRequest} resumeNotice={courseResumeNotice} onRetryResumeRoundRequest={retryCourseRoundResume} onResumeRoundRequestHandled={finishCourseRoundResume} onBack={()=>{void runtime.nav.back();}}/>:<Text>Preparing course search…</Text>} onStatus={()=>{void runtime.nav.open('development');}} preview={<SoulGolfCourseSelection onBack={()=>{void runtime.nav.back();}} onEndRound={endDelivered} onRoundDelivery={runtime.onSnapshot} onSnapshot={runtime.onSnapshot} onOSMMeasurement={runtime.onOSMMeasurement} onSourceChange={runtime.onSourceChange} onBag={()=>{void runtime.nav.open('bag');}}/>}/>,
    NearbyCourses: () => memberCourses?<MemberCoursesScreen targetMemberScope={memberId} currentMember={currentMemberId} memberSessionCurrent={phoneScoreSessionCurrent} onPhoneRoundSaved={publishPhoneHoleScore} onStartRoundWatchDelivery={resumeWatchRoundDelivery} syncPhoneRound={syncPhoneRound} startPhoneRound={startPhoneRound} targetReadFix={targetReadFix} targetClubs={bagClubs} ownerLayoutsAllowed={ownerLayoutsAllowed} flow={memberCourses} resumeRoundRequest={courseRoundResumeRequest} resumeNotice={courseResumeNotice} onRetryResumeRoundRequest={retryCourseRoundResume} onResumeRoundRequestHandled={finishCourseRoundResume} onBack={()=>{void runtime.nav.back();}}/>:<><Pressable accessibilityRole="button" onPress={()=>{void runtime.nav.back();}} style={{minHeight:44,justifyContent:'center'}}><Text>‹ Golf Home</Text></Pressable><Text>Preparing nearby courses…</Text></>,
    TeeTimes: () => <TeeTimesScreen session={teeSession} onChange={setTeeSession} provider={teeDiscovery} onNearby={createNativeNearbyLocation(()=>runtime.auth.verify(),()=>runtime.auth.isCurrent()&&currentMemberId()===memberId&&runtime.nav.getSnapshot().view==='tee-times')} canUseCourse={()=>false} onUseCourse={()=>{}} onFindCourse={()=>{void runtime.nav.open('courses');}}/>,
    RoundOverview: statistics => <SoulGolfRoundOverview statistics={statistics} activeRound={summary} requestedResumeRoundId={requestedResumeRoundId} onResumeRequestHandled={consumeSavedPhoneRoundResume} holePars={verifiedRoundPars} watchScores={summary?.roundId&&watchRoundScores?.roundId===summary.roundId?watchRoundScores.events:[]} memberId={memberId} currentMember={currentMemberId} memberSessionCurrent={phoneScoreSessionCurrent} group={received?.group??null} readCachedTeeOptions={()=>memberCourseRef.current?.getSnapshot().map?.fieldRoundOptions?.()??[]} syncRound={syncPhoneRound} startRound={startPhoneRound} loadRoundHistory={loadPhoneRoundHistory} onRoundIdentity={publishPhoneRoundIdentity} onResumeRequested={onPhoneRoundResumeRequested} onResumeRound={resumeWatchRoundDelivery} onRoundRestored={showRestoredRoundOnMap} watchDeliveryStatus={watchRoundDeliveryStatus}/>,
    MyGolfBag: () => memberBag?<PersistentBagPanel clubs={bagClubs} state={bagState} onSave={async next=>{await memberBag.save(next);}} onRetry={()=>{void memberBag.load().catch(()=>{});}}/>:<Text accessibilityRole="alert">Saved Golf Bag is available only in the verified Soulanova Development app.</Text>,
    GPS: () => <SoulGolfPlayScreen onExplore={()=>{void runtime.nav.open('courses');}} onBag={()=>{void runtime.nav.open('bag');}}/>,
    Development: () => diagnosticOnly ? <>
      <OwnerCourseSnapshotDiagnostic enabled={ownerFieldTestEnabled&&ownerLayoutsAllowed&&runtime.nav.getSnapshot().view==='development'} memberId={memberId} courseId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?String(phoneRoundIdentity.courseId):null} teeId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?String(phoneRoundIdentity.teeId):null} verifySession={async()=>{if(!runtime)throw Error('Owner session unavailable.');await runtime.auth.verify();}}/>
      <OwnerWatchV3RequestDiagnostic enabled={ownerFieldTestEnabled&&ownerLayoutsAllowed&&runtime.nav.getSnapshot().view==='development'} memberId={memberId}/>
    </> : <>{ownerFieldTestEnabled&&ownerLayoutsAllowed&&<OwnerWatchReadinessDiagnostic enabled={ownerFieldTestEnabled&&ownerLayoutsAllowed&&runtime.nav.getSnapshot().view==='development'} memberId={memberId} currentMember={currentMemberId} verifySession={async()=>{if(!runtime)throw Error('Owner session unavailable.');await runtime.auth.verify();}} selectedRoundId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?phoneRoundIdentity.roundId:null} selectedCourseId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?phoneRoundIdentity.courseId:null} selectedTeeId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?phoneRoundIdentity.teeId:null}/>}
      {ownerFieldTestEnabled&&ownerLayoutsAllowed&&<OwnerCourseSnapshotDiagnostic enabled={ownerFieldTestEnabled&&ownerLayoutsAllowed&&runtime.nav.getSnapshot().view==='development'} memberId={memberId} courseId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?String(phoneRoundIdentity.courseId):null} teeId={phoneRoundIdentity?.memberId===memberId&&phoneRoundIdentity.publicId==='2XS4FGGP'?String(phoneRoundIdentity.teeId):null} verifySession={async()=>{if(!runtime)throw Error('Owner session unavailable.');await runtime.auth.verify();}}/>}<OwnerWatchV3RequestDiagnostic enabled={ownerFieldTestEnabled&&ownerLayoutsAllowed&&runtime.nav.getSnapshot().view==='development'} memberId={memberId}/>{ownerFieldTestEnabled&&<OwnerDeviceMetadataExport client={supabase} currentMember={currentMemberId}/>}{ownerFieldTestEnabled&&<SyntheticWatchScorecardV2Test memberId={memberId} currentMember={currentMemberId}/>}{__DEV__&&<NativeOutlineDevelopment host={outlineHost}/>}{diagnostic.stage==='navigation-unavailable'&&<Text>Course remains in RAM, but automatic Explore navigation was denied. No automatic provider retry.</Text>}{__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'&&<OwnerCourseDelivery onReceipt={presentDelivered} readWatchStatus={watchConnectionStatus} received={received} endRound={endDelivered} onOpenExplore={()=>{void runtime.nav.open('courses');}} onGroup={sendDelivered} createConnection={(sourceClass,onClear)=>{if(!supabase||!ownerContext)throw Error('Development client unavailable');return bindDevelopmentOwnerDelivery({scopeClass:sourceClass,enabled:true,separatelyApprovedSetup:true,client:supabase,context:ownerContext,focused:()=>runtime.nav.getSnapshot().view==='development',installationCurrent:()=>currentMemberId()===memberId,approvedOrigin:process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_ORIGIN??'',approvedUntil:Date.now()+300000,grantId:'OWNER-enrollment',onClear});}}/>}<Text accessibilityLiveRegion="polite">Live GPS remains disabled. Course delivery is separate from GPS. Otterkill OSM Preview and fictional DEMO are not verified STRACKA GPS.</Text>{__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true'&&process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP!=='true'&&<SoulGolfConnectionSetup onWatchObservation={runtime.onConnectionObservation} createConnection={onClear=>{if(!supabase||!ownerContext)throw Error('Development client unavailable');return bindDevelopmentOwnerDelivery({enabled:true,separatelyApprovedSetup:true,client:supabase,context:ownerContext,focused:()=>runtime.nav.getSnapshot().view==='development',installationCurrent:()=>currentMemberId()===memberId,approvedOrigin:process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_ORIGIN??'',approvedUntil:Date.now()+300000,grantId:'DEMO-connection',onClear});}}/>}</>
  }}/> : <><Pressable accessibilityRole="button" accessibilityLabel="Back to Programs" onPress={onBack} style={{ minHeight: 48, justifyContent: 'center' }}><Text>← Programs</Text></Pressable><Text accessibilityLiveRegion="polite">{supabase ? error : 'Development account connection is not configured. Return to Programs.'}</Text></>}</SafeAreaView>;
}
