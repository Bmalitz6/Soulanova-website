import React from 'react';
import {Pressable,Text,View} from 'react-native';
import {golfPremium as p} from '../satellite/premiumTheme';
import type {touchMeasurements} from './model';
export function TouchTargetStatus({measurement,live,canPreview,onMode,onClear}:{measurement:ReturnType<typeof touchMeasurements>;live:boolean;canPreview:boolean;onMode:()=>void;onClear:()=>void}){
 const title=measurement.origin==='live'?(measurement.issue.startsWith('Remote GPS')?'Remote GPS':'Live GPS'):measurement.origin==='tee-preview'?'Tee preview':live?'Waiting for GPS':'Preview unavailable';
 return <View testID="touch-target-status" style={{flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:9,paddingVertical:4,borderRadius:13,borderWidth:1,borderColor:p.goldBorder,backgroundColor:p.surface}}>
  <View style={{flex:1,gap:2}}><Text accessibilityLiveRegion="polite" style={{color:p.forest,fontSize:11,fontWeight:'700'}}>{title} · Target {measurement.toTargetYards===null?'—':Math.round(measurement.toTargetYards)+' yd'}{measurement.toGreenReferenceYards===null?'':' · Green ref '+Math.round(measurement.toGreenReferenceYards)+' yd'}</Text><Text numberOfLines={2} style={{color:p.forest,fontSize:10}}>{measurement.issue|| (measurement.club?(measurement.club.beyondBag?'Beyond your bag · plan a layup':'Club estimate · '+measurement.club.club.name):'Save your measured Golf Bag carries for a club estimate.')}</Text></View>
  {<Pressable accessibilityRole="button" accessibilityLabel={live&&canPreview?'Use verified tee preview':'Use live GPS for touch target'} onPress={onMode} style={{minWidth:44,minHeight:44,justifyContent:'center',paddingHorizontal:6}}><Text style={{fontSize:11,fontWeight:'600',color:p.forest}}>{live&&canPreview?'Preview':live?'Retry GPS':'Live GPS'}</Text></Pressable>}
  <Pressable accessibilityRole="button" accessibilityLabel="Clear touch target" onPress={onClear} style={{width:44,height:44,justifyContent:'center',alignItems:'center'}}><Text style={{fontSize:22,color:p.forest}}>×</Text></Pressable>
 </View>;
}
