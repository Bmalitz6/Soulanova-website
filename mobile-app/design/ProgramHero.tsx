import React from 'react';
import {StyleSheet,Text,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Ionicons} from '@expo/vector-icons';
import {colors,radii,spacing,typography} from './tokens';
import {displayFont} from './styles';
// Abstract brand treatment, never an instructor portrait or evidence of media availability.
export function ProgramHero({title,eyebrow,description,icon='flower-outline'}:{title:string;eyebrow:string;description:string;icon?:React.ComponentProps<typeof Ionicons>['name']}) {
 return <LinearGradient testID="program-hero" colors={[colors.forest,'#276351']} style={s.hero}>
  <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.art}>
   <View style={s.halo}/><Ionicons name={icon} size={86} color="#B9D2B8"/>
  </View>
  <Text style={s.eyebrow}>{eyebrow}</Text>
  <Text accessibilityRole="header" style={s.title}>{title}</Text>
  <View style={s.rule}/><Text style={s.description}>{description}</Text>
 </LinearGradient>;
}
export function StatusPill({label,icon='time-outline'}:{label:string;icon?:React.ComponentProps<typeof Ionicons>['name']}) {
 return <View style={s.pill}><Ionicons name={icon} size={15} color={colors.teal}/><Text style={s.pillText}>{label}</Text></View>;
}
const s=StyleSheet.create({
 hero:{borderRadius:radii.hero,padding:spacing.xxl,paddingTop:28,paddingBottom:26,overflow:'hidden',marginBottom:16},
 art:{position:'absolute',right:-18,top:12,opacity:.2,alignItems:'center',justifyContent:'center',width:138,height:138},
 halo:{position:'absolute',width:138,height:138,borderRadius:69,borderWidth:1,borderColor:'#CCE0C7'},
 eyebrow:{...typography.eyebrow,color:'#DAE7D7',marginBottom:14},
 title:{fontFamily:displayFont,fontSize:30,lineHeight:36,color:colors.onDark,fontWeight:'500',maxWidth:270},
 rule:{width:34,height:2,backgroundColor:'#D8BD85',marginTop:17,marginBottom:12},
 description:{...typography.body,color:'#E1ECDE',maxWidth:285},
 pill:{flexDirection:'row',alignItems:'center',gap:7,alignSelf:'flex-start',paddingHorizontal:12,paddingVertical:8,borderRadius:radii.pill,backgroundColor:colors.mist,marginBottom:16},
 pillText:{...typography.caption,color:colors.teal,fontWeight:'600',flexShrink:1},
});
