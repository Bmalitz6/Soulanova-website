import React,{useEffect,useState} from 'react';
import {NativeModules,Platform,Text,UIManager,View} from 'react-native';
import Constants from 'expo-constants';
import {hasSatelliteMapView,satelliteAvailability} from './availability';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import {golfPremium as premium} from './premiumTheme';
import type {SatelliteCamera} from './model';

export function CourseSatelliteThumbnail({name,camera,width,height,hole,fallback,locationAttribution}:{
  name:string;camera:SatelliteCamera;width:number;height:number;hole?:number;fallback:React.ReactNode;locationAttribution?:string;
}){
  const [available,setAvailable]=useState(false);
  const [loadedScope,setLoadedScope]=useState<string>();
  const scope=JSON.stringify([name,hole,camera.center.latitude,camera.center.longitude,camera.zoom,camera.heading]);
  const loaded=loadedScope===scope;
  useEffect(()=>{
    let active=true;
    void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,
      hasSatelliteMapView(Platform.OS,view=>UIManager?.hasViewManagerConfig?.(view)===true),
      Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true)
      .then(status=>{if(active)setAvailable(status.ready);});
    return()=>{active=false;};
  },[]);
  if(!available)return <>{fallback}</>;
  return <View pointerEvents="none" style={{width,height}}>
    {!loaded&&fallback}
    <View accessible={loaded} accessibilityRole="image"
      accessibilityLabel={name+(hole===undefined?' · Google satellite course area':' · Google satellite · Hole '+hole)}
      accessibilityElementsHidden={!loaded} importantForAccessibility={loaded?'yes':'no-hide-descendants'}
      style={{position:'absolute',top:0,left:0,opacity:loaded?1:0}}>
      <NativeSatelliteSurface key={scope} camera={camera} width={width} height={height}
        interactive={false} onImageryReady={()=>setLoadedScope(scope)}/>
    </View>
    {loaded&&locationAttribution&&<Text testID="course-thumbnail-credit" maxFontSizeMultiplier={1.3}
      style={{position:'absolute',top:2,left:2,right:2,paddingHorizontal:3,paddingVertical:1,borderRadius:4,
        backgroundColor:premium.surface+'E6',fontSize:8,lineHeight:10,color:premium.forest}}>{locationAttribution}</Text>}
  </View>;
}
