import React, { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { SoulGolfBetaEntry, SoulGolfCanonicalPanel } from './SoulGolfBetaEntry';
import type { SoulGolfSection } from './SoulGolfBetaEntry';
import type { createGolfNavigation, SyntheticCourseChoice, GolfNavigationSnapshot } from './navigation';
export interface SoulGolfRenderers {
  Clubhouse?: (props:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void}) => React.ReactNode;
  CourseExplorer: (props: { onSelect: (choice: SyntheticCourseChoice) => Promise<boolean> }) => React.ReactNode;
  MyGolfBag: () => React.ReactNode;
  GPS: (props: { onEnable: () => Promise<boolean> }) => React.ReactNode;
}
// Host supplies canonical renderers; the root mounts this behind its Development-owner gate.
export function SoulGolfBetaNavigator({ controller, renderers, privateBetaAvailable, onExit, syntheticOnly = false }: { controller: ReturnType<typeof createGolfNavigation>; renderers: SoulGolfRenderers; privateBetaAvailable: boolean; syntheticOnly?: boolean; onExit: () => void }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  return renderSoulGolfNavigation(state, controller, renderers, privateBetaAvailable, onExit, syntheticOnly);
}
export function renderSoulGolfNavigation(state: GolfNavigationSnapshot, controller: Pick<ReturnType<typeof createGolfNavigation>, 'open' | 'back' | 'selectCourse' | 'enableGPS'>, renderers: SoulGolfRenderers, privateBetaAvailable: boolean, onExit: () => void, syntheticOnly = false) {
  if (!privateBetaAvailable || !state.memberReady || state.view === 'entry') return <View><SoulGolfBetaEntry clubhouse={renderers.Clubhouse?.({enabled:privateBetaAvailable && state.memberReady && !state.busy,onChoose:section=>{void controller.open(section);}})} syntheticOnly={syntheticOnly} memberVerified={state.memberReady && !state.busy} privateBetaAvailable={privateBetaAvailable} onChoose={section => { void controller.open(section); }} onBack={onExit}/><Text accessibilityLiveRegion="polite">{state.message}</Text></View>;
  const title = state.view === 'courses' ? 'Course Explorer · Beta' : state.view === 'bag' ? 'My Golf Bag · Beta' : state.view === 'gps' ? 'GPS · Beta' : 'DEMO Course Selection';
  return <SoulGolfCanonicalPanel scrollContent={state.view !== 'courses'} title={title} onBack={controller.back}>
    {state.view === 'courses' ? renderers.CourseExplorer({ onSelect: choice => controller.selectCourse(choice) }) : state.view === 'bag' ? renderers.MyGolfBag() : state.view === 'gps' ? renderers.GPS({ onEnable: controller.enableGPS }) : state.selected ? <Text>{state.selected.name} · Synthetic test data only. Maps and downloads unavailable.</Text> : <Text>No current synthetic course selected.</Text>}
    <Text accessibilityLiveRegion="polite">{state.message}</Text>
  </SoulGolfCanonicalPanel>;
}
