import React from 'react';
import {Image,Text,View,useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {premiumImages} from '../canonical/src/theme/assets';
import {fairwayMapperLayout} from '../fairwaymapper/layout';
import {PremiumCourseThumbnail} from '../satellite/PremiumCourseThumbnail';
export function decorativeCourseCrop(key:string){let n=0;for(const c of key)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;return {scale:1.08+(n%4)*.05,translateX:(n%7-3)*2};}
const artwork=[premiumImages.fairway,premiumImages.tee,premiumImages.hero];
export function decorativeCourseArtwork(key:string){let value=0;for(const c of key)value=(Math.imul(value,31)+c.charCodeAt(0))>>>0;return artwork[value%artwork.length];}
// No Google thumbnail map or tile/snapshot extraction. Existing authorized artwork remains explicitly decorative.
export function CourseThumbnail({course,ownerLayoutsAllowed=false}:{course:DiscoveryCourse;active:boolean;ownerLayoutsAllowed?:boolean}){
 const {width:screenWidth}=useWindowDimensions(),width=Math.max(84,Math.min(112,screenWidth*.27)),height=82;
 const layout=fairwayMapperLayout(course,ownerLayoutsAllowed),crop=decorativeCourseCrop(course.key);
 return <View pointerEvents="none" style={{width,height,borderRadius:12,borderWidth:1.2,borderColor:'#AD8D4D',overflow:'hidden'}}>{layout?<PremiumCourseThumbnail layout={layout} hole={layout.holeNumbers[0]} width={width} height={height}/>:<Image source={decorativeCourseArtwork(course.key)} accessibilityLabel="Scenic artwork; not a photograph of this course" style={{width,height,transform:[{scale:crop.scale},{translateX:crop.translateX}]}}/>}{!layout&&<Text style={{position:'absolute',bottom:0,left:0,right:0,fontSize:9,lineHeight:12,textAlign:'center',color:'white',backgroundColor:'#143c33e8'}}>Scenic artwork</Text>}</View>;
}
