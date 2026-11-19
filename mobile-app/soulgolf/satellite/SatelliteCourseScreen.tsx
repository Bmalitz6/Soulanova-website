import React,{useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {Linking,Modal,NativeModules,Platform,Pressable,ScrollView,Text,UIManager,View,useWindowDimensions} from 'react-native';
import Constants from 'expo-constants';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {discoveryCamera,satelliteHole} from './model';
import {holeCamera,holeDistances,targetLabel} from './holePresentation';
import {NativeSatelliteSurface,type MapLabel} from './NativeSatelliteSurface';
import {useHoleGPS} from './useHoleGPS';
import {PremiumGolfHeader} from './PremiumGolfHeader';
import {golfPremium as premium} from './premiumTheme';
import {editorialFont} from '../canonical/src/components/ui';
import {satelliteAvailability,type SatelliteAvailability} from './availability';
const emptyRead=()=>null,emptySubscribe=()=>()=>{};
export function SatelliteCourseScreen({course,map,onBack,loading=false,message='',backLabel='Back to Courses',initialMode='hole'}:{backLabel?:string;initialMode?:'hole'|'overview';course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const {width,height,fontScale}=useWindowDimensions();
 const complete=useSyncExternalStore(map?.complete?.subscribe??emptySubscribe,map?.complete?.read??emptyRead,emptyRead);
 const dto=useSyncExternalStore(map?.session.subscribe??emptySubscribe,map?.session.read??emptyRead,emptyRead);
 const [availability,setAvailability]=useState<SatelliteAvailability>({ready:false,reason:'Preparing satellite map…'}),[legal,setLegal]=useState(false),[fit,setFit]=useState(0);
 useEffect(()=>{let active=true;const viewName=Platform.OS==='ios'?'AIRGoogleMap':'AIRMap';
  void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,UIManager.hasViewManagerConfig(viewName),Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true).then(result=>{if(active)setAvailability(result);});return()=>{active=false;};
 },[]);
 const [modeState,setModeState]=useState<{scope:CourseMapSession|null;value:'hole'|'overview'}>(()=>({scope:map,value:initialMode}));
 const mode=modeState.scope===map?modeState.value:initialMode,setMode=(value:'hole'|'overview')=>setModeState({scope:map,value});
 const [requestedHole,setRequestedHole]=useState(1);
 const [size,setSize]=useState(()=>({width:Math.max(160,width-32),height:Math.max(220,height-250)}));
 const mapWidth=size.width,mapHeight=size.height;
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{if(!dto)return;const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,dto.source.displayUntil-Date.now()));return()=>clearTimeout(timer);},[dto]);
 const number=complete?.holeNumber??dto?.selection.holeNumber??requestedHole;
 const hole=useMemo(()=>satelliteHole(dto,clock,mapWidth,mapHeight),[dto,clock,mapWidth,mapHeight]);
 const completeCamera=holeCamera(complete,mapWidth,mapHeight);
 const overview=discoveryCamera(course,mapWidth,mapHeight),individualCamera=complete?completeCamera:hole.camera;
 // Google course imagery is independent. Missing supplemental hole data must never remove a verified basemap.
 const showingHole=mode==='hole'&&!!individualCamera,camera=showingHole?individualCamera:overview;
 const gps=useHoleGPS(map,complete?.displayUntil),distance=holeDistances(complete,gps.fix,!gps.live),ranges=distance.ranges;
 const labels:MapLabel[]=complete?.targets.flatMap(t=>{const label=targetLabel(t.role);if(!label||t.role==='green-reference'&&complete.targets.some(v=>v.role==='green-center'))return[];const range=ranges.find(v=>v.role===t.role);return[{key:t.role,point:t.point,label,yards:range?.yards}];})??[];
 if(distance.mode==='preview'&&complete?.tee)labels.push({key:'preview-tee',point:complete.tee,label:'Tee',yards:undefined});
 const holes=map?.holes()??[];
 const selectHole=(n:number)=>{if(map?.selectHole(n)){setRequestedHole(n);setMode('hole');}};
 const displayedHole=complete?.holeNumber,displayDeadline=complete?.displayUntil,hasIndividualCamera=!!individualCamera;
 useEffect(()=>{if(map&&displayedHole!==undefined)map.recordEvent?.({stage:'display',reason:hasIndividualCamera?'none':'hole-camera-unavailable'});},[map,displayedHole,displayDeadline,hasIndividualCamera]);
 const previous=holes[holes.indexOf(number)-1],next=holes[holes.indexOf(number)+1];
 const button=(label:string,press:()=>void,selected=false,disabled=false,accessibilityLabel=label)=><Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{selected,disabled}} disabled={disabled} onPress={press} style={{minHeight:minimumTouch,minWidth:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:12,borderRadius:radii.control,opacity:disabled?0.45:1,borderWidth:1,borderColor:premium.gold,backgroundColor:selected?colors.forest:premium.surface}}><Text style={{...typography.body,color:selected?'white':colors.teal}}>{label}</Text></Pressable>;
 return <View testID="soulgolf-satellite-course" style={{flex:1,gap:spacing.sm,backgroundColor:premium.ivory}}>
  <PremiumGolfHeader/>
  <View style={{flexDirection:'row',alignItems:'center',gap:6}}>{button(backLabel==='Back to Hole List'?'‹ Hole List':'‹ Courses',onBack,false,false,backLabel)}<View style={{flex:1}}><Text accessibilityRole="header" numberOfLines={1} style={typography.body}>{course.name}</Text><Text style={{fontSize:20,fontFamily:editorialFont,fontWeight:'500',color:colors.forest}}>{showingHole?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text></View>{individualCamera&&button(showingHole?'Overview':'Hole '+String(number).padStart(2,'0'),()=>setMode(showingHole?'overview':'hole'))}</View>
  <View testID="hole-map-canvas" onLayout={event=>{map?.recordEvent?.({stage:'render-layout',reason:'none'});const {width:w,height:h}=event.nativeEvent.layout;if(w>=100&&h>=100)setSize(old=>old.width===w&&old.height===h?old:{width:w,height:h});}} style={{flex:1,minHeight:160,overflow:'hidden',borderRadius:radii.card,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:colors.surface}}>
   {availability.ready&&camera?<NativeSatelliteSurface key={[course.key,showingHole?'hole':'overview',complete?.publicId??dto?.publicId??'no-hole',number,fit].join(':')} camera={camera} labels={showingHole?labels:[]} position={showingHole&&distance.mode==='live'?distance.position:null} onReady={()=>map?.recordEvent?.({stage:'render-ready',reason:'none'})} onMapLayout={()=>map?.recordEvent?.({stage:'render-layout',reason:'none'})} chains={showingHole?(complete?.chains??hole.chains):[]} width={mapWidth} height={mapHeight}/>:<View style={{flex:1,padding:spacing.lg,justifyContent:'center',alignItems:'center',gap:spacing.sm}}>
    <Text accessibilityRole="header" style={typography.section}>{showingHole?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text>
    <Text accessibilityLiveRegion="polite" style={{...typography.body,color:colors.muted,textAlign:'center'}}>{loading?'Preparing Hole 1…':message||(!availability.ready?availability.reason:mode==='hole'?'This hole’s imagery is not available in the current session.':'A verified course location is not available.')}</Text>
    {mode==='hole'&&button('Course overview',()=>setMode('overview'))}
   </View>}
   <View style={{position:'absolute',top:8,left:8,flexDirection:'row',gap:4}}>{button('Fit',()=>setFit(n=>n+1),false,!camera)}{button('Info',()=>setLegal(true))}</View>
  </View>
  {!showingHole&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{loading?'Adding available hole information…':message||(complete?'Hole '+String(number).padStart(2,'0')+' selected · individual-hole coordinates unavailable. Showing course overview.':'Course-level satellite imagery. Verified individual-hole information is unavailable in this session.')}</Text>}
  {mode==='hole'&&complete&&<ScrollView style={{maxHeight:Math.max(160,height*.34),backgroundColor:premium.ivory,borderRadius:radii.card,borderWidth:1,borderColor:premium.goldBorder,boxShadow:premium.shadow}} contentContainerStyle={{padding:spacing.md,gap:8}}>
   <View style={{flexDirection:'row',justifyContent:'space-between',flexWrap:'wrap',gap:8}}><Text style={{...typography.action,color:colors.forest}}>Par {complete.par??'—'} · Distance {complete.cardDistance??'—'} · HCP {complete.allocation??'—'}</Text><Text style={{...typography.caption,color:colors.muted}}>{distance.mode==='live'?'Live GPS · yards':gps.live?'Locating…':distance.mode==='preview'?(complete.referenceSources.tee?.startsWith('courses[')?'Preview · selected tee · yards':'Preview · course tee · yards'):'Distances unavailable'}</Text></View>
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,justifyContent:'space-around'}}>{(['green-front','green-center','green-back'] as const).map(role=>{const value=ranges.find(v=>v.role===role);return <View key={role} style={{alignItems:'center',minWidth:70,maxWidth:'100%'}}><Text style={{...typography.eyebrow,color:colors.muted}}>{role.replace('green-','').toUpperCase()}</Text><Text style={{fontSize:36,fontWeight:'700',fontVariant:['tabular-nums'],color:colors.forest}}>{value?Math.round(value.yards):'—'}</Text></View>;})}</View>
   {ranges.some(r=>r.role==='green-reference')&&<Text style={{...typography.caption,color:colors.muted}}>Green reference {Math.round(ranges.find(r=>r.role==='green-reference')!.yards)} yd · not center or pin</Text>}
   <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{...typography.caption,color:colors.muted}}>Bunker — · Carry —</Text><Text style={{...typography.caption,color:colors.muted}}>Water — · Carry —</Text></View>
   {map?.readFix&&button(gps.live?'Use Preview':'Use Live GPS',()=>gps.setLive(!gps.live),false,false,gps.live?'Use tee preview distances':'Use actual GPS distances')}
   {!!gps.message&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{gps.message}</Text>}
  </ScrollView>}
  {mode==='hole'&&holes.length>0&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:4}}>{button(fontScale>1.3?'‹':'‹ Previous',()=>selectHole(previous),false,!previous,'Previous hole')}<Text accessibilityLabel="Hole counter" style={{...typography.action,color:colors.forest,flex:1,textAlign:'center'}}>{String(holes.indexOf(number)+1).padStart(2,'0')} of {holes.length}</Text>{button(fontScale>1.3?'›':'Next ›',()=>selectHole(next),false,!next,'Next hole')}</View>}
  <Modal visible={legal} animationType="none" onRequestClose={()=>setLegal(false)}><ScrollView contentContainerStyle={{padding:24,gap:12,paddingTop:64}}><Text style={typography.section}>Map information</Text><Text style={typography.body}>Select an individual hole from the Hole List. Google course imagery remains available independently of supplemental course-data downloads. The full-course view is optional when verified hole imagery is available. Tee-to-green orientation requires actual reviewed endpoints; north-up alone is not proof of playing direction.</Text><Text style={typography.caption}>{complete?.sourceLabel??hole.reason??dto?.source.attribution}</Text>{complete&&<Text style={typography.caption}>{map?.complete?.diagnostic().associatedHoles??0} associated holes · {map?.complete?.diagnostic().holesWithOutlines??0} with source outlines. Source marker distances appear only where actual points and a fresh device fix are available.</Text>}<Text style={typography.body}>Google supplies the satellite basemap. STRACKA supplies any separately authorized golf outlines. Imagery may be dated. Front, center and back use actual source markers only. A green reference is not a pin or center. Bunker and water carry distances are unavailable unless verified target semantics are supplied. Preview distances use the verified tee; Live GPS uses a fresh accurate device position. Scorecard units remain unconfirmed where not supplied.</Text>{button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}{button('Google privacy policy',()=>{void Linking.openURL('https://policies.google.com/privacy').catch(()=>{});})}<Text selectable style={typography.caption}>{availability.legalNotices??'Google and imagery-provider attribution is shown by the native map. Additional Android SDK legal notices must be verified with the Android native build.'}</Text>{button('Close',()=>setLegal(false))}</ScrollView></Modal>
 </View>;
}
