import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Modal, Pressable, ScrollView, Text, View, useWindowDimensions} from 'react-native';
import {colors, typography} from '../../design/tokens';
import {golfPremium as premium} from './premiumTheme';

export const roundSetupStyle = {
  backgroundColor:premium.surface,borderWidth:1,borderColor:premium.goldBorder,
  borderRadius:16,padding:12,gap:7,
};
export const compactRoundControlsStyle = {
  flexDirection:'row',alignItems:'stretch',gap:8,
} as const;

export function TeeBoxInstruction() {
  return <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>
    Select a tee box before starting your round.
  </Text>;
}

export function RoundStartButton({onPress, label='Start Round', accessibilityLabel=label, testID, compact=false}:{
  onPress?:()=>void;label?:string;accessibilityLabel?:string;testID?:string;compact?:boolean;
}) {
  const disabled=!onPress;
  const ink=disabled?colors.muted:premium.surface;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({
      minHeight:compact?44:54,paddingHorizontal:compact?12:38,paddingVertical:compact?6:10,
      justifyContent:'center',alignItems:'center',
      borderRadius:12,borderWidth:1,borderColor:disabled?'#D2DDD1':premium.gold,
      backgroundColor:disabled?'#E4EBE4':premium.forest,
      boxShadow:disabled?undefined:premium.shadow,opacity:pressed ? .85 : 1,
    })}>
    <Text style={{...typography.action,fontSize:compact?14:18,fontWeight:'800',textAlign:'center',color:ink}}>{label}</Text>
    {!compact&&<Text accessible={false} style={{position:'absolute',right:14,fontSize:21,color:ink}}>→</Text>}
  </Pressable>;
}

export function TeeBoxPicker({selected,expanded,onPress,children}:{
  selected?:string;expanded:boolean;onPress:()=>void;children?:React.ReactNode;
}) {
  const control=useRef<React.ComponentRef<typeof Pressable>>(null);
  const [anchor,setAnchor]=useState<{x:number;y:number;width:number;height:number}>();
  const {width,height}=useWindowDimensions();
  const compact=children!=null;
  const open=()=>{
    if(compact&&!expanded)control.current?.measureInWindow?.((x,y,width,height)=>{
      if(width>0&&height>0)setAnchor({x,y,width,height});
    });
    onPress();
  };
  const menuWidth=Math.min(Math.max(196,anchor?.width??0),width-24);
  const roomAbove=(anchor?.y??0)-18;
  const roomBelow=height-((anchor?.y??0)+(anchor?.height??0))-18;
  const above=roomAbove>=Math.min(220,roomBelow);
  const menuHeight=Math.min(300,anchor?Math.max(44,above?roomAbove:roomBelow):height-48);
  return <>
    {!compact&&<Text style={{...typography.caption,fontWeight:'700',color:premium.forest}}>Tee box</Text>}
    <Pressable ref={control} accessibilityRole="button" accessibilityLabel={selected?`Choose tee, current tee ${selected}`:'Choose a tee box'}
      accessibilityState={{expanded}} onPress={open}
      style={{minHeight:compact?44:46,paddingHorizontal:11,paddingVertical:7,borderRadius:10,borderWidth:1,
        borderColor:premium.forest,backgroundColor:selected?'#F1F7F1':premium.surface,
        flexDirection:'row',alignItems:'center',gap:8}}>
      <Text style={{...typography.action,fontSize:compact?14:typography.action.fontSize,flex:1,color:premium.forest}}>{selected??(compact?'Choose tee':'Choose a tee box')}</Text>
      <Text accessible={false} style={{fontSize:20,color:premium.forest}}>{expanded?'⌃':'⌄'}</Text>
    </Pressable>
    {compact&&<Modal visible={expanded} transparent animationType="none" onRequestClose={onPress}>
      <View style={{flex:1,justifyContent:'center',alignItems:'center'}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close tee picker" onPress={onPress}
          style={{position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:'#081F2519'}}/>
        <View accessibilityViewIsModal onAccessibilityEscape={onPress} style={{
          width:menuWidth,backgroundColor:premium.surface,borderRadius:12,borderWidth:1,
          borderColor:premium.gold,padding:6,boxShadow:premium.shadow,
          ...(anchor&&{position:'absolute',left:Math.max(12,Math.min(anchor.x,width-menuWidth-12)),
            ...(above?{bottom:height-anchor.y+5}:{top:anchor.y+anchor.height+5})}),
        }}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:menuHeight}}
            contentContainerStyle={{gap:4}}>{children}</ScrollView>
        </View>
      </View>
    </Modal>}
  </>;
}

export function TeeBoxesLoading({showStart=false,compact=false}:{showStart?:boolean;compact?:boolean}) {
  const [startedAt]=useState(Date.now);
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{
    if(compact)return;
    const interval=setInterval(()=>setElapsed(Math.max(0,Math.floor((Date.now()-startedAt)/1000))),1000);
    return ()=>clearInterval(interval);
  },[compact,startedAt]);
  if(compact)return <View style={compactRoundControlsStyle} testID="tee-boxes-loading">
    <View style={{flex:1,flexDirection:'row',alignItems:'center',gap:6}}>
      <ActivityIndicator accessible={false} color={premium.forest} size="small"/>
      <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:premium.forest}}>Loading tees…</Text>
    </View>
    {showStart&&<RoundStartButton compact label="Start round" accessibilityLabel="Start Round"/>}
  </View>;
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
