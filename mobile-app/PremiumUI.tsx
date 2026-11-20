import React from 'react';
import {ImageBackground, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import type {ImageSourcePropType} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {Ionicons} from '@expo/vector-icons';

export const PREMIUM = {
  emerald: '#0F5145',
  emeraldDeep: '#103D35',
  ink: '#1D3A32',
  muted: '#708178',
  cream: '#FAF7EF',
  paper: '#FFFDF8',
  soft: '#E9F0E9',
  line: '#E1E7DC',
  gold: '#C5A363',
  goldPale: '#F2E9D5',
  white: '#FFFFFF',
} as const;

export function PremiumHeader({onBack, backLabel='Back'}:{onBack?:()=>void;backLabel?:string}) {
  return <View style={headerStyles.row}>
    {onBack ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={headerStyles.back} hitSlop={8}>
      <Ionicons name="arrow-back" size={19} color={PREMIUM.emerald}/><Text style={headerStyles.backText}>{backLabel}</Text>
    </TouchableOpacity> : <View style={headerStyles.backSpacer}/>}
    <View style={headerStyles.brandBlock}>
      <Text style={headerStyles.brand}>SOULANOVA</Text>
      <Text style={headerStyles.tagline}>Soulanova. It’s good for the soul.</Text>
    </View>
    <View style={headerStyles.backSpacer}/>
  </View>;
}

export function PremiumHero({source,title,eyebrow,subtitle,height=224}:{source:ImageSourcePropType;title:string;eyebrow?:string;subtitle?:string;height?:number}) {
  return <View style={heroStyles.shell}>
    <ImageBackground source={source} resizeMode="cover" style={[heroStyles.image,{height}]} imageStyle={heroStyles.rounded}>
      <View pointerEvents="none" style={heroStyles.imageShade}/>
    </ImageBackground>
    <Svg pointerEvents="none" width="100%" height={29} viewBox="0 0 400 30" preserveAspectRatio="none" style={[heroStyles.wave,{top:height-29}]}>
      <Path d="M0 11 C68 32 137 2 210 11 C284 20 336 31 400 7 L400 30 L0 30 Z" fill={PREMIUM.cream}/>
      <Path d="M0 10 C68 31 137 1 210 10 C284 19 336 30 400 6" fill="none" stroke={PREMIUM.gold} strokeWidth="1.25" opacity="0.86"/>
    </Svg>
    <View style={heroStyles.copy}>
      {!!eyebrow&&<Text style={heroStyles.eyebrow}>{eyebrow}</Text>}
      <Text accessibilityRole="header" style={heroStyles.title}>{title}</Text>
      {!!subtitle&&<Text style={heroStyles.subtitle}>{subtitle}</Text>}
    </View>
  </View>;
}

export function PremiumButton({label,onPress,icon,secondary=false,disabled=false,accessibilityLabel}:{label:string;onPress:()=>void;icon?:React.ComponentProps<typeof Ionicons>['name'];secondary?:boolean;disabled?:boolean;accessibilityLabel?:string}) {
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} activeOpacity={0.86} style={[buttonStyles.button,secondary&&buttonStyles.secondary,disabled&&buttonStyles.disabled]}>
    {!!icon&&<Ionicons name={icon} size={18} color={secondary?PREMIUM.emerald:PREMIUM.paper}/>}
    <Text style={[buttonStyles.text,secondary&&buttonStyles.secondaryText]}>{label}</Text>
  </TouchableOpacity>;
}

export const premiumCard = {backgroundColor:PREMIUM.paper,borderRadius:22,borderWidth:1,borderColor:PREMIUM.line,shadowColor:PREMIUM.emeraldDeep,shadowOpacity:0.06,shadowRadius:14,elevation:2} as const;

export function PremiumIconBadge({icon,size=22}:{icon:React.ComponentProps<typeof Ionicons>['name'];size?:number}) {
  return <View style={iconStyles.badge}><Ionicons name={icon} size={size} color={PREMIUM.emerald}/></View>;
}

const headerStyles=StyleSheet.create({row:{minHeight:60,flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:15},back:{minWidth:76,minHeight:44,flexDirection:'row',alignItems:'center',gap:6},backSpacer:{width:76},backText:{fontSize:12,fontWeight:'700',color:PREMIUM.emerald},brandBlock:{alignItems:'center',flex:1},brand:{fontSize:12,fontWeight:'900',letterSpacing:2.4,color:PREMIUM.emerald},tagline:{fontSize:9,fontWeight:'500',letterSpacing:0.15,color:PREMIUM.muted,marginTop:3}});
const heroStyles=StyleSheet.create({shell:{width:'100%',marginBottom:18,position:'relative'},image:{width:'100%',justifyContent:'flex-end'},rounded:{borderTopLeftRadius:24,borderTopRightRadius:24},imageShade:{...StyleSheet.absoluteFill,backgroundColor:'rgba(23,49,40,0.035)'},copy:{backgroundColor:PREMIUM.cream,paddingHorizontal:20,paddingTop:4,paddingBottom:3},eyebrow:{color:PREMIUM.emerald,fontSize:10,fontWeight:'900',letterSpacing:2.6,marginBottom:7},title:{color:PREMIUM.emeraldDeep,fontFamily:'Georgia',fontSize:35,lineHeight:42,fontWeight:'700',letterSpacing:0.1},subtitle:{color:'#65766D',fontSize:16,lineHeight:23,marginTop:5,maxWidth:360},wave:{position:'absolute',left:0}});
const buttonStyles=StyleSheet.create({button:{minHeight:50,borderRadius:17,paddingHorizontal:18,backgroundColor:PREMIUM.emerald,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8,shadowColor:PREMIUM.emeraldDeep,shadowOpacity:0.12,shadowRadius:8,elevation:2},secondary:{backgroundColor:PREMIUM.paper,borderWidth:1,borderColor:PREMIUM.line,shadowOpacity:0},disabled:{opacity:0.45},text:{color:PREMIUM.paper,fontSize:14,fontWeight:'800',letterSpacing:0.2},secondaryText:{color:PREMIUM.emerald}});
const iconStyles=StyleSheet.create({badge:{width:54,height:54,borderRadius:18,backgroundColor:PREMIUM.soft,borderWidth:1,borderColor:'#D8E4D8',alignItems:'center',justifyContent:'center'}});
