import React from 'react';
import {ImageBackground,Text} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import {LinearGradient} from 'expo-linear-gradient';
import {premiumImages} from '../canonical/src/theme/assets';
import {editorialFont} from '../canonical/src/components/ui';
import {golfPremium as p} from './premiumTheme';
// Brand ornament only, never geographic geometry or an extracted reference-image asset.
function Flourish(){return <Svg accessible={false} width={70} height={12} viewBox="0 0 140 24"><Path d="M 2 18 Q 40 0 78 13 Q 111 24 138 6 Q 111 30 73 20 Q 36 9 2 18 Z" fill={p.gold}/></Svg>;}
export function PremiumGolfHeader({scenic=false,courseName,navigation,compact=false,courseLocation}:{compact?:boolean;scenic?:boolean;courseName?:string;navigation?:React.ReactNode;courseLocation?:string}){
 if(!scenic)return <ImageBackground testID="premium-golf-header" source={premiumImages.fairway} accessibilityLabel="Decorative Soulanova golf masthead" style={{minHeight:compact?48:66,borderRadius:16,overflow:'hidden',backgroundColor:p.forest}}><LinearGradient colors={['rgba(8,40,28,0.25)','rgba(8,40,28,0.97)','rgba(8,40,28,0.97)','rgba(8,40,28,0.25)']} locations={[0,.25,.75,1]} start={{x:0,y:.5}} end={{x:1,y:.5}} style={{padding:compact?2:5,alignItems:'center'}}>{!compact&&<Flourish/>}<Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,fontSize:compact?15:19,letterSpacing:2,color:p.surface}}>SOULANOVA</Text><Text style={{fontFamily:editorialFont,fontSize:compact?15:17,color:p.goldLight}}>SoulGolf</Text></LinearGradient></ImageBackground>;
 if(compact&&courseName&&!navigation)return <ImageBackground testID="premium-golf-scenic-header"
  source={premiumImages.fairway} style={{borderRadius:16,overflow:'hidden',backgroundColor:p.forest}}>
  <LinearGradient colors={['rgba(8,31,25,0.18)','rgba(8,31,25,0.91)']}
   style={{minHeight:78,justifyContent:'flex-end',padding:10,gap:2}}>
   <Text accessibilityRole="header" style={{fontFamily:editorialFont,fontSize:22,color:p.surface}}>{courseName}</Text>
   {!!courseLocation&&<Text style={{fontSize:12,fontWeight:'600',color:p.surface}}>{courseLocation}</Text>}
  </LinearGradient>
 </ImageBackground>;
 return <ImageBackground testID="premium-golf-scenic-header" source={premiumImages.fairway} accessibilityLabel="Decorative SoulGolf scenic header artwork" imageStyle={{borderRadius:20}} style={{minHeight:compact?92:156,borderRadius:20,overflow:'hidden',backgroundColor:p.forest}}>
  <LinearGradient colors={['rgba(251,248,240,0.97)','rgba(251,248,240,0.80)','rgba(251,248,240,0)']} locations={[0,.65,1]} style={{alignItems:'center',paddingTop:2,paddingBottom:compact?3:12}}><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} maxFontSizeMultiplier={1.4} style={{fontFamily:editorialFont,fontSize:compact?22:34,fontStyle:'italic',color:p.forest}}>SoulGolf</Text><Flourish/></LinearGradient>
  <LinearGradient colors={['rgba(8,31,25,0)','rgba(8,31,25,0.65)']} style={{minHeight:compact?48:86,justifyContent:'space-between',gap:compact?3:8,padding:compact?7:12,paddingBottom:compact?7:16}}>{navigation}{!!courseName&&<Text accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.8} maxFontSizeMultiplier={1.2} style={{fontFamily:editorialFont,fontSize:compact?17:23,lineHeight:compact?21:29,color:'#FFFFFF',textShadowColor:'#000000',textShadowRadius:3}}>{courseName}</Text>}</LinearGradient>
 </ImageBackground>;
}
