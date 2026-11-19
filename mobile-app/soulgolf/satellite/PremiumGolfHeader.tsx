import React from 'react';
import {Image,ImageBackground,Text,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {brandLogo,premiumImages} from '../canonical/src/theme/assets';
import {editorialFont} from '../canonical/src/components/ui';
import {golfPremium as p} from './premiumTheme';
// Reuses approved bundled decorative artwork. It is never a photo/map of the selected course.
export function PremiumGolfHeader({scenic=false}:{scenic?:boolean}){
 const brand=<View style={{flexDirection:'row',alignItems:'center',gap:10}}><View style={{backgroundColor:p.surface,borderColor:p.goldBorder,borderWidth:1,borderRadius:12,padding:5}}><Image source={brandLogo} accessibilityLabel="Soulanova official logo" resizeMode="contain" style={{width:scenic?32:25,height:scenic?32:25}}/></View><View style={{flex:1}}><Text style={{color:scenic?p.goldLight:p.goldText,backgroundColor:scenic?'rgba(5,27,20,0.78)':undefined,alignSelf:'flex-start',paddingHorizontal:scenic?5:0,borderRadius:4,fontSize:9,letterSpacing:2,fontWeight:'700'}}>SOULANOVA</Text><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={scenic?1.6:1.3} style={{fontFamily:editorialFont,color:scenic?'#FFFFFF':p.forest,fontSize:scenic?32:24,lineHeight:scenic?38:30}}>SoulGolf</Text></View><View accessible={false} style={{width:28,height:2,backgroundColor:scenic?p.goldLight:p.gold}}/></View>;
 if(!scenic)return <View testID="premium-golf-header" style={{minHeight:44,borderBottomWidth:1,borderBottomColor:p.goldBorder,paddingBottom:6}}>{brand}</View>;
 return <ImageBackground testID="premium-golf-scenic-header" source={premiumImages.fairway} accessibilityLabel="Decorative SoulGolf scenic header artwork" imageStyle={{borderRadius:20}} style={{minHeight:124,borderRadius:20,overflow:'hidden',backgroundColor:p.forest}}><LinearGradient colors={['rgba(8,31,25,0.06)','rgba(8,31,25,0.76)']} style={{minHeight:124,justifyContent:'flex-end',padding:16}}>{brand}</LinearGradient></ImageBackground>;
}
