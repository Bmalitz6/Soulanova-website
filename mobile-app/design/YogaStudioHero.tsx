import React,{useState} from 'react';
import {Image,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {colors,radii,typography} from './tokens';
import {displayFont} from './styles';
// Existing approved generic Yoga artwork. Only its person-free studio window is shown;
// this is not a portrait or identity claim about Miriam. Original pixels are unchanged.
export const YOGA_STUDIO_SOURCE=require('../assets/programs/yoga.jpg');
export const YOGA_STUDIO_CROP=Object.freeze({x:0,y:0,width:500,height:230,sourceWidth:1200,sourceHeight:750});
export function studioCropFrame(width:number,height:number){
 const c=YOGA_STUDIO_CROP,scale=Math.max(Math.max(1,width)/c.width,Math.max(1,height)/c.height);
 return{width:c.sourceWidth*scale,height:c.sourceHeight*scale,left:-c.x*scale,top:-c.y*scale};
}
export function YogaStudioHero({title,eyebrow,description}:{title:string;eyebrow:string;description:string}){
 const window=useWindowDimensions();
 const [bounds,setBounds]=useState({width:Math.max(1,window.width-32),height:280});
 const imageFrame=studioCropFrame(bounds.width,bounds.height);
 const scale=imageFrame.width/YOGA_STUDIO_CROP.sourceWidth;
 return <View testID="program-hero" onLayout={event=>{const {width,height}=event.nativeEvent.layout;if(width>0&&height>0&&(width!==bounds.width||height!==bounds.height))setBounds({width,height});}} style={s.hero}>
  <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
   <View testID="yoga-studio-crop" style={[s.crop,{width:YOGA_STUDIO_CROP.width*scale,height:YOGA_STUDIO_CROP.height*scale}]}>
    <Image testID="yoga-studio-source" source={YOGA_STUDIO_SOURCE} resizeMode="stretch" style={[s.photo,imageFrame]}/>
   </View>
   <View style={s.warmLight}/>
  </View>
  <LinearGradient colors={['rgba(10,28,23,0.16)','rgba(10,28,23,0.72)','rgba(10,28,23,0.94)']} locations={[0,0.38,1]} style={s.shade}>
   <View style={s.topline}><View style={s.goldLine}/><Text style={s.eyebrow}>{eyebrow}</Text></View>
   <View style={s.copy}><Text accessibilityRole="header" style={s.title}>{title}</Text><Text style={s.description}>{description}</Text><View style={s.meta}><Text style={s.metaText}>36 WORKOUTS</Text><View style={s.dot}/><Text style={s.metaText}>3 LEVELS</Text></View></View>
  </LinearGradient>
 </View>;
}
const s=StyleSheet.create({
 hero:{borderRadius:radii.hero,overflow:'hidden',backgroundColor:'#B6A886',marginBottom:16},
 crop:{position:'absolute',left:0,top:0,overflow:'hidden'},photo:{position:'absolute'},warmLight:{...StyleSheet.absoluteFill,backgroundColor:'rgba(184,146,82,0.10)'},
 shade:{minHeight:270,padding:22,justifyContent:'space-between',gap:38},topline:{flexDirection:'row',alignItems:'center',gap:8,alignSelf:'flex-start',paddingHorizontal:10,paddingVertical:7,borderRadius:12,backgroundColor:'rgba(7,27,22,0.68)'},goldLine:{width:19,height:1,backgroundColor:'#E2C99A'},
 eyebrow:{fontSize:9,lineHeight:15,letterSpacing:1.3,fontWeight:'700',color:'#F2EADC',flex:1},
 copy:{gap:13},title:{fontFamily:displayFont,fontSize:31,lineHeight:37,fontWeight:'500',color:'#FFFFFF',maxWidth:290},
 description:{...typography.body,color:'#EDF1E8',maxWidth:290},meta:{flexDirection:'row',alignItems:'center',gap:9,flexWrap:'wrap'},metaText:{fontSize:9,lineHeight:14,letterSpacing:1.2,fontWeight:'700',color:'#E6D1A7'},dot:{width:3,height:3,borderRadius:2,backgroundColor:colors.onDark},
});
