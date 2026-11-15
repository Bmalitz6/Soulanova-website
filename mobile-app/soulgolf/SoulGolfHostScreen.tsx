import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, SafeAreaView, Text } from 'react-native';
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
import {sendPermittedWatchRound} from './permittedWatchRound';
import {OwnerCourseDelivery} from './OwnerCourseDelivery';
import {SoulGolfConnectionSetup} from './SoulGolfConnectionSetup';
import {bindDevelopmentOwnerDelivery} from './nativeTransientModule';
import {publishSyntheticRound,endSyntheticRound} from './roundWatch';
import {canOpenGolfOwnerPreview} from './ownerPreview';
import type {GolfWatchObservation} from './watchDemo';
import type {GolfOwnerContext} from './ownerPreview';
import type { SnapshotListener } from './canonical/src/domain/explorerSnapshot';

type Controller = ReturnType<typeof createGolfNavigation>;
function SessionBag({ auth }: { auth: ReturnType<typeof createCheckpointGolfAuth>['boundary'] }) {
  const [clubs, setClubs] = useState<Club[]>([]);
  return <><Text>Private Beta · bag changes are kept for this screen session only, not synced or migrated.</Text><Bag sessionOnly clubs={clubs} unit="yd" onSave={async next => { await auth.verify(); if (!auth.isCurrent()) throw Error('Member changed.'); setClubs(next); }}/></>;
}
export default function SoulGolfHostScreen({ memberId, currentMemberId, ownerContext, onBack }: { memberId: string; currentMemberId: () => string | null; ownerContext?:()=>GolfOwnerContext; onBack: () => void }) {
  const [runtime, setRuntime] = useState<{ nav: Controller; auth: ReturnType<typeof createCheckpointGolfAuth>['boundary']; onSnapshot: (event:Parameters<SnapshotListener>[0])=>Promise<{accepted:boolean;reason?:string}>; onOSMMeasurement: (value:OSMPreviewMeasurement)=>void; onSourceChange: (source:'osm'|'synthetic'|'none')=>void; onConnectionObservation:(value:GolfWatchObservation)=>Promise<{accepted:boolean}> } | null>(null);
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
    const connectionWatch=createNativeGolfWatchDemo(async()=>{await link.boundary.verify();const context=ownerContextRef.current?.();return active&&AppState.currentState==='active'&&nav?.getSnapshot().view==='gps'&&link.boundary.isCurrent()&&!!context&&canOpenGolfOwnerPreview(context);});
    const clearWatch = () => { void snapshots.clear().catch(() => {}); void osmWatch.clear().catch(() => {}); void connectionWatch.clear().catch(()=>{}); };
    let stopNavigation: (() => void) | null = null;
    const invalidated = link.boundary.onInvalidate(() => { clearWatch(); if (active) onBack(); });
    // Synthetic Beta has no native GPS watcher, OS permission request or live yardage.
    const gps = createGolfGPSAdapter({ auth: link.boundary, controller: { async start() { throw Error('Live GPS is disabled in synthetic Beta.'); }, stop() {}, dispose() {} }, acquire: () => foregroundLocationOwnership.acquireGolfForeground() });
    const permission = createGolfPermissionAdapter({ auth: link.boundary, api: { current: async () => ({ status: 'denied', canAskAgain: false }), request: async () => ({ status: 'denied', canAskAgain: false }) } });
    void (async () => {
      try {
        await link.boundary.verify(); if (!active) return;
        nav = createGolfNavigation({ initialView: 'courses', auth: link.boundary, gps, permission, privateBetaEnabled: () => active && currentMemberId() === memberId, resetCanonicalState() {}, onExit: () => { active = false; visibleSource = 'none'; clearWatch(); onBack(); } });
        let previousView=nav.getSnapshot().view;
        stopNavigation = nav.subscribe(() => {const view=nav!.getSnapshot().view;if(view!=='courses'||previousView==='gps')clearWatch();previousView=view;});
        await nav.verify(); if (!active || !link.boundary.isCurrent()) return;
        await nav.visibility({ focused: true, foreground: AppState.currentState === 'active' });
        if (active) setRuntime({ nav, auth: link.boundary, onSnapshot: async event => {if(event.round&&event.kind==='snapshot'){await link.boundary.verify();const context=ownerContextRef.current?.();if(!active||AppState.currentState!=='active'||nav?.getSnapshot().view!=='courses'||!context||!canOpenGolfOwnerPreview(context))return{accepted:false,reason:'member-or-lifecycle-changed'};const roundResult=await publishSyntheticRound(event);if(!roundResult.accepted)return roundResult;}return snapshots.snapshot(event).catch(()=>{clearWatch();return{accepted:false,reason:'message-delivery-failed'};});}, onOSMMeasurement: event => { void osmSnapshot(event).catch(clearWatch); }, onConnectionObservation:value=>connectionWatch.publish(value), onSourceChange: source => { if(visibleSource!==source){visibleSource = source; clearWatch();} } });
      } catch { if (active) setError('Member verification unavailable. Return to Programs and sign in normally.'); }
    })();
    const visibility = AppState.addEventListener('change', state => { if (state !== 'active') clearWatch(); void nav?.visibility({ focused: true, foreground: state === 'active' }).catch(() => {}); });
    return () => { active = false; stopNavigation?.(); void snapshots.dispose().catch(() => {}); void osmWatch.dispose().catch(() => {}); void connectionWatch.dispose().catch(()=>{}); visibility.remove(); invalidated(); nav?.dispose(); permission.dispose(); gps.dispose(); link.dispose(); };
  }, [memberId, currentMemberId, onBack]);
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F8F5', padding: 12 }}>{runtime ? <SoulGolfBetaNavigator controller={runtime.nav} syntheticOnly privateBetaAvailable onExit={onBack} renderers={{
    Header: () => <SoulGolfPhotographicHeader/>,
    CourseExplorer: () => <SoulGolfCourseSelection onEndRound={endSyntheticRound} onRoundDelivery={runtime.onSnapshot} onSnapshot={runtime.onSnapshot} onOSMMeasurement={runtime.onOSMMeasurement} onSourceChange={runtime.onSourceChange} onBag={()=>{void runtime.nav.open('bag');}}/>,
    MyGolfBag: () => <SessionBag auth={runtime.auth}/>,
    GPS: () => <>{__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP==='true'&&<OwnerCourseDelivery onGroup={async(group,hole,courseId,teeId,isCurrentScope)=>{await runtime.auth.verify();const context=ownerContextRef.current?.();if(!isCurrentScope?.()||AppState.currentState!=='active'||runtime.nav.getSnapshot().view!=='gps'||!context||!canOpenGolfOwnerPreview(context))return{accepted:false};return sendPermittedWatchRound(group,hole,courseId,teeId);}} createConnection={(sourceClass,onClear)=>{if(!supabase||!ownerContext)throw Error('Development client unavailable');return bindDevelopmentOwnerDelivery({scopeClass:sourceClass,enabled:true,separatelyApprovedSetup:true,client:supabase,context:ownerContext,focused:()=>runtime.nav.getSnapshot().view==='gps',installationCurrent:()=>currentMemberId()===memberId,approvedOrigin:process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_ORIGIN??'',approvedUntil:Date.now()+300000,grantId:'OWNER-enrollment',onClear});}}/>}<Text accessibilityLiveRegion="polite">Live GPS remains disabled. Course delivery is separate from GPS. Otterkill OSM Preview and fictional DEMO are not verified STRACKA GPS.</Text>{__DEV__&&process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_SETUP==='true'&&process.env.EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP!=='true'&&<SoulGolfConnectionSetup onWatchObservation={runtime.onConnectionObservation} createConnection={onClear=>{if(!supabase||!ownerContext)throw Error('Development client unavailable');return bindDevelopmentOwnerDelivery({enabled:true,separatelyApprovedSetup:true,client:supabase,context:ownerContext,focused:()=>runtime.nav.getSnapshot().view==='gps',installationCurrent:()=>currentMemberId()===memberId,approvedOrigin:process.env.EXPO_PUBLIC_SOULGOLF_SYNTHETIC_ORIGIN??'',approvedUntil:Date.now()+300000,grantId:'DEMO-connection',onClear});}}/>}</>,
  }}/> : <><Pressable accessibilityRole="button" accessibilityLabel="Back to Programs" onPress={onBack} style={{ minHeight: 48, justifyContent: 'center' }}><Text>← Programs</Text></Pressable><Text accessibilityLiveRegion="polite">{supabase ? error : 'Development account connection is not configured. Return to Programs.'}</Text></>}</SafeAreaView>;
}
