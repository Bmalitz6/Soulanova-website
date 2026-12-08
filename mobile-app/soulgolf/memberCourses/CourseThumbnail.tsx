import React,{useEffect,useState} from 'react';
import {useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {fairwayMapperCourseThumbnailLayout,fairwayMapperMemberGeometryLayout} from '../fairwaymapper/layout';
import type {FairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import {CourseThumbnail as GeometryCourseThumbnail} from '../courseExplorer/courseExplorer';
import {directoryCourseGeometry} from '../courseExplorer/adapters';
import {PremiumCourseThumbnail} from '../satellite/PremiumCourseThumbnail';
import {FairwayMapperCourseOverviewThumbnail} from '../satellite/FairwayMapperCourseOverviewThumbnail';

// The Session 4 geometry renderer receives only the same course's explicit OSM
// hole paths. It shows its labeled MAP UNAVAILABLE fallback when none exist.
export function CourseThumbnail({course,active,ownerLayoutsAllowed=false,loadGeometry}:{course:DiscoveryCourse;active:boolean;ownerLayoutsAllowed?:boolean;loadGeometry?:(course:DiscoveryCourse)=>Promise<FairwayMapperThumbnail|null>}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(68,Math.min(90,Math.round(screenWidth*.22)));
  const height=Math.round(width*1.3);
  // Normal course cards may show reviewed, attributed FairwayMapper artwork;
  // this is independent of the owner-only detailed-map/diagnostic capability.
  const layout=fairwayMapperCourseThumbnailLayout(course);
  const identity=`${course.source}:${course.key}:${course.name}:${course.city}:${course.state}:${course.countryCode??course.course?.countryCode??''}`;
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
  const mapped=directoryCourseGeometry(course,layout);
  const candidate=mapped&&Array.isArray(mapped.holes)?mapped:{...(course.course&&typeof course.course==='object'?course.course:{}),id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,holes:Array.isArray(course.course?.holes)?course.course.holes:[],tees:Array.isArray(course.course?.tees)?course.course.tees:[],source:course.source,demo:false};
  return <GeometryCourseThumbnail course={candidate} width={width} height={height}/>;
}
