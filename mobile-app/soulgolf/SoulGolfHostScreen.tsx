import {createMemberBagSession} from './touchTarget/memberBag';
import {createCompleteGateway,type CompleteNativeBridge} from './completeCourse/nativeGateway';
import type {NativeDiscoveryBridge} from './memberCourses/discovery';
import {MemberCoursesScreen} from './memberCourses/MemberCoursesScreen';
import {createMemberCourseFlow} from './memberCourses/flow';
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
import { AppState, NativeModules, Platform, Pressable, SafeAreaView, Text } from 'react-native';
import { supabase } from '../supabase';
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
import { createOSMWatchAdapter } from './osmWatchSnapshot';
import type { OSMPreviewMeasurement } from './osmWatchSnapshot';
import { createGolfWatchSnapshotAdapter } from './watchSnapshot';
import {permittedWatchFeedback} from './watchFeedback';
import {preparePermittedWatchMetadata,sendPermittedWatchMetadata,readPermittedWatchConnection} from './permittedWatchRound';
import {createDeliveredCourseState} from './deliveredCourseState';
import {DeliveredCourseExplorer} from './DeliveredCourseExplorer';
import type {DeliveredGroup} from './realCourseOutline';

import {boundedWatchReply} from './watchReceipt';
import {OwnerCourseDelivery} from './OwnerCourseDelivery';
import {OwnerDeviceMetadataExport} from './OwnerDeviceMetadataExport';
import {SoulGolfConnectionSetup} from './SoulGolfConnectionSetup';
import {bindDevelopmentOwnerDelivery} from './nativeTransientModule';
import {publishSyntheticRound,endSyntheticRound} from './roundWatch';
import {canOpenGolfOwnerPreview} from './ownerPreview';
import type {GolfWatchObservation,WatchDeliveryResult} from './watchDemo';
import type {GolfOwnerContext} from './ownerPreview';
import type { SnapshotListener } from './canonical/src/domain/explorerSnapshot';

type Controller = ReturnType<typeof createGolfNavigation>;
function SessionBag({auth,bag}:{auth:ReturnType<typeof createCheckpointGolfAuth>['boundary'];bag:ReturnType<typeof createMemberBagSession>}){
 const clubs:Club[]=useSyncExternalStore(bag.subscribe,bag.read,bag.read);
 return <><Text style={{...typography.caption,color:colors.muted}}>Your bag stays in this SoulGolf session only. No cloud sync.</Text><Bag sessionOnly clubs={clubs} unit="yd" onSave={async next=>{await auth.verify();if(!auth.isCurrent())throw Error('Member changed.');bag.save(next);}}/></>;
}
export default function SoulGolfHostScreen({ memberId, currentMemberId, ownerContext, onBack }: { memberId: string; currentMemberId: () => string | null; ownerContext?:()=>GolfOwnerContext; onBack: () => void }) {
  const memberCourseRef=useRef<ReturnType<typeof createMemberCourseFlow>|null>(null);
  const memberBag=useMemo(()=>createMemberBagSession(memberId,currentMemberId),[memberId,currentMemberId]);
  const bagClubs=useSyncExternalStore(memberBag.subscribe,memberBag.read,memberBag.read);
  useEffect(()=>()=>memberBag.dispose(),[memberBag]);
  const [activeRound,setActiveRound]=useState<{memberId:string;value:PremiumRoundSummary}|null>(null);
  const [teeSession,setTeeSession]=useState(initialTeeSession);
  const teeDiscovery=useMemo(()=>new CourseBookingDiscovery(new MappedCourseDirectory(),new ZippopotamusProvider()),[]);
  const [runtime, setRuntime] = useState<{ nav: Controller; auth: ReturnType<typeof createCheckpointGolfAuth>['boundary']; onSnapshot: (event:Parameters<SnapshotListener>[0])=>Promise<{accepted:boolean;reason?:string}>; onOSMMeasurement: (value:OSMPreviewMeasurement)=>void; onSourceChange: (source:'osm'|'synthetic'|'none')=>void; onConnectionObservation:(value:GolfWatchObservation)=>Promise<{accepted:boolean}> } | null>(null);
  const delivered=useMemo(()=>createDeliveredCourseState(memberId,currentMemberId),[memberId,currentMemberId]);
  const received=useSyncExternalStore(delivered.subscribe,delivered.getSnapshot,()=>null);
  const diagnostic=useSyncExternalStore(delivered.subscribe,delivered.getDiagnosticsSnapshot,delivered.getDiagnosticsSnapshot);
  const markView=useCallback(()=>delivered.mark('view-mounted'),[delivered]);
  const markMap=useCallback(()=>delivered.mark('map-laid-out'),[delivered]);
  useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s!=='active')delivered.background();});return()=>{sub.remove();delivered.clear('host-exit');};},[delivered]);
  const [error, setError] = useState('Verifying your Development membership…');
  const ownerContextRef=useRef(ownerContext);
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
    const clearWatch = () => { void snapshots.clear().catch(() => {}); void osmWatch.clear().catch(() => {}); void connectionWatch.clear().catch(()=>{}); };
    let stopNavigation: (() => void) | null = null;
    const invalidated = link.boundary.onInvalidate(() => { memberBag.clear();delivered.clear('auth-invalidated');setActiveRound(null);clearWatch(); if (active) onBack(); });
    // Synthetic Beta has no native GPS watcher, OS permission request or live yardage.
    const gps = createGolfGPSAdapter({ auth: link.boundary, controller: { async start() { throw Error('Live GPS is disabled in synthetic Beta.'); }, stop() {}, dispose() {} }, acquire: () => foregroundLocationOwnership.acquireGolfForeground() });
    const permission = createGolfPermissionAdapter({ auth: link.boundary, api: { current: async () => ({ status: 'denied', canAskAgain: false }), request: async () => ({ status: 'denied', canAskAgain: false }) } });
    void (async () => {
      try {
        await link.boundary.verify(); if (!active) return;
        nav = createGolfNavigation({ initialView: 'home',developmentEnabled:()=>canOpenGolfDevelopment(ownerContextRef.current?.(),__DEV__,process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'||process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true'), auth: link.boundary, gps, permission, privateBetaEnabled: () => active && currentMemberId() === memberId, resetCanonicalState() {}, onExit: () => { active = false;delivered.clear('host-exit'); visibleSource = 'none'; clearWatch(); onBack(); } });
        let previousView=nav.getSnapshot().view;
        stopNavigation = nav.subscribe(() => {const view=nav!.getSnapshot().view;if(['nearby','courses'].includes(previousView)&&!['nearby','courses'].includes(view))memberCourseRef.current?.leave();if(view!=='courses'||previousView==='development')clearWatch();previousView=view;});
        await nav.verify(); if (!active || !link.boundary.isCurrent()) return;
        await nav.visibility({ focused: true, foreground: AppState.currentState === 'active' });
        if (active) setRuntime({ nav, auth: link.boundary, onSnapshot: async event => {if(event.round&&event.kind==='snapshot'){await link.boundary.verify();const context=ownerContextRef.current?.();if(!active||AppState.currentState!=='active'||nav?.getSnapshot().view!=='courses'||!context||!canOpenGolfOwnerPreview(context))return{accepted:false,reason:'member-or-lifecycle-changed'};const summary=premiumSyntheticSummary(event);if(summary)setActiveRound({memberId,value:summary});const roundResult=await publishSyntheticRound(event);if(!roundResult.accepted)return roundResult;}return snapshots.snapshot(event).catch(()=>{clearWatch();return{accepted:false,reason:'message-delivery-failed'};});}, onOSMMeasurement: event => { void osmSnapshot(event).catch(clearWatch); }, onConnectionObservation:value=>connectionWatch.publish(value), onSourceChange: source => { if(visibleSource!==source){visibleSource = source; clearWatch();} } });
      } catch { if (active) setError('Member verification unavailable. Return to Programs and sign in normally.'); }
    })();
    const visibility = AppState.addEventListener('change', state => { if (state !== 'active') clearWatch(); void nav?.visibility({ focused: true, foreground: state === 'active' }).catch(() => {}); });
    return () => { active = false; stopNavigation?.(); void snapshots.dispose().catch(() => {}); void osmWatch.dispose().catch(() => {}); void connectionWatch.dispose().catch(()=>{}); visibility.remove(); invalidated(); nav?.dispose(); permission.dispose(); gps.dispose(); link.dispose(); };
  }, [memberId, currentMemberId, onBack,delivered,memberBag]);
  const presentDelivered=(group:DeliveredGroup,hole:number,courseId:string|number,teeId:string|number,isCurrentScope:()=>boolean)=>{
    const context=ownerContextRef.current?.();if(!runtime||!isCurrentScope()||!runtime.auth.isCurrent()||AppState.currentState!=='active'||runtime.nav.getSnapshot().view!=='development'||!context||!canOpenGolfOwnerPreview(context))return false;
    if(!delivered.accept(group,{courseId,teeId,hole}))return false;setActiveRound(null);
    // Publish before navigation and independently of any Watch reply. Never wait on Watch to display.
    void runtime.nav.open('courses').then(opened=>{if(!opened)delivered.navigationFailed();}).catch(()=>delivered.navigationFailed());return true;
  };
  const sendDelivered=async(group:DeliveredGroup,hole:number,courseId?:string|number,teeId?:string|number,isCurrentScope?:()=>boolean):Promise<WatchDeliveryResult>=>{
    if(!runtime)return{accepted:false,reason:'member-or-lifecycle-changed'};
    try{const context=ownerContextRef.current?.();const scopeValid=isCurrentScope?isCurrentScope():delivered.getSnapshot()?.group===group;
      if(!scopeValid||!runtime.auth.isCurrent()||AppState.currentState!=='active'||!['development','courses'].includes(runtime.nav.getSnapshot().view)||!context||!canOpenGolfOwnerPreview(context))return{accepted:false,reason:'member-or-lifecycle-changed'};
      if(group.sourceClass==='STRACKA_INTERNAL'&&(courseId===undefined||teeId===undefined||!delivered.accept(group,{courseId,teeId,hole})))return{accepted:false,reason:'round-expired'};
      // The receipt was already authenticated/validated by Status. Publish before Watch I/O so navigation cannot discard it.
      const metadata=preparePermittedWatchMetadata(group,hole,courseId,teeId);if(!metadata)return{accepted:false,reason:'selection-unavailable'};
      const request=courseId===undefined||teeId===undefined?null:delivered.watchStart({courseId,teeId,hole});let attemptOpen=true;
      const result=await boundedWatchReply(async()=>{
        await runtime.auth.verify();const latest=ownerContextRef.current?.();if(!attemptOpen||AppState.currentState!=='active'||metadata.expiresAt<=Date.now()||!latest||!canOpenGolfOwnerPreview(latest)||!(request!==null?delivered.isWatchCurrent(request):isCurrentScope?.()===true))return{accepted:false,reason:'member-or-lifecycle-changed'};
        if(request!==null)delivered.watchSending(request);
        return sendPermittedWatchMetadata(metadata,()=>{const owner=ownerContextRef.current?.();return attemptOpen&&runtime.auth.isCurrent()&&!!owner&&canOpenGolfOwnerPreview(owner)&&(request!==null?delivered.isWatchCurrent(request):isCurrentScope?.()===true);});
      },metadata.expiresAt);attemptOpen=false;
      if(request!==null)delivered.watchComplete(request,result);return result;
    }catch{if(delivered.getSnapshot()?.group===group)delivered.clear('auth-invalidated');return{accepted:false,reason:'member-or-lifecycle-changed'};}
  };
  const watchConnectionStatus=useCallback(async()=>{const v=await readPermittedWatchConnection();return v.ready?'Watch reachable; no new hole has been sent.':permittedWatchFeedback({accepted:false,reason:v.reason});},[]);
  const outlineHost=useMemo<GPSHost>(()=>({
    visibility:()=>AppState.currentState==='active'?'active':AppState.currentState==='inactive'?'inactive':AppState.currentState==='background'?'background':'unknown',
    memberId,currentMember:currentMemberId,
    ownerAllowed:()=>{const context=ownerContextRef.current?.();return __DEV__&&!!context&&canOpenGolfOwnerPreview(context)&&runtime?.auth.isCurrent()===true;},
    foreground:()=>AppState.currentState==='active'&&runtime?.nav.getSnapshot().view==='development',
    verifyMember:async()=>{if(!runtime)throw Error('Current member required');await runtime.auth.verify();},
    accessToken:async()=>{if(!supabase)return null;const result=await supabase.auth.getSession();const session=result.data.session;return !result.error&&session?.user.id===memberId&&!session.user.is_anonymous?session.access_token:null;},
  }),[memberId,currentMemberId,runtime]);
  const targetReadFix=useCallback((signal?:AbortSignal)=>createNativeCourseFix(outlineHost.verifyMember,()=>outlineHost.ownerAllowed()&&AppState.currentState==='active'&&['nearby','courses'].includes(runtime?.nav.getSnapshot().view??''))(signal),[outlineHost,runtime]);
  const [memberCourses,setMemberCourses]=useState<ReturnType<typeof createMemberCourseFlow>|null>(null);
  useEffect(()=>{
    const host={...outlineHost,foreground:()=>AppState.currentState==='active'&&['nearby','courses'].includes(runtime?.nav.getSnapshot().view??'')};
    const native=__DEV__&&Platform.OS==='ios'?NativeModules.SoulGolfTransientModule as (MemberCourseNativeBridge&NativeDiscoveryBridge&CompleteNativeBridge)|undefined:undefined;
    const compatible=native&&typeof native.gpsCoursePrepare==='function'&&typeof native.gpsCourseReceive==='function'&&typeof native.gpsCourseStatus==='function'&&typeof native.gpsCourseClear==='function'?native:null;
    let mounted=true,flow:ReturnType<typeof createMemberCourseFlow>|null=null;
    void host.verifyMember().then(()=>{if(!mounted)return;flow=createMemberCourseFlow({member:memberId,currentMember:currentMemberId,verify:host.verifyMember,foreground:host.foreground,provider:teeDiscovery,discoveryCacheMs:120000,onPerformance:timing=>{if(__DEV__)console.info('[SoulGolf discovery timing]',timing);},nearbyPermitted:nearbyLocationAlreadyPermitted,nearby:createNativeNearbyLocation(host.verifyMember,()=>host.ownerAllowed()&&host.foreground()),geometry:native&&typeof native.completeCoursePrepare==='function'&&typeof native.completeCourseReceive==='function'&&typeof native.completeCourseStatus==='function'&&typeof native.completeCourseClear==='function'?createCompleteGateway(native,host,createNativeCourseFix(host.verifyMember,()=>host.ownerAllowed()&&host.foreground())):createMemberCourseGateway(compatible,host)});
    memberCourseRef.current=flow;setMemberCourses(flow);}).catch(()=>{});return()=>{mounted=false;memberCourseRef.current=null;flow?.dispose();};
  },[outlineHost,runtime,memberId,currentMemberId,teeDiscovery]);
  const endDelivered=async()=>{setActiveRound(null);delivered.clear();return endSyntheticRound();};
  const deliveredRound=received?preparePermittedWatchMetadata(received.group,received.selection.hole,received.selection.courseId,received.selection.teeId):null;
  const summary:PremiumRoundSummary|null=deliveredRound?{courseName:deliveredRound.courseName,hole:deliveredRound.hole,par:deliveredRound.par,source:deliveredRound.sourceClass==='STRACKA_INTERNAL'?'STRACKA reference':'SIMULATED'}:activeRound?.memberId===memberId&&currentMemberId()===memberId?activeRound.value:null;
  const layoutOwner=ownerContext?.(),ownerLayoutsAllowed=(__DEV__||process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST==='true')&&!!layoutOwner&&canOpenGolfOwnerPreview(layoutOwner)&&runtime?.auth.isCurrent()===true&&currentMemberId()===memberId;
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas, padding: spacing.sm }}>{runtime ? <SoulGolfBetaNavigator controller={runtime.nav} developmentAvailable={canOpenGolfDevelopment(ownerContext?.(),__DEV__,process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'||process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true')} syntheticOnly privateBetaAvailable onExit={onBack} renderers={{
    Clubhouse: props => <SoulGolfClubhouse {...props} activeRound={summary}/>,
    Header: () => <SoulGolfPhotographicHeader/>,
    CourseExplorer: () => <DeliveredCourseExplorer onBack={()=>{void runtime.nav.back();}} key={received?.group.expiresAt??'no-receipt'} received={received} diagnostic={diagnostic} onViewMounted={markView} onGeometryLayout={markMap} onHole={(h,c,t)=>received?sendDelivered(received.group,h,c,t):Promise.resolve({accepted:false,reason:'round-expired'})} onEnd={endDelivered} memberPresentation memberSearch={memberCourses?<MemberCoursesScreen targetMemberScope={memberId} targetReadFix={targetReadFix} targetClubs={bagClubs} ownerLayoutsAllowed={ownerLayoutsAllowed} flow={memberCourses} onBack={()=>{void runtime.nav.back();}}/>:<Text>Preparing course search…</Text>} onStatus={()=>{void runtime.nav.open('development');}} preview={<SoulGolfCourseSelection onBack={()=>{void runtime.nav.back();}} onEndRound={endDelivered} onRoundDelivery={runtime.onSnapshot} onSnapshot={runtime.onSnapshot} onOSMMeasurement={runtime.onOSMMeasurement} onSourceChange={runtime.onSourceChange} onBag={()=>{void runtime.nav.open('bag');}}/>}/>,
    NearbyCourses: () => memberCourses?<MemberCoursesScreen targetMemberScope={memberId} targetReadFix={targetReadFix} targetClubs={bagClubs} ownerLayoutsAllowed={ownerLayoutsAllowed} flow={memberCourses} onBack={()=>{void runtime.nav.back();}}/>:<><Pressable accessibilityRole="button" onPress={()=>{void runtime.nav.back();}} style={{minHeight:44,justifyContent:'center'}}><Text>‹ Golf Home</Text></Pressable><Text>Preparing nearby courses…</Text></>,
    TeeTimes: () => <TeeTimesScreen session={teeSession} onChange={setTeeSession} provider={teeDiscovery} onNearby={createNativeNearbyLocation(()=>runtime.auth.verify(),()=>runtime.auth.isCurrent()&&currentMemberId()===memberId&&runtime.nav.getSnapshot().view==='tee-times')} canUseCourse={()=>false} onUseCourse={()=>{}} onFindCourse={()=>{void runtime.nav.open('courses');}}/>,
    RoundOverview: statistics => <SoulGolfRoundOverview statistics={statistics} activeRound={summary} onResume={()=>{void runtime.nav.open('courses');}}/>,
    MyGolfBag: () => <SessionBag auth={runtime.auth} bag={memberBag}/>,
    GPS: () => <SoulGolfPlayScreen onExplore={()=>{void runtime.nav.open('courses');}} onBag={()=>{void runtime.nav.open('bag');}}/>,
    Development: () => <>{!__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST==='true'&&<OwnerDeviceMetadataExport client={supabase}/>}{__DEV__&&<NativeOutlineDevelopment host={outlineHost}/>}{diagnostic.stage==='navigation-unavailable'&&<Text>Course remains in RAM, but automatic Explore navigation was denied. No automatic provider retry.</Text>}{__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'&&<OwnerCourseDelivery onReceipt={presentDelivered} readWatchStatus={watchConnectionStatus} received={received} endRound={endDelivered} onOpenExplore={()=>{void runtime.nav.open('courses');}} onGroup={sendDelivered} createConnection={(sourceClass,onClear)=>{if(!supabase||!ownerContext)throw Error('Development client unavailable');return bindDevelopmentOwnerDelivery({scopeClass:sourceClass,enabled:true,separatelyApprovedSetup:true,client:supabase,context:ownerContext,focused:()=>runtime.nav.getSnapshot().view==='development',installationCurrent:()=>currentMemberId()===memberId,approvedOrigin:process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_ORIGIN??'',approvedUntil:Date.now()+300000,grantId:'OWNER-enrollment',onClear});}}/>}<Text accessibilityLiveRegion="polite">Live GPS remains disabled. Course delivery is separate from GPS. Otterkill OSM Preview and fictional DEMO are not verified STRACKA GPS.</Text>{__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true'&&process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP!=='true'&&<SoulGolfConnectionSetup onWatchObservation={runtime.onConnectionObservation} createConnection={onClear=>{if(!supabase||!ownerContext)throw Error('Development client unavailable');return bindDevelopmentOwnerDelivery({enabled:true,separatelyApprovedSetup:true,client:supabase,context:ownerContext,focused:()=>runtime.nav.getSnapshot().view==='development',installationCurrent:()=>currentMemberId()===memberId,approvedOrigin:process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_ORIGIN??'',approvedUntil:Date.now()+300000,grantId:'DEMO-connection',onClear});}}/>}</>,
  }}/> : <><Pressable accessibilityRole="button" accessibilityLabel="Back to Programs" onPress={onBack} style={{ minHeight: 48, justifyContent: 'center' }}><Text>← Programs</Text></Pressable><Text accessibilityLiveRegion="polite">{supabase ? error : 'Development account connection is not configured. Return to Programs.'}</Text></>}</SafeAreaView>;
}
