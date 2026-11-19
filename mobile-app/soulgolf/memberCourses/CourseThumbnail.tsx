import React,{useEffect,useState} from 'react';
import {Image,NativeModules,Platform,Text,UIManager,View} from 'react-native';
import Constants from 'expo-constants';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {premiumImages} from '../canonical/src/theme/assets';
import {discoveryCamera} from '../satellite/model';
import {satelliteAvailability} from '../satellite/availability';
import {NativeSatelliteSurface} from '../satellite/NativeSatelliteSurface';
export function decorativeCourseCrop(key:string){let n=0;for(const c of key)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;return {scale:1.08+(n%4)*.05,translateX:(n%7-3)*2};}
const artwork=[premiumImages.fairway,premiumImages.tee,premiumImages.hero];
export function decorativeCourseArtwork(key:string){let value=0;for(const c of key)value=(Math.imul(value,31)+c.charCodeAt(0))>>>0;return artwork[value%artwork.length];}
// Independent of search completion. Only visible cards mount native SDK views; no tiles/images are cached or extracted.
export function CourseThumbnail({course,active}:{course:DiscoveryCourse;active:boolean}){
 const [ready,setReady]=useState(false),camera=discoveryCamera(course,72,80),hasCamera=!!camera;
 useEffect(()=>{if(!active||!hasCamera)return;let mounted=true;void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,UIManager.hasViewManagerConfig(Platform.OS==='ios'?'AIRGoogleMap':'AIRMap'),Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true).then(result=>{if(mounted)setReady(result.ready);});return()=>{mounted=false;};},[active,hasCamera]);
 const satellite=active&&ready&&camera,crop=decorativeCourseCrop(course.key);
 return <View pointerEvents="none" style={{width:72,height:80,borderRadius:12,overflow:'hidden'}}>{satellite?<NativeSatelliteSurface camera={camera} width={72} height={80} interactive={false}/>:<Image source={decorativeCourseArtwork(course.key)} accessibilityLabel="Scenic artwork; not a photograph of this course" style={{width:72,height:80,transform:[{scale:crop.scale},{translateX:crop.translateX}]}}/>}{!satellite&&<Text style={{position:'absolute',bottom:0,left:0,right:0,fontSize:9,lineHeight:12,textAlign:'center',color:'white',backgroundColor:'#143c33e8'}}>Scenic artwork</Text>}</View>;
}
