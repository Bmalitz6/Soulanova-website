import React,{useEffect,useMemo,useState} from 'react';
import {Image,Text,View} from 'react-native';
import {HoleShotTrack,normalizeHoleTrack} from './HoleShotTrack';
import {distanceMeters} from '../canonical/src/domain/golf';
import type {MapPoint} from './model';
import {hasPublicAerialCoverage,planPublicHoleAerial} from './publicHoleAerial';
import {golfPremium as premium} from './premiumTheme';

export function PublicHoleAerialPhoto({path,extent,hole,width,height,attribution,fallback,waitForSatellite,onTarget}:{
  path:readonly MapPoint[];extent?:readonly MapPoint[];hole:number;width:number;height:number;attribution?:string;
  fallback:React.ReactNode;waitForSatellite:boolean;onTarget?:(target:MapPoint)=>void;
}){
  const photoHeight=Math.max(1,height-(attribution?45:30));
  const crop=useMemo(()=>planPublicHoleAerial(path,width,photoHeight,extent),[path,width,photoHeight,extent]);
  const [available,setAvailable]=useState<string>();
  const [ready,setReady]=useState<string>();
  useEffect(()=>{
    if(!crop)return;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),6500);
    const check=()=>{
      void hasPublicAerialCoverage(crop.coverageUrl,controller.signal).then(covered=>{
        if(covered&&!controller.signal.aborted)setAvailable(crop.uri);
      }).catch(()=>{}).finally(()=>clearTimeout(timeout));
    };
    const delay=waitForSatellite?setTimeout(check,1400):undefined;
    if(delay===undefined)check();
    return()=>{
      if(delay!==undefined)clearTimeout(delay);
      clearTimeout(timeout);
      controller.abort();
    };
  },[crop,waitForSatellite]);

  if(!crop||available!==crop.uri)return <>{fallback}</>;
  const loaded=ready===crop.uri;
  const track=normalizeHoleTrack(crop.path,width,photoHeight);
  const yards=path.slice(1).reduce((sum,point,index)=>sum+distanceMeters(path[index],point)/.9144,0);
  return <View>
    {!loaded&&fallback}
    <View testID="public-hole-aerial-photo" accessibilityElementsHidden={!loaded}
      importantForAccessibility={loaded?'auto':'no-hide-descendants'}
      style={loaded?{width,height:photoHeight,borderRadius:12,overflow:'hidden'}:
        {position:'absolute',width,height:photoHeight,opacity:0}}>
      <Image key={crop.uri} source={{uri:crop.uri}} accessibilityRole="image"
        accessibilityLabel={'USGS aerial photo · Hole '+hole} resizeMode="stretch"
        onLoad={()=>setReady(crop.uri)} onError={()=>{setAvailable(undefined);setReady(undefined);}}
        style={{position:'absolute',width:crop.sourceWidth,height:crop.sourceHeight,
          left:(width-crop.sourceWidth)/2,top:(photoHeight-crop.sourceHeight)/2,
          transform:[{rotate:String(crop.rotation)+'deg'}]}}/>
      {loaded&&<HoleShotTrack key={crop.uri} points={track} width={width} height={photoHeight} yards={yards} approximate
       onTarget={onTarget?pixel=>{const target=crop.unproject(pixel);if(target)onTarget(target);}:undefined}/>}
    </View>
    {loaded&&<Text maxFontSizeMultiplier={1.25} style={{fontSize:10,lineHeight:13,color:premium.forest,marginTop:3}}>
      USGS / USDA NAIP aerial · Approximate path{attribution?' · '+attribution:''}
    </Text>}
  </View>;
}
