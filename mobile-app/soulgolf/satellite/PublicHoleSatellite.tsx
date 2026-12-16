import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {typography} from '../../design/tokens';
import {fitSatelliteCamera} from './model';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import type {OwnerExportLayout} from './ownerExportLayout';
import {golfPremium as premium} from './premiumTheme';

export function PublicHoleSatellite({layout,hole,width,height,satelliteReady,fallback}:{
 layout:OwnerExportLayout;hole:number;width:number;height:number;satelliteReady:boolean;fallback:React.ReactNode;
}){
 const path=layout.paths.get(hole);
 const camera=useMemo(()=>path&&fitSatelliteCamera(path,width,height),[path,width,height]);
 const scope=JSON.stringify([layout.sourceHash,hole]);
 const [imageryScope,setImageryScope]=useState<string>();
 const canShowSatellite=satelliteReady&&!!camera&&!!path;
 const imageLoaded=canShowSatellite&&imageryScope===scope;
 if(!canShowSatellite)return <>{fallback}</>;
 return <View style={{gap:5}}>
  <View testID="public-hole-satellite" accessibilityElementsHidden={!imageLoaded}
   importantForAccessibility={imageLoaded?'auto':'no-hide-descendants'}
   style={imageLoaded?{width,height,borderRadius:12,overflow:'hidden',backgroundColor:premium.ivory}:
    {position:'absolute',width,height,opacity:0}}>
   <NativeSatelliteSurface key={scope} camera={camera} width={width} height={height} interactive={false}
     chains={[{key:layout.sourceHash,kind:'PlayingPath',points:path}]} onImageryReady={()=>setImageryScope(scope)}/>
  </View>
  {imageLoaded?<Text style={typography.caption}>Satellite view · Approximate playing path · {layout.attribution}</Text>:fallback}
 </View>;
}
