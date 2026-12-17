import React,{useState} from 'react';
import {Text,View} from 'react-native';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import type {SatelliteCamera} from './model';
import {golfPremium as premium} from './premiumTheme';

export function CourseAreaSatellite({camera,width,height,fallback}:{
  camera:SatelliteCamera;width:number;height:number;fallback:React.ReactNode;
}){
  const scope=JSON.stringify([camera.center.latitude,camera.center.longitude,camera.zoom]);
  const [loadedScope,setLoadedScope]=useState<string>();
  const loaded=loadedScope===scope;
  const mapHeight=Math.max(80,height-34);
  return <View testID="course-area-satellite" style={{width,gap:4}}>
    <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3}
      style={{fontSize:11,lineHeight:14,color:premium.forest}}>
      Course area · Hole location unavailable
    </Text>
    <View style={{width,height:mapHeight,borderRadius:12,overflow:'hidden',backgroundColor:premium.ivory}}>
      {!loaded&&fallback}
      <View accessibilityElementsHidden={!loaded} importantForAccessibility={loaded?'auto':'no-hide-descendants'}
        accessibilityLabel="Google satellite view of the course area"
        style={{position:'absolute',top:0,left:0,opacity:loaded?1:0}}>
        <NativeSatelliteSurface key={scope} camera={camera} width={width} height={mapHeight}
          interactive cameraLocked={false} onImageryReady={()=>setLoadedScope(scope)}/>
      </View>
    </View>
  </View>;
}
