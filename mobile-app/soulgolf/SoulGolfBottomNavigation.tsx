import React from 'react';
import {Pressable,Text,View} from 'react-native';
import {GolfIcon} from './canonical/src/components/GolfGraphics';
import {palette as colors} from './canonical/src/theme/tokens';
import type {GolfView} from './navigation';
// Original b5bfe35 App.tsx bottom-navigation presentation, bound to private host routes.
export function SoulGolfBottomNavigation({view,busy,onNavigate}:{view:GolfView;busy:boolean;onNavigate:(view:'home'|'courses'|'rounds'|'stats')=>void}){
 const tabs=[{view:'home',label:'Home',icon:'green'},{view:'courses',label:'Courses',icon:'flag'},{view:'rounds',label:'Rounds',icon:'score'},{view:'stats',label:'Stats',icon:'chart'}] as const;
 return<View testID="bottom-navigation" accessibilityRole="tablist" accessibilityLabel="SoulGolf" style={{flexDirection:'row',borderTopWidth:1,borderColor:colors.line,backgroundColor:'#FFFEF8',paddingTop:3,paddingBottom:3}}>{tabs.map(item=>{const active=item.view===view||(item.view==='home'&&['bag','tee-times'].includes(view))||(item.view==='courses'&&['nearby','gps','course'].includes(view));return<Pressable key={item.label} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{selected:active,disabled:busy}} disabled={busy} onPress={()=>{if(!busy)onNavigate(item.view);}} style={{flex:1,minHeight:49,alignItems:'center',justifyContent:'center',gap:2,borderTopWidth:2,borderTopColor:active?colors.gold:'transparent'}}><GolfIcon kind={item.icon} size={20} color={active?colors.forest:colors.muted}/><Text style={{fontSize:11,color:active?colors.forest:colors.muted,fontWeight:active?'700':'500'}}>{item.label}</Text></Pressable>;})}</View>;
}
