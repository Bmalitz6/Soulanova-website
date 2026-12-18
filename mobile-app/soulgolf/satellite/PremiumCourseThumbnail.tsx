import React,{useMemo} from 'react';
import {Text,View} from 'react-native';
import Svg,{Defs,LinearGradient,Stop,Path,Polyline,Rect,Pattern,Line,ClipPath,G} from 'react-native-svg';
import type {OwnerExportLayout} from './ownerExportLayout';
import {premiumThumbnailModel} from './thumbnailModel';
import {publicPlayingPath} from './publicHoleAerial';
import {HoleShotTrack,normalizeHoleTrack} from './HoleShotTrack';
import {distanceMeters} from '../canonical/src/domain/golf';
const colors:Record<string,string>={fairway:'url(#fairway)',green:'url(#green)',bunker:'url(#sand)',water_hazard:'url(#water)',tee:'#9CB582'};
// Cartographic inks/shading only: every feature outline is a validated source ring. No decorative hazards or trees.
export function PremiumCourseThumbnail({layout,hole,width,height,showShotTrack=false}:{
 layout:OwnerExportLayout;hole:number;width:number;height:number;showShotTrack?:boolean;
}){
 const model=useMemo(()=>premiumThumbnailModel(layout,hole,width,height),[layout,hole,width,height]);
 if(!model)return <Text>Layout unavailable</Text>;
 const artwork=<PremiumHoleThumbnailArtwork {...model} width={width} height={height}
  testID={(layout.kind==='opengolf-osm'?'opengolf-hole-diagram-':'fairwaymapper-hole-thumbnail-')+hole}
  accessibilityLabel={layout.kind==='opengolf-osm'?'Hole '+hole+' · approximate OpenStreetMap playing path':
   'Hole '+hole+' · approximate OSM vector layout via FairwayMapper, not aerial photography'}/>;
 const route=showShotTrack?publicPlayingPath(layout,hole):undefined;
 if(!route)return artwork;
 const yards=route.slice(1).reduce((total,point,index)=>total+distanceMeters(route[index],point)/.9144,0);
 return <View style={{width,height}}>
   {artwork}
   <HoleShotTrack key={layout.sourceHash+':'+hole} points={normalizeHoleTrack(model.viewport.path,width,height)}
    width={width} height={height} yards={yards} approximate/>
  </View>;
}

export function PremiumHoleThumbnailArtwork({width,height,shapes,viewport,accessibilityLabel,testID,canvas}:{
 width:number;height:number;shapes:readonly {key:string;kind:string;d:string}[];
 viewport?:{path:readonly {x:number;y:number}[]};accessibilityLabel:string;testID?:string;canvas?:{width:number;height:number};
}){
 const paintWidth=canvas?.width??width,paintHeight=canvas?.height??height;
 return <View testID={testID} accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={{width,height,borderRadius:11,overflow:'hidden',borderWidth:1.5,borderColor:'#AD8D4D',backgroundColor:'#385F43'}}>
 <Svg width={width} height={height} viewBox={`0 0 ${paintWidth} ${paintHeight}`} accessible={false}>
  <Defs><LinearGradient id="land" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#4B7052"/><Stop offset="1" stopColor="#284F3E"/></LinearGradient><LinearGradient id="fairway" x1="0" y1="0" x2="0.2" y2="1"><Stop offset="0" stopColor="#A4BB78"/><Stop offset="0.5" stopColor="#87A963"/><Stop offset="1" stopColor="#648C50"/></LinearGradient><LinearGradient id="green" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#D0DB94"/><Stop offset="1" stopColor="#9FBE70"/></LinearGradient><LinearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFF4D5"/><Stop offset="1" stopColor="#C6AF80"/></LinearGradient><LinearGradient id="water" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#8CBAC1"/><Stop offset="1" stopColor="#356F88"/></LinearGradient><Pattern id="ink" width="4" height="4" patternUnits="userSpaceOnUse"><Line x1="0" y1="0" x2="4" y2="4" stroke="#FFFBEA" strokeOpacity={.035} strokeWidth={1}/></Pattern><Pattern id="mow" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><Rect width="4.5" height="9" fill="#FFFFFF" fillOpacity={.065}/></Pattern>{shapes.map((s,i)=><ClipPath key={s.key} id={'surface-'+i}><Path d={s.d} fillRule="evenodd"/></ClipPath>)}</Defs>
  <Rect width={paintWidth} height={paintHeight} fill="url(#land)"/><Rect width={paintWidth} height={paintHeight} fill="url(#ink)"/>
  {shapes.map((s,i)=><G key={s.key}><Path d={s.d} transform="translate(0,1)" fill="#183D30" fillRule="evenodd" opacity={.28}/><Path d={s.d} fill={colors[s.kind]} fillRule="evenodd" stroke={s.kind==='bunker'?'#B29C72':s.kind==='water_hazard'?'#8CC1CA':'#C1D49A'} strokeWidth={s.kind==='green'?.7:.35}/>{s.kind==='fairway'&&<Rect width={paintWidth} height={paintHeight} fill="url(#mow)" clipPath={'url(#surface-'+i+')'}/>}</G>)}
  {viewport&&<Polyline points={viewport.path.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ')} stroke="#FFF1BC" opacity={.65} strokeWidth={.8} fill="none" strokeLinecap="round" strokeLinejoin="round"/>}
 </Svg></View>;
}
