import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {mapEstimateYards} from './mapReferenceDistances';
import {fitTeeToGreenCamera,type MapPoint} from './model';
import {defaultShotTarget} from '../touchTarget/defaultTarget';
import {NativeSatelliteSurface} from './NativeSatelliteSurface';
import {PublicHoleAerialPhoto} from './PublicHoleAerialPhoto';
import type {OwnerExportLayout} from './ownerExportLayout';
import {golfPremium as premium} from './premiumTheme';
import type {FlyoverBinding,FlyoverControls} from './holeFlyover';

export function PublicHoleSatellite({layout,hole,width,height,satelliteReady,fallback,thumbnail=false,
 position=null,selectedTarget=null,onTarget,showAttribution=true,allowPublicAerial=true,flyover,onFlyoverControls}:{
 layout:OwnerExportLayout;hole:number;width:number;height:number;satelliteReady:boolean;fallback:React.ReactNode;
 thumbnail?:boolean;showAttribution?:boolean;allowPublicAerial?:boolean;position?:MapPoint|null;selectedTarget?:MapPoint|null;onTarget?:(point:MapPoint)=>void;
 flyover?:FlyoverBinding;onFlyoverControls?:(controls:FlyoverControls|null)=>void;
}){
 const path=layout.paths.get(hole);
 const tee=path?.[0]??null,green=path?.at(-1)??null;
 const [captionHeight,setCaptionHeight]=useState(showAttribution?44:14);
 const mapHeight=thumbnail?height:Math.max(100,height-captionHeight-5);
 const camera=useMemo(()=>{
  if(!satelliteReady||!path||path.length<2||!tee||!green)return null;
  return fitTeeToGreenCamera(path,tee,green,width,mapHeight,thumbnail?{horizontal:14,vertical:20}:undefined);
 },[satelliteReady,path,tee,green,width,mapHeight,thumbnail]);
 const target=onTarget?(selectedTarget??(path&&path.length>2?path[Math.floor(path.length/2)]:defaultShotTarget(tee,green))):null;
 const origin=position??tee;
 // Distances on the public path come from mapped positions, independently of the tee card.
 const shot=!thumbnail&&origin&&target
  ?{start:origin,target,green,approximate:true,toTargetYards:mapEstimateYards(origin,target),toGreenYards:mapEstimateYards(target,green)}
  :null;
 const scope=JSON.stringify([layout.sourceHash,hole]);
 const [imageryScope,setImageryScope]=useState<string>();
 const canShowSatellite=satelliteReady&&!!camera&&!!path;
 const imageLoaded=canShowSatellite&&imageryScope===scope;
 const base=!thumbnail&&allowPublicAerial&&path&&layout.kind==='opengolf-osm'
  ? <PublicHoleAerialPhoto path={path} hole={hole} width={width} height={height}
      attribution={showAttribution?layout.attribution:undefined} fallback={fallback} waitForSatellite={canShowSatellite} onTarget={onTarget}/>
  : fallback;
 if(!canShowSatellite)return <>{base}</>;
 return <View style={{gap:5}}>
  <View testID={thumbnail?'public-hole-thumbnail-'+hole:'public-hole-satellite'} accessibilityElementsHidden={!imageLoaded}
   importantForAccessibility={imageLoaded?'auto':'no-hide-descendants'}
   style={imageLoaded?{width,height:mapHeight,borderRadius:12,overflow:'hidden',backgroundColor:premium.ivory}:
    {position:'absolute',width,height:mapHeight,opacity:0}}>
   <NativeSatelliteSurface key={scope} camera={camera} width={width} height={mapHeight} interactive={!!onTarget}
    flyover={thumbnail?undefined:flyover} onFlyoverControls={thumbnail?undefined:onFlyoverControls}
    previewOrigin={thumbnail?null:tee} position={position} target={target} onTarget={onTarget} shot={shot}
    chains={thumbnail||shot?undefined:[{key:layout.sourceHash,kind:'PlayingPath',points:path}]}
    onImageryReady={()=>setImageryScope(scope)}/>
  </View>
  {imageLoaded?(thumbnail?null:<Text maxFontSizeMultiplier={1.3}
    onLayout={event=>setCaptionHeight(Math.ceil(event.nativeEvent.layout.height))}
    style={{fontSize:10,lineHeight:14,color:premium.forest}}>Approximate playing path{showAttribution?' · '+layout.attribution:''}</Text>):base}
 </View>;
}
