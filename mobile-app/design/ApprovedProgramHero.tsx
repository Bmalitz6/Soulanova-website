import React from 'react';
import {Image,StyleSheet,Text,View,type ImageSourcePropType} from 'react-native';
import {displayFont} from './styles';
// Native portrait adaptation of owner-approved ee80147 photography/copy/card surfaces.
export function ApprovedProgramHero({image,imageLabel,eyebrow,title,description,compact=false}:{image:ImageSourcePropType;imageLabel:string;eyebrow:string;title:string;description:string;compact?:boolean}){
 return <View testID="approved-program-photo-hero" style={[s.card,compact&&s.compactCard]}><Image source={image} accessibilityLabel={imageLabel} style={[s.photo,compact&&s.compactPhoto]} resizeMode="cover"/><View style={[s.copy,compact&&s.compactCopy]}><Text style={s.eyebrow}>{eyebrow}</Text><Text accessibilityRole="header" style={[s.title,compact&&s.compactTitle]}>{title}</Text><Text style={[s.description,compact&&s.compactDescription]}>{description}</Text></View></View>;
}
const s=StyleSheet.create({card:{backgroundColor:'#EEE9DD',borderRadius:24,overflow:'hidden',marginBottom:18},compactCard:{borderRadius:18,marginBottom:8},photo:{width:'100%',height:195},compactPhoto:{height:112},copy:{padding:22,gap:10},compactCopy:{paddingHorizontal:14,paddingVertical:12,gap:4},eyebrow:{fontSize:10,lineHeight:15,letterSpacing:1.4,fontWeight:'700',color:'#456056'},title:{fontFamily:displayFont,fontSize:30,lineHeight:35,color:'#153F35'},compactTitle:{fontSize:23,lineHeight:28},description:{fontSize:14,lineHeight:22,color:'#456056'},compactDescription:{fontSize:12,lineHeight:17}});
