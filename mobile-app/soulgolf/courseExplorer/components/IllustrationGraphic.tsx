import React,{useEffect,useState} from 'react';
import {View} from 'react-native';
import {SvgXml} from 'react-native-svg';
import type {HoleMapData} from '../domain/holeGeometry';
import type {HoleIllustration} from '../domain/holeIllustration';
import {compileHoleIllustration,illustrationSignature} from '../domain/holeIllustration';
import {holeIllustrations} from './illustrations';

export function useHoleIllustration(data:HoleMapData|null,width=144,height=192){
 const [model,setModel]=useState<HoleIllustration|null>(()=>data?(holeIllustrations.peek(data,width,height)??compileHoleIllustration(data,width,height)):null);
 useEffect(()=>{let active=true;if(data)void holeIllustrations.get(data,width,height).then(value=>{if(active)setModel(value);});return()=>{active=false;};},[data,width,height]);
 return model&&data&&model.courseId===data.courseId&&model.hole===data.hole&&model.signature===illustrationSignature(data,width,height)?model:null;
}
export function IllustrationGraphic({model}:{model:HoleIllustration}){
 return <SvgXml xml={model.svg} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" pointerEvents="none"/>;
}
export function IllustratedHoleThumbnail({data}:{data:HoleMapData}){
 const model=useHoleIllustration(data,320,300);
 return <View style={{width:'100%',height:'100%'}}>{model?<IllustrationGraphic model={model}/>:null}</View>;
}
