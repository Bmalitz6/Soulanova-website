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
 const {width,height}=useWindowDimensions(),mapWidth=Math.max(160,width-32),mapHeight=Math.max(260,height-350);
 const dto=useSyncExternalStore(map?.session.subscribe??emptySubscribe,map?.session.read??emptyRead,emptyRead);
 const [availability,setAvailability]=useState<SatelliteAvailability>({ready:false,reason:'Preparing satellite map…'}),[legal,setLegal]=useState(false),[fit,setFit]=useState(0);
 useEffect(()=>{let active=true;const viewName=Platform.OS==='ios'?'AIRGoogleMap':'AIRMap';
  void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,UIManager.hasViewManagerConfig(viewName),Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true).then(result=>{if(active)setAvailability(result);});return()=>{active=false;};
 },[]);
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{if(!dto)return;const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,dto.source.displayUntil-Date.now()));return()=>clearTimeout(timer);},[dto]);
 const hole=useMemo(()=>satelliteHole(dto,clock,mapWidth,mapHeight),[dto,clock,mapWidth,mapHeight]);
 const overview=discoveryCamera(course,mapWidth,mapHeight),camera=hole.camera??overview;
 const holes=map?.holes()??[],number=dto?.selection.holeNumber;
 const button=(label:string,press:()=>void,selected=false)=><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}} onPress={press} style={{minHeight:minimumTouch,minWidth:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:12,borderRadius:radii.control,backgroundColor:selected?colors.teal:colors.surface}}><Text style={{...typography.body,color:selected?'white':colors.teal}}>{label}</Text></Pressable>;
 return <ScrollView testID="soulgolf-satellite-course" contentContainerStyle={{gap:spacing.sm,paddingBottom:24}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:8}}>{button('‹ Courses',onBack)}<View style={{flex:1}}><Text accessibilityRole="header" style={typography.body}>{course.name}</Text><Text style={{...typography.caption,color:colors.muted}}>Satellite imagery · Google Maps</Text></View></View>
  <View style={{width:mapWidth,height:mapHeight,overflow:'hidden',borderRadius:radii.card,backgroundColor:colors.surface}}>
   {availability.ready&&camera?<GoogleSatelliteSurface key={[course.key,dto?.publicId??'overview',number??'course',fit].join(':')} camera={camera} chains={hole.chains} width={mapWidth} height={mapHeight}/>:<View style={{flex:1,padding:spacing.lg,justifyContent:'center'}}><Text accessibilityLiveRegion="polite" style={typography.body}>{!availability.ready?availability.reason:'A verified geographic location is not available for this course.'}</Text></View>}
  </View>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><View><Text style={typography.section}>{number?'Hole '+String(number).padStart(2,'0'):'Course overview'}</Text><Text style={{...typography.caption,color:colors.muted}}>Par — · Yardage — · GPS distance unavailable</Text></View>{button('Fit',()=>setFit(n=>n+1))}</View>
  {!!holes.length&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>{holes.map(n=><React.Fragment key={n}>{button(String(n).padStart(2,'0'),()=>{map?.selectHole(n);},n===number)}</React.Fragment>)}</ScrollView>}
  <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{hole.reason||'STRACKA source outlines · not measured targets. '+(dto?.source.attribution??'')}{hole.reason&&camera?' Course-level view; hole alignment is unavailable.':''}</Text>
  <Text style={{...typography.caption,color:colors.muted}}>Satellite imagery is not a live GPS fix. Course details appear only when verified and available.</Text>
  {button('Map information',()=>setLegal(true))}
  <Modal visible={legal} animationType="none" onRequestClose={()=>setLegal(false)}><ScrollView contentContainerStyle={{padding:24,gap:12,paddingTop:64}}><Text style={typography.section}>Map information</Text><Text style={typography.body}>Google supplies the satellite basemap. STRACKA supplies any separately authorized golf outlines. Imagery may be dated; no front, center or back target is inferred from imagery or outline shapes.</Text>{button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}{button('Google privacy policy',()=>{void Linking.openURL('https://policies.google.com/privacy').catch(()=>{});})}<Text selectable style={typography.caption}>{availability.legalNotices??'Google and imagery-provider attribution is shown by the native map. Additional Android SDK legal notices must be verified with the Android native build.'}</Text>{button('Close',()=>setLegal(false))}</ScrollView></Modal>
 </ScrollView>;
}
