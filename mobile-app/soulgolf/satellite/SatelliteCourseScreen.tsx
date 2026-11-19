import {completeRanges} from '../completeCourse/session';
import type {Fix} from '../canonical/src/domain/types';
import React,{useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {Linking,Modal,NativeModules,Platform,Pressable,ScrollView,Text,UIManager,View,useWindowDimensions} from 'react-native';
import Constants from 'expo-constants';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {discoveryCamera,satelliteHole,fitSatelliteCamera,fitTeeToGreenCamera,type SatelliteCamera} from './model';
import {satelliteAvailability,type SatelliteAvailability} from './availability';
const emptyRead=()=>null,emptySubscribe=()=>()=>{};
// Lazy only after native availability: older installed clients must never load missing native map components.
function GoogleSatelliteSurface({camera,chains,height,width,onReady,onMapLayout}:{onReady:()=>void;onMapLayout:()=>void;camera:SatelliteCamera;chains:readonly {key:string;kind:string;points:readonly {latitude:number;longitude:number}[]}[];height:number;width:number}){
 // Deliberate native-safe lazy load: installed legacy clients lack this module.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]);
 const MapView=sdk.default,Polyline=sdk.Polyline;
 return <MapView provider={sdk.PROVIDER_GOOGLE} mapType="satellite" camera={camera} style={{width,height}}
  onMapReady={onReady} onLayout={onMapLayout} showsUserLocation={false} showsMyLocationButton={false} showsCompass showsScale toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled scrollEnabled zoomEnabled mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {chains.map(chain=><Polyline key={chain.key} coordinates={chain.points.map(p=>({...p}))} strokeWidth={2} strokeColor={chain.kind==='WaterTrace'?'#9AD8FF':chain.kind==='BunkerTrace'?'#FFF0B0':'#EDFAEC'}/>)}
 </MapView>;
}
export function SatelliteCourseScreen({course,map,onBack,loading=false,message=''}:{course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const {width,height}=useWindowDimensions();
 const complete=useSyncExternalStore(map?.complete?.subscribe??emptySubscribe,map?.complete?.read??emptyRead,emptyRead);
 const dto=useSyncExternalStore(map?.session.subscribe??emptySubscribe,map?.session.read??emptyRead,emptyRead);
 const [availability,setAvailability]=useState<SatelliteAvailability>({ready:false,reason:'Preparing satellite map…'}),[legal,setLegal]=useState(false),[fit,setFit]=useState(0);
 useEffect(()=>{let active=true;const viewName=Platform.OS==='ios'?'AIRGoogleMap':'AIRMap';
  void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,UIManager.hasViewManagerConfig(viewName),Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true).then(result=>{if(active)setAvailability(result);});return()=>{active=false;};
 },[]);
 const [modeState,setModeState]=useState<{scope:CourseMapSession|null;value:'hole'|'overview'}>(()=>({scope:map,value:'hole'}));
 const mode=modeState.scope===map?modeState.value:'hole',setMode=(value:'hole'|'overview')=>setModeState({scope:map,value});
 const [requestedHole,setRequestedHole]=useState(1);
 const [size,setSize]=useState(()=>({width:Math.max(160,width-32),height:Math.max(220,height-250)}));
 const mapWidth=size.width,mapHeight=size.height;
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{if(!dto)return;const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,dto.source.displayUntil-Date.now()));return()=>clearTimeout(timer);},[dto]);
 const number=complete?.holeNumber??dto?.selection.holeNumber??requestedHole;
 const hole=useMemo(()=>satelliteHole(dto,clock,mapWidth,mapHeight),[dto,clock,mapWidth,mapHeight]);
 const completePoints=complete?[...complete.chains.flatMap(chain=>[...chain.points]),...(complete.tee?[complete.tee]:[]),...(complete.green?[complete.green]:[])]:[];
 const completeCamera=complete?.tee&&complete.green?fitTeeToGreenCamera(completePoints,complete.tee,complete.green,mapWidth,mapHeight):completePoints.length>=2?fitSatelliteCamera(completePoints,mapWidth,mapHeight):null;
 const overview=discoveryCamera(course,mapWidth,mapHeight),individualCamera=complete?completeCamera:hole.camera;
 // Google course imagery is independent. Missing supplemental hole data must never remove a verified basemap.
 const showingHole=mode==='hole'&&!!individualCamera,camera=showingHole?individualCamera:overview;
 const [fix,setFix]=useState<{value:Fix;scope:typeof complete}|null>(null),[gpsScope,setGPSScope]=useState<typeof complete>(null),[gpsReason,setGPSReason]=useState('');
 useEffect(()=>{if(!fix)return;const timer=setTimeout(()=>setFix(null),Math.max(0,fix.value.timestamp+15000-Date.now()));return()=>clearTimeout(timer);},[fix]);
 const gpsBusy=!!complete&&gpsScope===complete;
 const fixRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>fixRequest.current?.abort(),[map,complete?.holeId,complete?.teeId]);
 const ranges=completeRanges(complete,fix?.scope===complete?fix.value:null),greenRange=ranges.find(v=>v.role==='green-center')??ranges.find(v=>v.role==='green-reference');
 const measure=async()=>{if(!map?.readFix||!complete||gpsBusy)return;const requested=complete,controller=new AbortController();fixRequest.current=controller;setGPSScope(requested);try{const value=await map.readFix(controller.signal);if(!controller.signal.aborted&&map.complete?.read()===requested){setFix({value,scope:requested});setGPSReason('');}}catch(error){if(!controller.signal.aborted&&map.complete?.read()===requested){setFix(null);setGPSReason(error instanceof Error?error.message:'Location unavailable.');}}finally{if(!controller.signal.aborted)setGPSScope(null);}};
 const holes=map?.holes()??[];
 const selectHole=(n:number)=>{if(map?.selectHole(n)){setRequestedHole(n);setMode('hole');}};
 const displayedHole=complete?.holeNumber,displayDeadline=complete?.displayUntil,hasIndividualCamera=!!individualCamera;
 useEffect(()=>{if(map&&displayedHole!==undefined)map.recordEvent?.({stage:'display',reason:hasIndividualCamera?'none':'hole-camera-unavailable'});},[map,displayedHole,displayDeadline,hasIndividualCamera]);
 const previous=holes[holes.indexOf(number)-1],next=holes[holes.indexOf(number)+1];
 const button=(label:string,press:()=>void,selected=false,disabled=false,accessibilityLabel=label)=><Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{selected,disabled}} disabled={disabled} onPress={press} style={{minHeight:minimumTouch,minWidth:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:12,borderRadius:radii.control,backgroundColor:selected?colors.teal:colors.surface}}><Text style={{...typography.body,color:selected?'white':colors.teal}}>{label}</Text></Pressable>;
 return <View testID="soulgolf-satellite-course" style={{flex:1,gap:spacing.sm}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:6}}>{button('‹ Courses',onBack)}<View style={{flex:1}}><Text accessibilityRole="header" numberOfLines={1} style={typography.body}>{course.name}</Text><Text style={{fontSize:18,fontWeight:'600',color:colors.forest}}>{showingHole?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text></View>{individualCamera&&button(showingHole?'Overview':'Hole '+String(number).padStart(2,'0'),()=>setMode(showingHole?'overview':'hole'))}</View>
  <View testID="hole-map-canvas" onLayout={event=>{map?.recordEvent?.({stage:'render-layout',reason:'none'});const {width:w,height:h}=event.nativeEvent.layout;if(w>=100&&h>=100)setSize(old=>old.width===w&&old.height===h?old:{width:w,height:h});}} style={{flex:1,minHeight:160,overflow:'hidden',borderRadius:radii.card,backgroundColor:colors.surface}}>
   {availability.ready&&camera?<GoogleSatelliteSurface key={[course.key,showingHole?'hole':'overview',complete?.publicId??dto?.publicId??'no-hole',number,fit].join(':')} camera={camera} onReady={()=>map?.recordEvent?.({stage:'render-ready',reason:'none'})} onMapLayout={()=>map?.recordEvent?.({stage:'render-layout',reason:'none'})} chains={showingHole?(complete?.chains??hole.chains):[]} width={mapWidth} height={mapHeight}/>:<View style={{flex:1,padding:spacing.lg,justifyContent:'center',alignItems:'center',gap:spacing.sm}}>
    <Text accessibilityRole="header" style={typography.section}>{showingHole?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text>
    <Text accessibilityLiveRegion="polite" style={{...typography.body,color:colors.muted,textAlign:'center'}}>{loading?'Preparing Hole 1…':message||(!availability.ready?availability.reason:mode==='hole'?'This hole’s imagery is not available in the current session.':'A verified course location is not available.')}</Text>
    {mode==='hole'&&button('Course overview',()=>setMode('overview'))}
   </View>}
   <View style={{position:'absolute',top:8,left:8,flexDirection:'row',gap:4}}>{button('Fit',()=>setFit(n=>n+1),false,!camera)}{button('Info',()=>setLegal(true))}</View>
  </View>
  {!showingHole&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{loading?'Adding available hole information…':message||(complete?'Hole '+String(number).padStart(2,'0')+' selected · individual-hole coordinates unavailable. Showing course overview.':'Course-level satellite imagery. Verified individual-hole information is unavailable in this session.')}</Text>}
  {mode==='hole'&&(complete||dto)&&<View style={{backgroundColor:colors.surface,borderRadius:radii.card,padding:spacing.sm,gap:4}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:16}}><View style={{flex:1}}><Text style={{...typography.caption,color:colors.muted}}>GPS DISTANCE</Text><Text style={{fontSize:32,fontWeight:'600',color:colors.forest}}>{greenRange?Math.round(greenRange.yards)+' yd':'—'}</Text></View><View><Text style={typography.caption}>PAR</Text><Text style={typography.body}>{complete?.par??'—'}</Text></View><View><Text style={typography.caption}>SCORECARD</Text><Text style={typography.body}>{complete?.cardDistance??'—'}</Text></View><View><Text style={typography.caption}>HCP</Text><Text style={typography.body}>{complete?.allocation??'—'}</Text></View></View>
   {complete?.selectedTee&&<Text style={typography.caption}>Rating {complete.selectedTee.rating??'—'} · Slope {complete.selectedTee.slope??'—'} · Tee distance {complete.selectedTee.cardDistance??'—'} (provider unit unconfirmed)</Text>}
   {complete&&map?.readFix&&<Pressable accessibilityRole="button" accessibilityLabel="Update GPS target distances" accessibilityState={{disabled:gpsBusy}} disabled={gpsBusy} onPress={()=>{void measure();}} style={{minHeight:minimumTouch,justifyContent:'center'}}><Text style={{...typography.body,color:colors.teal}}>{gpsBusy?'Locating…':'Update GPS'}</Text></Pressable>}
   {greenRange&&<Text style={typography.caption}>{greenRange.role==='green-center'?'Provider center marker':'Green reference · not pin or center'} · calculated from device GPS</Text>}
   {ranges.some(v=>v.role==='green-front'||v.role==='green-back')&&<Text style={typography.caption}>{ranges.filter(v=>['green-front','green-center','green-back'].includes(v.role)).map(v=>v.role.replace('green-','')+' '+Math.round(v.yards)+' yd').join(' · ')} · actual provider markers</Text>}
   {!!gpsReason&&<Text accessibilityLiveRegion="polite" style={typography.caption}>{gpsReason}</Text>}
   <Text style={{...typography.caption,color:colors.muted}}>{complete?.cardDistance?'Provider scorecard distance · unit unconfirmed. ':''}Club suggestion needs a verified target distance.</Text>
  </View>}
  {complete&&<View style={{gap:4}}>{complete.courseChoices.length>1&&<ScrollView horizontal contentContainerStyle={{gap:4}}>{complete.courseChoices.map(c=><React.Fragment key={String(c.id)}>{button(c.name,()=>{map?.complete?.selectCourse(c.id);},c.id===complete.courseId)}</React.Fragment>)}</ScrollView>}{complete.teeChoices.length>1&&<ScrollView horizontal contentContainerStyle={{gap:4}}>{complete.teeChoices.map(tee=><React.Fragment key={String(tee.id)}>{button(tee.name,()=>{map?.complete?.selectTee(tee.id);},tee.id===complete.teeId)}</React.Fragment>)}</ScrollView>}</View>}
  {mode==='hole'&&holes.length>0&&<View style={{flexDirection:'row',alignItems:'center',gap:4}}>{button('‹',()=>selectHole(previous),false,!previous,'Previous hole')}<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:4,alignItems:'center'}}>{(holes.length?holes:[1]).map(n=><React.Fragment key={n}>{button(String(n).padStart(2,'0'),()=>selectHole(n),n===number,!holes.includes(n),'Hole '+n)}</React.Fragment>)}</ScrollView>{button('›',()=>selectHole(next),false,!next,'Next hole')}</View>}
  <Modal visible={legal} animationType="none" onRequestClose={()=>setLegal(false)}><ScrollView contentContainerStyle={{padding:24,gap:12,paddingTop:64}}><Text style={typography.section}>Map information</Text><Text style={typography.body}>Verified individual holes open by default. Google course imagery remains available independently of supplemental course-data downloads. The full-course view is optional when verified hole imagery is available. Tee-to-green orientation requires actual reviewed endpoints; north-up alone is not proof of playing direction.</Text><Text style={typography.caption}>{complete?.sourceLabel??hole.reason??dto?.source.attribution}</Text>{complete&&<Text style={typography.caption}>{map?.complete?.diagnostic().associatedHoles??0} associated holes · {map?.complete?.diagnostic().holesWithOutlines??0} with source outlines. Source marker distances appear only where actual points and a fresh device fix are available.</Text>}<Text style={typography.body}>Google supplies the satellite basemap. STRACKA supplies any separately authorized golf outlines. Imagery may be dated; no front, center or back target is inferred from imagery or outline shapes.</Text>{button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}{button('Google privacy policy',()=>{void Linking.openURL('https://policies.google.com/privacy').catch(()=>{});})}<Text selectable style={typography.caption}>{availability.legalNotices??'Google and imagery-provider attribution is shown by the native map. Additional Android SDK legal notices must be verified with the Android native build.'}</Text>{button('Close',()=>setLegal(false))}</ScrollView></Modal>
 </View>;
}
