import React from 'react';
import { Image, ImageBackground, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { brandLogo, premiumImages } from './canonical/src/theme/assets';
import { editorialFont } from './canonical/src/components/ui';
// Exact existing fictional/decorative Clubhouse photograph-style asset; never map data.
export function SoulGolfPhotographicHeader({expanded=false}:{expanded?:boolean}={}) {
  return <View style={{gap:4}}>
    <ImageBackground testID="soulgolf-photographic-header" source={premiumImages.hero} accessibilityLabel="Decorative country-club artwork" style={[styles.photo,expanded&&{minHeight:156}]} imageStyle={{borderRadius:16}}>
      <LinearGradient colors={['rgba(0,0,0,0)','rgba(0,0,0,0.82)']} locations={[0,1]} style={[styles.shade,expanded&&{minHeight:156,padding:16}]}>
        <View style={styles.brand}>
          <View style={styles.logoFrame}><Image source={brandLogo} accessibilityLabel="Soulanova official logo" resizeMode="contain" style={{width:28,height:28}}/></View>
          <View style={{flex:1,minWidth:0}}><Text style={styles.eyebrow}>THE SOULANOVA CLUBHOUSE</Text><Text accessibilityRole="header" style={[styles.title,expanded&&{fontSize:32,lineHeight:38}]}>SoulGolf</Text></View>
        </View>
      </LinearGradient>
    </ImageBackground>
  </View>;
}
const styles=StyleSheet.create({photo:{minHeight:60,borderRadius:16,overflow:'hidden',backgroundColor:'#445049'},shade:{minHeight:60,padding:10,justifyContent:'flex-end'},brand:{flexDirection:'row',gap:10,alignItems:'center'},logoFrame:{backgroundColor:'#FFFFFF',padding:4,borderRadius:9},eyebrow:{color:'#F4EDDB',fontSize:8,fontWeight:'700',letterSpacing:.8,textShadowColor:'#000000',textShadowRadius:3},title:{fontFamily:editorialFont,fontSize:22,lineHeight:26,color:'#FFFFFF',fontWeight:'500',textShadowColor:'#000000',textShadowRadius:3}});
