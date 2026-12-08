import React,{useEffect,useState} from 'react';
import {Text,View,useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {fairwayMapperCourseThumbnailLayout,fairwayMapperMemberGeometryLayout,fairwayMapperSampleThumbnailLayout} from '../fairwaymapper/layout';
import type {FairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import {CourseThumbnail as GeometryCourseThumbnail} from '../courseExplorer/courseExplorer';
import {directoryCourseGeometry} from '../courseExplorer/adapters';
import {PremiumCourseThumbnail} from '../satellite/PremiumCourseThumbnail';
import {FairwayMapperCourseOverviewThumbnail} from '../satellite/FairwayMapperCourseOverviewThumbnail';
export function CourseThumbnail({course,active,ownerLayoutsAllowed=false,loadGeometry}:{course:DiscoveryCourse;active:boolean;ownerLayoutsAllowed?:boolean;loadGeometry?:(course:DiscoveryCourse)=>Promise<FairwayMapperThumbnail|null>}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(68,Math.min(90,Math.round(screenWidth*.22)));
  const height=Math.round(width*1.3);
  // Normal course cards may show reviewed, attributed FairwayMapper artwork;
  // this is independent of the owner-only detailed-map/diagnostic capability.
  const layout=fairwayMapperCourseThumbnailLayout(course);
  const identity=JSON.stringify([course.source,course.key,course.name,course.city,course.state,course.countryCode??course.course?.countryCode,course.course?.id,course.course?.osmRef]);
  const [remote,setRemote]=useState<{identity:string;value:FairwayMapperThumbnail}|null>(null);
  useEffect(()=>{let current=true;if(!active||!loadGeometry||(layout?.kind==='fairwaymapper-osm'&&layout.paths.has(1))){return()=>{current=false;};}
    void loadGeometry(course).then(value=>{if(current&&value)setRemote({identity,value});}).catch(()=>{});
    return()=>{current=false;};
  },[active,course,identity,layout,loadGeometry]);
  const geometry=remote?.identity===identity?remote.value:null;
  // Use the same FairwayMapper perspective renderer as the Hole List. The old
  // course illustrator drew only OSM centerlines at directory-card size, which
  // appeared as a gold sketch or a generic flag even though surface geometry
  // was already available. Hole 1 is the reviewed representative card image.
  if(layout?.kind==='fairwaymapper-osm'&&layout.paths.has(1))return <PremiumCourseThumbnail layout={layout} hole={1} width={width} height={height}/>;
  if(geometry?.scope==='course-overview')return <FairwayMapperCourseOverviewThumbnail courseId={course.course?.id??course.key} features={geometry.features} sourceSHA256={geometry.sourceSHA256} width={width} height={height}/>;
  if(geometry?.scope==='hole-one'){
    const remoteLayout=fairwayMapperMemberGeometryLayout(course,geometry,undefined,geometry.courseId);
    if(remoteLayout?.paths.has(1))return <PremiumCourseThumbnail layout={remoteLayout} hole={1} width={width} height={height}/>;
    const candidate=directoryCourseGeometry(course,layout)??{id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,holes:[],tees:[],source:course.source,demo:false};
    return <GeometryCourseThumbnail course={{...candidate,holes:[{number:1,features:[...geometry.features]}]}} width={width} height={height} holeNumber={1}/>;
  }
  const sample=fairwayMapperSampleThumbnailLayout();
  if(!sample)return <View accessibilityRole="image" accessibilityLabel="Course map unavailable" style={{width,height,alignItems:'center',justifyContent:'center'}}><Text>Map unavailable</Text></View>;
  return <View style={{width,height,overflow:'hidden',borderRadius:11}} accessible accessibilityRole="image"
    testID="sample-course-thumbnail" accessibilityLabel="Course map unavailable. Sample map artwork from FairwayMapper and OpenStreetMap contributors.">
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <PremiumCourseThumbnail layout={sample} hole={1} width={width} height={height}/>
    </View>
    <Text accessible={false} maxFontSizeMultiplier={1.2} style={{position:'absolute',bottom:3,right:3,fontSize:8,lineHeight:10,
      paddingHorizontal:3,borderRadius:2,color:'#FFF9E8',backgroundColor:'#153F35D9'}}>Sample map · © OSM</Text>
  </View>;
}
