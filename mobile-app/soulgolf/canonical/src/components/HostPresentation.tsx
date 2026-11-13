// Presentation-only exports extracted from the pinned canonical components.
import React from 'react';
import {View,Text} from 'react-native';
import {colors,editorialFont,Note} from './ui';
import {radii} from '../theme/tokens';
const c=colors;
export function SectionHeading({title,detail}:{title:string;detail?:string}){return <View style={{gap:3}}><View style={{flexDirection:'row',alignItems:'center',gap:7}}><View style={{width:3,height:16,backgroundColor:colors.gold,borderRadius:2}}/><Text style={{fontFamily:editorialFont,fontSize:20,color:colors.forest,flex:1,minWidth:0}}>{title}</Text></View>{detail&&<Note>{detail}</Note>}</View>;}
export function StatusPanel({title,detail,tone='info'}:{title:string;detail:string;tone?:'info'|'error'|'success'}){return <View accessibilityRole={tone==='error'?'alert':undefined} style={{borderRadius:radii.card,borderWidth:1,borderColor:tone==='error'?'#8A3020':c.gold,backgroundColor:'#FFFEFA',padding:12,gap:5}}><Text style={{fontFamily:editorialFont,fontSize:18,color:tone==='error'?'#8A3020':c.forest}}>{title}</Text><Text style={{fontSize:13,lineHeight:19,color:c.muted}}>{detail}</Text></View>;}
