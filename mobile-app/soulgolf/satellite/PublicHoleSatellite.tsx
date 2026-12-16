import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {typography} from '../../design/tokens';
import {fitSatelliteCamera} from './model';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import {PremiumCourseThumbnail} from './PremiumCourseThumbnail';
import type {OwnerExportLayout} from './ownerExportLayout';
import {golfPremium as premium} from './premiumTheme';

export function PublicHoleSatellite({layout,hole,width,height,satelliteReady=false}:{
 layout:OwnerExportLayout;hole:number;width:number;height:number;satelliteReady?:boolean;
}){
 const path=layout.paths.get(hole);
 const camera=useMemo(()=>path&&fitSatelliteCamera(path,width,height),[path,width,height]);
 const scope=JSON.stringify([layout.sourceHash,hole]);
 const [imageryScope,setImageryScope]=useState<string>();
 const canShowSatellite=satelliteReady&&!!camera&&!!path;
 const imageLoaded=canShowSatellite&&imageryScope===scope;
 return <View style={{gap:5}}>
  {canShowSatellite&&<View testID="public-hole-satellite" style={{width,height,borderRadius:12,overflow:'hidden',backgroundColor:premium.ivory}}>
   <NativeSatelliteSurface key={scope} camera={camera} width={width} height={height} interactive={false}
     chains={[{key:layout.sourceHash,kind:'PlayingPath',points:path}]} onImageryReady={()=>setImageryScope(scope)}/>
   {!imageLoaded&&<View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:premium.ivory}}>
    <PremiumCourseThumbnail layout={layout} hole={hole} width={width} height={height}/>
   </View>}
  </View>}
  {!canShowSatellite&&<PremiumCourseThumbnail layout={layout} hole={hole} width={width} height={Math.min(230,height)}/>}
  <Text style={typography.caption}>
   {imageLoaded?'Satellite view · Approximate playing path':'Approximate playing path'}
   {' · '+layout.attribution}
  </Text>
 </View>;
}
