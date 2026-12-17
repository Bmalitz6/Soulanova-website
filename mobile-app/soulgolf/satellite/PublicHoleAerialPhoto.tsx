import React,{useEffect,useMemo,useState} from 'react';
import {Image,Text,View} from 'react-native';
import Svg,{Polyline} from 'react-native-svg';
import type {MapPoint} from './model';
import {hasPublicAerialCoverage,planPublicHoleAerial} from './publicHoleAerial';
import {golfPremium as premium} from './premiumTheme';

export function PublicHoleAerialPhoto({path,hole,width,height,attribution,fallback,waitForSatellite}:{
  path:readonly MapPoint[];hole:number;width:number;height:number;attribution?:string;
  fallback:React.ReactNode;waitForSatellite:boolean;
}){
  const photoHeight=Math.max(1,height-(attribution?45:30));
  const crop=useMemo(()=>planPublicHoleAerial(path,width,photoHeight),[path,width,photoHeight]);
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
  const route=crop.path.map(point=>point.x+','+point.y).join(' ');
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
      {loaded&&<Svg accessible={false} pointerEvents="none" width={width} height={photoHeight} style={{position:'absolute',left:0,top:0}}>
        <Polyline points={route} fill="none"
          stroke="#17392F" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round"/>
        <Polyline points={route} fill="none"
          stroke="#F5DFA0" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round"/>
      </Svg>}
    </View>
    {loaded&&<Text maxFontSizeMultiplier={1.25} style={{fontSize:10,lineHeight:13,color:premium.forest,marginTop:3}}>
      USGS / USDA NAIP aerial · Approximate path{attribution?' · '+attribution:''}
    </Text>}
  </View>;
}
