import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {typography} from '../../design/tokens';
import {fitTeeToGreenCamera} from './model';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import type {OwnerExportLayout} from './ownerExportLayout';
import {golfPremium as premium} from './premiumTheme';

export function PublicHoleSatellite({layout,hole,width,height,satelliteReady,fallback,thumbnail=false}:{
 layout:OwnerExportLayout;hole:number;width:number;height:number;satelliteReady:boolean;fallback:React.ReactNode;thumbnail?:boolean;
}){
 const path=layout.paths.get(hole);
 const camera=useMemo(()=>{
  if(!satelliteReady||!path||path.length<2)return null;
  // OSM golf=hole follows play from tee to green. Use it for framing only.
  return fitTeeToGreenCamera(path,path[0],path[path.length-1],width,height,
    thumbnail?{horizontal:14,vertical:20}:undefined);
 },[satelliteReady,path,width,height,thumbnail]);
 const scope=JSON.stringify([layout.sourceHash,hole]);
 const [imageryScope,setImageryScope]=useState<string>();
 const canShowSatellite=satelliteReady&&!!camera&&!!path;
 const imageLoaded=canShowSatellite&&imageryScope===scope;
 if(!canShowSatellite)return <>{fallback}</>;
 return <View style={{gap:5}}>
  <View testID={thumbnail?'public-hole-thumbnail-'+hole:'public-hole-satellite'} accessibilityElementsHidden={!imageLoaded}
   importantForAccessibility={imageLoaded?'auto':'no-hide-descendants'}
   style={imageLoaded?{width,height,borderRadius:12,overflow:'hidden',backgroundColor:premium.ivory}:
    {position:'absolute',width,height,opacity:0}}>
   <NativeSatelliteSurface key={scope} camera={camera} width={width} height={height} interactive={false}
     chains={thumbnail?undefined:[{key:layout.sourceHash,kind:'PlayingPath',points:path}]} onImageryReady={()=>setImageryScope(scope)}/>
  </View>
  {imageLoaded?(thumbnail?null:<Text style={typography.caption}>Satellite view · Approximate playing path · {layout.attribution}</Text>):fallback}
 </View>;
}
