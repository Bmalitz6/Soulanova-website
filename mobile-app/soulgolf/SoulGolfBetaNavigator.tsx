import {SoulGolfBottomNavigation} from './SoulGolfBottomNavigation';
import {colors,minimumTouch} from '../design/tokens';
import React, { useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SoulGolfBetaEntry, SoulGolfCanonicalPanel } from './SoulGolfBetaEntry';
import type { SoulGolfSection } from './SoulGolfBetaEntry';
import type { createGolfNavigation, SyntheticCourseChoice, GolfNavigationSnapshot } from './navigation';
export interface SoulGolfRenderers {
  Header?: () => React.ReactNode;
  Clubhouse?: (props:{enabled:boolean;onChoose:(section:SoulGolfSection)=>void}) => React.ReactNode;
  CourseExplorer: (props: { onSelect: (choice: SyntheticCourseChoice) => Promise<boolean> }) => React.ReactNode;
  NearbyCourses?: () => React.ReactNode;
  TeeTimes?: () => React.ReactNode;
  MyGolfBag: () => React.ReactNode;
  Development?: () => React.ReactNode;
  RoundOverview?: (statistics:boolean, onMapFocus?: (active:boolean)=>void, startNewRound?:boolean) => React.ReactNode;
  GPS: (props: { onEnable: () => Promise<boolean> }) => React.ReactNode;
}
// Host supplies canonical renderers; the root mounts this behind its Development-owner gate.
export function SoulGolfBetaNavigator({ controller, renderers, privateBetaAvailable, onExit, syntheticOnly = false,developmentAvailable=false,bagPersistenceVerified=false,diagnosticOnly=false }: { controller: ReturnType<typeof createGolfNavigation>; renderers: SoulGolfRenderers; privateBetaAvailable: boolean; syntheticOnly?: boolean;developmentAvailable?:boolean;bagPersistenceVerified?:boolean;diagnosticOnly?:boolean; onExit: () => void }) {
  const [mapFocused,setMapFocused]=useState(false);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  if(diagnosticOnly&&privateBetaAvailable&&state.memberReady&&state.view==='development')return <View style={{flex:1,padding:16,gap:12}}><View style={{flex:1}}>{renderers.Development?.()}</View><Pressable accessibilityRole="button" accessibilityLabel="Exit course diagnostics" onPress={onExit} style={{minHeight:48,justifyContent:'center'}}><Text>← Back to Soulanova</Text></Pressable></View>;
  return renderSoulGolfNavigation(state, controller, renderers, privateBetaAvailable, onExit, syntheticOnly,developmentAvailable,bagPersistenceVerified,mapFocused,setMapFocused);
}
export function renderSoulGolfNavigation(state: GolfNavigationSnapshot, controller: Pick<ReturnType<typeof createGolfNavigation>, 'open' | 'back' | 'selectCourse' | 'enableGPS'>, renderers: SoulGolfRenderers, privateBetaAvailable: boolean, onExit: () => void, syntheticOnly = false,developmentAvailable=false,bagPersistenceVerified=false,mapFocused=false,onMapFocus?: (active:boolean)=>void) {
  if (!privateBetaAvailable || !state.memberReady || state.view === 'entry') return <View><SoulGolfBetaEntry clubhouse={renderers.Clubhouse?.({enabled:privateBetaAvailable && state.memberReady && !state.busy,onChoose:section=>{void controller.open(section);}})} syntheticOnly={syntheticOnly} bagPersistenceVerified={bagPersistenceVerified} memberVerified={state.memberReady && !state.busy} privateBetaAvailable={privateBetaAvailable} onChoose={section => { void controller.open(section); }} onBack={onExit}/><Text accessibilityLiveRegion="polite">{state.message}</Text></View>;
  if((state.view==='nearby'||state.view==='courses')&&renderers.NearbyCourses)return <View style={{flex:1}}><View style={{flex:1}}>{renderers.NearbyCourses()}</View><SoulGolfBottomNavigation view={state.view} busy={state.busy} onNavigate={view=>{void controller.open(view);}}/></View>;
  if(state.view==='courses')return <View style={{flex:1}}>{renderers.CourseExplorer({onSelect:choice=>controller.selectCourse(choice)})}</View>;
  const title = state.view==='home'?'SoulGolf':state.view==='development'?'Development tools' : state.view === 'bag' ? 'My Golf Bag · Beta' : state.view === 'tee-times' ? 'Find Tee Times' : state.view === 'gps' ? 'GPS · Beta' : 'DEMO Course Selection';
  const bottomNavigation = <SoulGolfBottomNavigation view={state.view} busy={state.busy} onNavigate={view=>{void controller.open(view);}}/>;
  const roundsView=state.view==='rounds'||state.view==='stats'||state.view==='new-round';
  const focused=(state.view==='rounds'||state.view==='new-round')&&mapFocused;
  return <SoulGolfCanonicalPanel header={state.view==='home'||focused?<View/>:renderers.Header?.()} bottomNavigation={bottomNavigation} backLabel={state.view==='home'?'Back to Soulanova programs':'Back to SoulGolf Home'} backText={state.view==='home'?'← Programs':'← Golf Home'} scrollContent={state.view!=='bag'&&!roundsView} title={title} onBack={controller.back}>
    {state.view==='home'?renderers.Clubhouse?.({enabled:state.memberReady&&!state.busy,onChoose:section=>{void controller.open(section);}}):state.view==='development'?(developmentAvailable?renderers.Development?.():<Text>Development tools unavailable.</Text>):(state.view==='rounds'||state.view==='stats'||state.view==='new-round')?renderers.RoundOverview?.(state.view==='stats',onMapFocus,state.view==='new-round') : state.view === 'tee-times' ? renderers.TeeTimes?.() : state.view === 'bag' ? renderers.MyGolfBag() : state.view === 'gps' ? renderers.GPS({ onEnable: controller.enableGPS }) : state.selected ? <Text>{state.selected.name} · Synthetic test data only. Maps and downloads unavailable.</Text> : <Text>No current synthetic course selected.</Text>}
    {developmentAvailable&&!focused&&<Pressable accessibilityRole="button" accessibilityLabel="Development tools" disabled={state.busy} onPress={()=>{if(!state.busy)void controller.open('development');}} style={{minHeight:minimumTouch,justifyContent:'center'}}><Text style={{fontSize:12,color:colors.muted}}>Development tools</Text></Pressable>}
    {!!state.message&&<Text accessibilityLiveRegion="polite" style={{fontSize:12,color:'#52685D'}}>{state.message}</Text>}
  </SoulGolfCanonicalPanel>;
}
