import React from 'react';
import {useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {fairwayMapperLayout} from '../fairwaymapper/layout';
import {CourseThumbnail as GeometryCourseThumbnail} from '../courseExplorer/courseExplorer';
import {directoryCourseGeometry} from '../courseExplorer/adapters';

// The Session 4 geometry renderer receives only the same course's explicit OSM
// hole paths. It shows its labeled MAP UNAVAILABLE fallback when none exist.
export function CourseThumbnail({course,ownerLayoutsAllowed=false}:{course:DiscoveryCourse;active:boolean;ownerLayoutsAllowed?:boolean}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(84,Math.min(112,screenWidth*.27)),height=82;
  const layout=fairwayMapperLayout(course,ownerLayoutsAllowed);
  const mapped=directoryCourseGeometry(course,layout);
  const candidate=mapped&&Array.isArray(mapped.holes)?mapped:{...(course.course&&typeof course.course==='object'?course.course:{}),id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,holes:Array.isArray(course.course?.holes)?course.course.holes:[],tees:Array.isArray(course.course?.tees)?course.course.tees:[],source:course.source,demo:false};
  return <GeometryCourseThumbnail course={candidate} width={width} height={height}/>;
}
