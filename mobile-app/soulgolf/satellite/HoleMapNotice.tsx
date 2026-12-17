import React,{useState} from 'react';
import {Pressable,Text,TextInput,View} from 'react-native';
import {minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {golfPremium as premium} from './premiumTheme';
import type {HoleMapAction} from './HoleMapActions';
import {HoleShotTrack,type HoleTrackPoint} from './HoleShotTrack';

const plannerLine:readonly HoleTrackPoint[]=[[.5,.87],[.5,.13]];

export function HoleMapNotice({loading=false,onRetry,scoreAction,allowPlanner=false,publishedYards}:{
 loading?:boolean;onRetry?:()=>void;scoreAction?:HoleMapAction;allowPlanner?:boolean;publishedYards?:number;
}){
 const [manualYardage,setManualYardage]=useState('');
 const [plannerWidth,setPlannerWidth]=useState(0);
 const yards=publishedYards??Number(manualYardage);
 const canPlan=Number.isFinite(yards)&&yards>0&&yards<=1500;
 return <View testID="hole-map-notice" style={{
  padding:spacing.md,gap:spacing.sm,borderRadius:radii.control,
  backgroundColor:premium.ivory,borderColor:premium.goldBorder,borderWidth:1,
 }}>
  <View accessibilityLiveRegion="polite" style={{gap:spacing.xs}}>
   <Text style={{...typography.action,color:premium.forest}}>Scorecard view</Text>
   <Text style={{...typography.caption,color:premium.forest}}>
    {loading?'Checking map availability…':onRetry?'Map temporarily unavailable.':'This hole doesn’t have a map yet.'}
   </Text>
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
  {allowPlanner&&!loading&&<View style={{gap:spacing.xs}}>
   <Text style={{...typography.caption,color:premium.forest,fontWeight:'700'}}>Shot planner</Text>
   {!publishedYards&&<TextInput accessibilityLabel="Hole yardage for shot planning" placeholder="Enter hole yardage"
    value={manualYardage} onChangeText={value=>setManualYardage(value.replace(/\D/g,''))} keyboardType="number-pad"
    maxLength={4} style={{minHeight:minimumTouch,borderWidth:1,borderColor:premium.goldBorder,
     borderRadius:radii.control,paddingHorizontal:spacing.sm,color:premium.forest}}/>}
   {canPlan&&<>
    <Text style={{...typography.caption,color:premium.forest}}>{yards} yd · Drag the ball to plan a shot</Text>
    <View testID="scorecard-shot-planner" onLayout={event=>setPlannerWidth(event.nativeEvent.layout.width)}
     style={{height:145,borderRadius:radii.control,overflow:'hidden',backgroundColor:premium.forest}}>
     {plannerWidth>0&&<HoleShotTrack width={plannerWidth} height={145} points={plannerLine} yards={yards}/>}
    </View>
   </>}
  </View>}
 </View>;
}
