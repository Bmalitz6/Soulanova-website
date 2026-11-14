import React from 'react';
import { Image, ImageBackground, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { brandLogo, premiumImages } from './canonical/src/theme/assets';
import { editorialFont } from './canonical/src/components/ui';
// Exact existing fictional/decorative Clubhouse photograph-style asset; never map data.
export function SoulGolfPhotographicHeader() {
  return <View style={{gap:4}}>
    <ImageBackground testID="soulgolf-photographic-header" source={premiumImages.hero} accessibilityLabel="Decorative country-club artwork" style={styles.photo} imageStyle={{borderRadius:16}}>
      <LinearGradient colors={['rgba(0,0,0,0)','rgba(0,0,0,0.82)']} locations={[0,1]} style={styles.shade}>
        <View style={styles.brand}>
          <View style={styles.logoFrame}><Image source={brandLogo} accessibilityLabel="Soulanova official logo" resizeMode="contain" style={{width:38,height:38}}/></View>
          <View style={{flex:1,minWidth:0}}><Text style={styles.eyebrow}>BY SOULANOVA · PRIVATE BETA</Text><Text accessibilityRole="header" style={styles.title}>SoulGolf</Text></View>
        </View>
      </LinearGradient>
    </ImageBackground>
    <Text style={{fontSize:10,lineHeight:14,color:'#52685D'}}>Decorative Clubhouse artwork · not a course aerial</Text>
  </View>;
}
const styles=StyleSheet.create({photo:{minHeight:132,borderRadius:16,overflow:'hidden',backgroundColor:'#445049'},shade:{minHeight:132,padding:14,justifyContent:'flex-end'},brand:{flexDirection:'row',gap:10,alignItems:'center'},logoFrame:{backgroundColor:'#FFFFFF',padding:4,borderRadius:9},eyebrow:{color:'#F4EDDB',fontSize:9,fontWeight:'700',letterSpacing:.8,textShadowColor:'#000000',textShadowRadius:3},title:{fontFamily:editorialFont,fontSize:30,lineHeight:36,color:'#FFFFFF',fontWeight:'500',textShadowColor:'#000000',textShadowRadius:3}});
