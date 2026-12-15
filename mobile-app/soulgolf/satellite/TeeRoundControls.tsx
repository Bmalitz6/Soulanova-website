import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Pressable, Text, View} from 'react-native';
import {colors, typography} from '../../design/tokens';
import {golfPremium as premium} from './premiumTheme';

export const roundSetupStyle = {
  backgroundColor:premium.surface,borderWidth:1,borderColor:premium.goldBorder,
  borderRadius:16,padding:12,gap:7,
};

export function TeeBoxInstruction() {
  return <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>
    Select a tee box before starting your round.
  </Text>;
}

export function RoundStartButton({onPress, label='Start Round', accessibilityLabel=label, testID}:{
  onPress?:()=>void;label?:string;accessibilityLabel?:string;testID?:string;
}) {
  const disabled=!onPress;
  const ink=disabled?colors.muted:premium.surface;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({
      minHeight:54,paddingHorizontal:38,paddingVertical:10,justifyContent:'center',alignItems:'center',
      borderRadius:12,borderWidth:1,borderColor:disabled?'#D2DDD1':premium.gold,
      backgroundColor:disabled?'#E4EBE4':premium.forest,
      boxShadow:disabled?undefined:premium.shadow,opacity:pressed ? .85 : 1,
    })}>
    <Text style={{...typography.action,fontSize:18,fontWeight:'800',textAlign:'center',color:ink}}>{label}</Text>
    <Text accessible={false} style={{position:'absolute',right:14,fontSize:21,color:ink}}>→</Text>
  </Pressable>;
}

export function TeeBoxPicker({selected,expanded,onPress}:{selected?:string;expanded:boolean;onPress:()=>void}) {
  return <>
    <Text style={{...typography.caption,fontWeight:'700',color:premium.forest}}>Tee box</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={selected?`Choose tee, current tee ${selected}`:'Choose a tee box'}
      accessibilityState={{expanded}} onPress={onPress}
      style={{minHeight:46,paddingHorizontal:11,paddingVertical:7,borderRadius:10,borderWidth:1,
        borderColor:premium.forest,backgroundColor:selected?'#F1F7F1':premium.surface,
        flexDirection:'row',alignItems:'center',gap:8}}>
      <Text style={{...typography.action,flex:1,color:premium.forest}}>{selected??'Choose a tee box'}</Text>
      <Text accessible={false} style={{fontSize:20,color:premium.forest}}>{expanded?'⌃':'⌄'}</Text>
    </Pressable>
  </>;
}

export function TeeBoxesLoading({showStart=false}:{showStart?:boolean}) {
  const [startedAt]=useState(Date.now);
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{
    const interval=setInterval(()=>setElapsed(Math.max(0,Math.floor((Date.now()-startedAt)/1000))),1000);
    return ()=>clearInterval(interval);
  },[startedAt]);
  return <View style={roundSetupStyle} testID="tee-boxes-loading">
    <Text style={{...typography.caption,fontWeight:'700',color:premium.forest}}>Tee box</Text>
    <View style={{minHeight:46,paddingHorizontal:11,paddingVertical:7,borderWidth:1,borderRadius:10,
      borderColor:'#A1B4A7',backgroundColor:'#F1F5EF',flexDirection:'row',alignItems:'center',gap:8}}>
      <ActivityIndicator accessible={false} color={premium.forest} size="small"/>
      <Text accessibilityLiveRegion="polite" style={{...typography.action,flex:1,color:premium.forest}}>Loading tee boxes…</Text>
      <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no"
        style={{fontSize:11,color:colors.muted,fontVariant:['tabular-nums']}}>{elapsed}s elapsed</Text>
    </View>
    <Text style={{...typography.caption,color:colors.muted}}>Tee boxes can take 5–10 seconds to load.</Text>
    {showStart&&<RoundStartButton/>}
  </View>;
}
