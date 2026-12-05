import React from 'react';
import {useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {fairwayMapperCourseThumbnailLayout} from '../fairwaymapper/layout';
import {CourseThumbnail as GeometryCourseThumbnail} from '../courseExplorer/courseExplorer';
import {directoryCourseGeometry} from '../courseExplorer/adapters';
import {PremiumCourseThumbnail} from '../satellite/PremiumCourseThumbnail';

// The Session 4 geometry renderer receives only the same course's explicit OSM
// hole paths. It shows its labeled MAP UNAVAILABLE fallback when none exist.
export function CourseThumbnail({course}:{course:DiscoveryCourse;active:boolean;ownerLayoutsAllowed?:boolean}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(84,Math.min(112,screenWidth*.27)),height=82;
  // Normal course cards may show reviewed, attributed FairwayMapper artwork;
  // this is independent of the owner-only detailed-map/diagnostic capability.
  const layout=fairwayMapperCourseThumbnailLayout(course);
  // Use the same FairwayMapper perspective renderer as the Hole List. The old
  // course illustrator drew only OSM centerlines at directory-card size, which
  // appeared as a gold sketch or a generic flag even though surface geometry
  // was already available. Hole 1 is the reviewed representative card image.
  if(layout?.kind==='fairwaymapper-osm'&&layout.paths.has(1))return <PremiumCourseThumbnail layout={layout} hole={1} width={width} height={height}/>;
  const mapped=directoryCourseGeometry(course,layout);
  const candidate=mapped&&Array.isArray(mapped.holes)?mapped:{...(course.course&&typeof course.course==='object'?course.course:{}),id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,holes:Array.isArray(course.course?.holes)?course.course.holes:[],tees:Array.isArray(course.course?.tees)?course.course.tees:[],source:course.source,demo:false};
  return <GeometryCourseThumbnail course={candidate} width={width} height={height}/>;
}
