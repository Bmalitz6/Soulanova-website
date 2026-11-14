import React, { useEffect, useState } from 'react';
import { AppState, Pressable, SafeAreaView, Text } from 'react-native';
import { supabase } from '../supabase';
import { createCheckpointGolfAuth } from './hostCheckpoint';
import { createGolfGPSAdapter } from './integration';
import { createGolfPermissionAdapter } from './permissions';
import { createGolfNavigation } from './navigation';
import { SoulGolfBetaNavigator } from './SoulGolfBetaNavigator';
import { CourseGroupDemo } from './canonical/src/integration/courseExplorerSynthetic';
import { Bag } from './canonical/src/components/Bag';
import type { Club } from './canonical/src/integration/courseExplorer';
import { foregroundLocationOwnership } from '../ownedLocation';
import { createNativeGolfWatchDemo } from './watchDemoNative';
import { createGolfWatchSnapshotAdapter } from './watchSnapshot';
import type { SnapshotListener } from './canonical/src/domain/explorerSnapshot';

type Controller = ReturnType<typeof createGolfNavigation>;
function SessionBag({ auth }: { auth: ReturnType<typeof createCheckpointGolfAuth>['boundary'] }) {
  const [clubs, setClubs] = useState<Club[]>([]);
  return <><Text>Private synthetic Beta · bag changes are kept for this screen session only, not synced or migrated.</Text><Bag sessionOnly clubs={clubs} unit="yd" onSave={async next => { await auth.verify(); if (!auth.isCurrent()) throw Error('Member changed.'); setClubs(next); }}/></>;
}
export default function SoulGolfHostScreen({ memberId, currentMemberId, onBack }: { memberId: string; currentMemberId: () => string | null; onBack: () => void }) {
  const [runtime, setRuntime] = useState<{ nav: Controller; auth: ReturnType<typeof createCheckpointGolfAuth>['boundary']; onSnapshot: SnapshotListener } | null>(null);
  const [error, setError] = useState('Verifying your Development membership…');
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true, nav: Controller | null = null;
    const link = createCheckpointGolfAuth(client, memberId, currentMemberId);
    const watch = createNativeGolfWatchDemo(async () => { await link.boundary.verify(); return active && AppState.currentState === 'active' && nav?.getSnapshot().view === 'courses' && link.boundary.isCurrent(); });
    const snapshots = createGolfWatchSnapshotAdapter(watch, () => active && AppState.currentState === 'active' && nav?.getSnapshot().view === 'courses' && link.boundary.isCurrent());
    const clearWatch = () => { void snapshots.clear().catch(() => {}); };
    let stopNavigation: (() => void) | null = null;
    const invalidated = link.boundary.onInvalidate(() => { clearWatch(); if (active) onBack(); });
    // Synthetic Beta has no native GPS watcher, OS permission request or live yardage.
    const gps = createGolfGPSAdapter({ auth: link.boundary, controller: { async start() { throw Error('Live GPS is disabled in synthetic Beta.'); }, stop() {}, dispose() {} }, acquire: () => foregroundLocationOwnership.acquireGolfForeground() });
    const permission = createGolfPermissionAdapter({ auth: link.boundary, api: { current: async () => ({ status: 'denied', canAskAgain: false }), request: async () => ({ status: 'denied', canAskAgain: false }) } });
    void (async () => {
      try {
        await link.boundary.verify(); if (!active) return;
        nav = createGolfNavigation({ auth: link.boundary, gps, permission, privateBetaEnabled: () => active && currentMemberId() === memberId, resetCanonicalState() {}, onExit: onBack });
        stopNavigation = nav.subscribe(() => { if (nav?.getSnapshot().view !== 'courses') clearWatch(); });
        await nav.verify(); if (!active || !link.boundary.isCurrent()) return;
        await nav.visibility({ focused: true, foreground: AppState.currentState === 'active' });
        if (active) setRuntime({ nav, auth: link.boundary, onSnapshot: event => { void snapshots.snapshot(event).catch(clearWatch); } });
      } catch { if (active) setError('Member verification unavailable. Return to Programs and sign in normally.'); }
    })();
    const visibility = AppState.addEventListener('change', state => { if (state !== 'active') clearWatch(); void nav?.visibility({ focused: true, foreground: state === 'active' }).catch(() => {}); });
    return () => { active = false; stopNavigation?.(); void snapshots.dispose().catch(() => {}); visibility.remove(); invalidated(); nav?.dispose(); permission.dispose(); gps.dispose(); link.dispose(); };
  }, [memberId, currentMemberId, onBack]);
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F8F5', padding: 12 }}>{runtime ? <SoulGolfBetaNavigator controller={runtime.nav} syntheticOnly privateBetaAvailable onExit={onBack} renderers={{
    CourseExplorer: () => <CourseGroupDemo onSnapshot={runtime.onSnapshot}/>,
    MyGolfBag: () => <SessionBag auth={runtime.auth}/>,
    GPS: () => <Text accessibilityLiveRegion="polite">Synthetic Beta only. Live GPS, device location permissions and real yardages are disabled. Course Explorer provides clearly labeled fictional GPS states.</Text>,
  }}/> : <><Pressable accessibilityRole="button" accessibilityLabel="Back to Programs" onPress={onBack} style={{ minHeight: 48, justifyContent: 'center' }}><Text>← Programs</Text></Pressable><Text accessibilityLiveRegion="polite">{supabase ? error : 'Development account connection is not configured. Return to Programs.'}</Text></>}</SafeAreaView>;
}
