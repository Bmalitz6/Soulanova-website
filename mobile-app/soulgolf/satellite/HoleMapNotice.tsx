import React from 'react';
import {Pressable,Text,View} from 'react-native';
import {minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {golfPremium as premium} from './premiumTheme';
import type {HoleMapAction} from './HoleMapActions';

export function HoleMapNotice({loading=false,onRetry,scoreAction}:{
 loading?:boolean;onRetry?:()=>void;scoreAction?:HoleMapAction;
}){
 const title=loading?'Loading hole map…':onRetry?'Hole map couldn’t load':'Scorecard view';
 return <View testID="hole-map-notice" style={{
  padding:spacing.md,gap:spacing.sm,borderRadius:radii.control,
  backgroundColor:premium.ivory,borderColor:premium.goldBorder,borderWidth:1,
 }}>
  <View accessibilityLiveRegion="polite" style={{gap:spacing.xs}}>
   <Text style={{...typography.action,color:premium.forest}}>{title}</Text>
   {!loading&&!onRetry&&<Text style={{...typography.caption,color:premium.forest}}>This hole doesn’t have a map yet.</Text>}
  </View>
  {scoreAction&&<Pressable accessibilityRole="button" accessibilityLabel={scoreAction.label}
   accessibilityState={{disabled:scoreAction.disabled}} disabled={scoreAction.disabled} onPress={scoreAction.onPress}
   style={{minHeight:minimumTouch,justifyContent:'center',alignItems:'center',
    borderRadius:radii.control,backgroundColor:scoreAction.disabled?premium.line:premium.forest,paddingHorizontal:spacing.sm}}>
   <Text style={{...typography.action,color:scoreAction.disabled?premium.forest:premium.surface}}>Enter score</Text>
  </Pressable>}
  {!loading&&onRetry&&<Pressable accessibilityRole="button" onPress={onRetry}
   style={{minHeight:minimumTouch,justifyContent:'center',alignSelf:'flex-start'}}>
   <Text style={{...typography.caption,color:premium.forest}}>Retry map</Text>
  </Pressable>}
 </View>;
}
