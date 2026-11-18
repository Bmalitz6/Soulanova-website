import React,{useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {Linking,Modal,NativeModules,Platform,Pressable,ScrollView,Text,UIManager,View,useWindowDimensions} from 'react-native';
import Constants from 'expo-constants';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {discoveryCamera,satelliteHole,type SatelliteCamera} from './model';
import {satelliteAvailability,type SatelliteAvailability} from './availability';
const emptyRead=()=>null,emptySubscribe=()=>()=>{};
// Lazy only after native availability: older installed clients must never load missing native map components.
function GoogleSatelliteSurface({camera,chains,height,width}:{camera:SatelliteCamera;chains:ReturnType<typeof satelliteHole>['chains'];height:number;width:number}){
 // Deliberate native-safe lazy load: installed legacy clients lack this module.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]);
 const MapView=sdk.default,Polyline=sdk.Polyline;
 return <MapView provider={sdk.PROVIDER_GOOGLE} mapType="satellite" camera={camera} style={{width,height}}
  showsUserLocation={false} showsMyLocationButton={false} showsCompass showsScale toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled scrollEnabled zoomEnabled mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {chains.map(chain=><Polyline key={chain.key} coordinates={chain.points.map(p=>({...p}))} strokeWidth={2} strokeColor={chain.kind==='WaterTrace'?'#9AD8FF':chain.kind==='BunkerTrace'?'#FFF0B0':'#EDFAEC'}/>)}
 </MapView>;
}
export function SatelliteCourseScreen({course,map,onBack}:{course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void}){
 const {width,height}=useWindowDimensions();
 const dto=useSyncExternalStore(map?.session.subscribe??emptySubscribe,map?.session.read??emptyRead,emptyRead);
 const [availability,setAvailability]=useState<SatelliteAvailability>({ready:false,reason:'Preparing satellite map…'}),[legal,setLegal]=useState(false),[fit,setFit]=useState(0);
 useEffect(()=>{let active=true;const viewName=Platform.OS==='ios'?'AIRGoogleMap':'AIRMap';
  void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,UIManager.hasViewManagerConfig(viewName),Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true).then(result=>{if(active)setAvailability(result);});return()=>{active=false;};
 },[]);
 const [mode,setMode]=useState<'hole'|'overview'>('hole');
 const [requestedHole,setRequestedHole]=useState(1);
 const [size,setSize]=useState(()=>({width:Math.max(160,width-32),height:Math.max(220,height-250)}));
 const mapWidth=size.width,mapHeight=size.height;
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{if(!dto)return;const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,dto.source.displayUntil-Date.now()));return()=>clearTimeout(timer);},[dto]);
 const number=dto?.selection.holeNumber??requestedHole;
 const hole=useMemo(()=>satelliteHole(dto,clock,mapWidth,mapHeight),[dto,clock,mapWidth,mapHeight]);
 const overview=discoveryCamera(course,mapWidth,mapHeight),camera=mode==='overview'?overview:hole.camera;
 const holes=map?.holes()??[];
 const selectHole=(n:number)=>{if(map?.selectHole(n)){setRequestedHole(n);setMode('hole');}};
 const previous=holes[holes.indexOf(number)-1],next=holes[holes.indexOf(number)+1];
 const button=(label:string,press:()=>void,selected=false,disabled=false,accessibilityLabel=label)=><Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{selected,disabled}} disabled={disabled} onPress={press} style={{minHeight:minimumTouch,minWidth:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:12,borderRadius:radii.control,backgroundColor:selected?colors.teal:colors.surface}}><Text style={{...typography.body,color:selected?'white':colors.teal}}>{label}</Text></Pressable>;
 return <View testID="soulgolf-satellite-course" style={{flex:1,gap:spacing.sm}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:6}}>{button('‹ Courses',onBack)}<View style={{flex:1}}><Text accessibilityRole="header" numberOfLines={1} style={typography.body}>{course.name}</Text><Text style={{fontSize:18,fontWeight:'600',color:colors.forest}}>{mode==='hole'?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text></View>{button(mode==='hole'?'Overview':'Hole '+String(number).padStart(2,'0'),()=>setMode(mode==='hole'?'overview':'hole'))}</View>
  <View testID="hole-map-canvas" onLayout={event=>{const {width:w,height:h}=event.nativeEvent.layout;if(w>=100&&h>=100)setSize(old=>old.width===w&&old.height===h?old:{width:w,height:h});}} style={{flex:1,minHeight:160,overflow:'hidden',borderRadius:radii.card,backgroundColor:colors.surface}}>
   {availability.ready&&camera?<GoogleSatelliteSurface key={[course.key,mode,dto?.publicId??'no-hole',number,fit].join(':')} camera={camera} chains={mode==='hole'?hole.chains:[]} width={mapWidth} height={mapHeight}/>:<View style={{flex:1,padding:spacing.lg,justifyContent:'center',alignItems:'center',gap:spacing.sm}}>
    <Text accessibilityRole="header" style={typography.section}>{mode==='hole'?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text>
    <Text accessibilityLiveRegion="polite" style={{...typography.body,color:colors.muted,textAlign:'center'}}>{!availability.ready?availability.reason:mode==='hole'?'This hole’s imagery is not available in the current session.':'A verified course location is not available.'}</Text>
    {mode==='hole'&&button('Course overview',()=>setMode('overview'))}
   </View>}
   <View style={{position:'absolute',top:8,left:8,flexDirection:'row',gap:4}}>{button('Fit',()=>setFit(n=>n+1),false,!camera)}{button('Info',()=>setLegal(true))}</View>
  </View>
  {mode==='hole'&&<View style={{backgroundColor:colors.surface,borderRadius:radii.card,padding:spacing.sm,gap:4}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:16}}><View style={{flex:1}}><Text style={{...typography.caption,color:colors.muted}}>GPS DISTANCE</Text><Text style={{fontSize:32,fontWeight:'600',color:colors.forest}}>—</Text></View><View><Text style={typography.caption}>PAR</Text><Text style={typography.body}>—</Text></View><View><Text style={typography.caption}>YARDAGE</Text><Text style={typography.body}>—</Text></View></View>
   <Text style={{...typography.caption,color:colors.muted}}>Club suggestion needs a verified target distance.</Text>
  </View>}
  {mode==='hole'&&<View style={{flexDirection:'row',alignItems:'center',gap:4}}>{button('‹',()=>selectHole(previous),false,!previous,'Previous hole')}<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:4,alignItems:'center'}}>{(holes.length?holes:[1]).map(n=><React.Fragment key={n}>{button(String(n).padStart(2,'0'),()=>selectHole(n),n===number,!holes.includes(n),'Hole '+n)}</React.Fragment>)}</ScrollView>{button('›',()=>selectHole(next),false,!next,'Next hole')}</View>}
  <Modal visible={legal} animationType="none" onRequestClose={()=>setLegal(false)}><ScrollView contentContainerStyle={{padding:24,gap:12,paddingTop:64}}><Text style={typography.section}>Map information</Text><Text style={typography.body}>Individual holes open by default. The full-course view is optional. Tee-to-green orientation requires actual reviewed endpoints; north-up alone is not proof of playing direction.</Text><Text style={typography.caption}>{hole.reason||dto?.source.attribution}</Text><Text style={typography.body}>Google supplies the satellite basemap. STRACKA supplies any separately authorized golf outlines. Imagery may be dated; no front, center or back target is inferred from imagery or outline shapes.</Text>{button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}{button('Google privacy policy',()=>{void Linking.openURL('https://policies.google.com/privacy').catch(()=>{});})}<Text selectable style={typography.caption}>{availability.legalNotices??'Google and imagery-provider attribution is shown by the native map. Additional Android SDK legal notices must be verified with the Android native build.'}</Text>{button('Close',()=>setLegal(false))}</ScrollView></Modal>
 </View>;
}
