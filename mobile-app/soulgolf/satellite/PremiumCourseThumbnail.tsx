import React,{useMemo} from 'react';
import {Text,View} from 'react-native';
import Svg,{Defs,LinearGradient,Stop,Path,Polyline,Rect,Pattern,Line,ClipPath,G} from 'react-native-svg';
import type {OwnerExportLayout} from './ownerExportLayout';
import {orientedHoleViewport} from './holeViewport';
const colors:Record<string,string>={fairway:'url(#fairway)',green:'url(#green)',bunker:'url(#sand)',water_hazard:'url(#water)',tee:'#9CB582'};
// Cartographic inks/shading only: every feature outline is a validated source ring. No decorative hazards or trees.
export function PremiumCourseThumbnail({layout,hole,width,height}:{layout:OwnerExportLayout;hole:number;width:number;height:number}){
 const model=useMemo(()=>{const path=layout.paths.get(hole);if(!path)return null;
  const padding={left:14,right:14,top:Math.min(10,height*.16),bottom:Math.min(10,height*.16)},initial=orientedHoleViewport(path,width,height,'horizontal',padding);if(!initial)return null;
  const context=(layout.context?.get(hole)??[]).filter(s=>{const p=s.rings[0].map(initial.project),xs=p.map(v=>v.x),ys=p.map(v=>v.y);return Math.min(...xs)<width&&Math.max(...xs)>0&&Math.min(...ys)<height&&Math.max(...ys)>0&&Math.max(...xs)-Math.min(...xs)<width*1.2&&Math.max(...ys)-Math.min(...ys)<height*1.2;});
  const viewport=orientedHoleViewport(path,width,height,'horizontal',padding,[...path,...context.flatMap(s=>s.rings.flatMap(r=>[...r]))])??initial;
  const shapes=context.map(s=>({...s,d:s.rings.map(r=>r.map((p,i)=>{const v=viewport.project(p);return(i?'L':'M')+v.x.toFixed(2)+','+v.y.toFixed(2);}).join(' ')+' Z').join(' ')}));return{viewport,shapes};
 },[layout,hole,width,height]);
 if(!model)return <Text>Layout unavailable</Text>;
 return <View testID={'owner-hole-thumbnail-'+hole} accessibilityLabel={'Hole '+hole+' · approximate OSM vector layout via FairwayMapper, not aerial photography'} style={{width,height,borderRadius:11,overflow:'hidden',borderWidth:1.5,borderColor:'#AD8D4D',backgroundColor:'#385F43'}}>
 <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} accessible={false}>
  <Defs><LinearGradient id="land" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#4B7052"/><Stop offset="1" stopColor="#284F3E"/></LinearGradient><LinearGradient id="fairway" x1="0" y1="0" x2="0.2" y2="1"><Stop offset="0" stopColor="#A4BB78"/><Stop offset=".5" stopColor="#87A963"/><Stop offset="1" stopColor="#648C50"/></LinearGradient><LinearGradient id="green" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#D0DB94"/><Stop offset="1" stopColor="#9FBE70"/></LinearGradient><LinearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFF4D5"/><Stop offset="1" stopColor="#C6AF80"/></LinearGradient><LinearGradient id="water" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#8CBAC1"/><Stop offset="1" stopColor="#356F88"/></LinearGradient><Pattern id="ink" width="4" height="4" patternUnits="userSpaceOnUse"><Line x1="0" y1="0" x2="4" y2="4" stroke="#FFFBEA" strokeOpacity={.035} strokeWidth={1}/></Pattern><Pattern id="mow" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><Rect width="4.5" height="9" fill="#FFFFFF" fillOpacity={.065}/></Pattern>{model.shapes.map((s,i)=><ClipPath key={s.key} id={'surface-'+i}><Path d={s.d} fillRule="evenodd"/></ClipPath>)}</Defs>
  <Rect width={width} height={height} fill="url(#land)"/><Rect width={width} height={height} fill="url(#ink)"/>
  {model.shapes.map((s,i)=><G key={s.key}><Path d={s.d} transform="translate(0,1)" fill="#183D30" fillRule="evenodd" opacity={.28}/><Path d={s.d} fill={colors[s.kind]} fillRule="evenodd" stroke={s.kind==='bunker'?'#B29C72':s.kind==='water_hazard'?'#8CC1CA':'#C1D49A'} strokeWidth={s.kind==='green'?.7:.35}/>{s.kind==='fairway'&&<Rect width={width} height={height} fill="url(#mow)" clipPath={'url(#surface-'+i+')'}/>}</G>)}
  <Polyline points={model.viewport.path.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ')} stroke="#FFF1BC" opacity={.65} strokeWidth={.8} fill="none" strokeLinecap="round" strokeLinejoin="round"/>
 </Svg></View>;
}
