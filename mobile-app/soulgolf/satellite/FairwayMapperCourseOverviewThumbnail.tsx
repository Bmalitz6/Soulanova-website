import React,{useMemo} from 'react';
import {Text,View} from 'react-native';
import {SvgXml} from 'react-native-svg';
import type {Feature} from '../courseExplorer/domain/types';
import {compileFairwayMapperCourseOverview} from '../courseExplorer/domain/courseIllustration';

export function FairwayMapperCourseOverviewThumbnail({courseId,features,sourceSHA256,width,height}:{courseId:string;features:readonly Feature[];sourceSHA256:string;width:number;height:number}){
 const model=useMemo(()=>compileFairwayMapperCourseOverview(courseId,features,width*2,height*2,sourceSHA256),[courseId,features,sourceSHA256,width,height]);
 if(!model)return <View testID="fairwaymapper-course-overview-unavailable" accessibilityRole="image" accessibilityLabel="Course overview unavailable" style={{width,height,backgroundColor:'#F5F2E9',alignItems:'center',justifyContent:'center'}}><Text>Course map unavailable</Text></View>;
 return <View testID="fairwaymapper-course-overview-thumbnail" accessibilityRole="image" accessibilityLabel={`Mapped course overview · ${model.holeCount||'Unnumbered'} explicitly numbered holes · ${model.attribution}`} style={{width,height,borderRadius:11,overflow:'hidden',borderWidth:1.5,borderColor:'#AD8D4D',backgroundColor:'#F5F2E9'}}><SvgXml xml={model.svg} width="100%" height="100%" preserveAspectRatio="xMidYMid meet"/><Text style={{position:'absolute',left:4,bottom:2,fontSize:7,color:'#153F35',backgroundColor:'#F5F2E9CC'}}>{model.attribution}</Text></View>;
}
