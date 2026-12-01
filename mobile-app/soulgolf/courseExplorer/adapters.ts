import type {Course} from './domain/types';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {HoleMapData, MapFeature} from './domain/holeGeometry';

type PublicLayout={kind:string;sourceURL:string;attribution:string;fetchedAt?:string;paths:ReadonlyMap<number,readonly {latitude:number;longitude:number}[]>};
const OSM_SOURCE='FairwayMapper / © OpenStreetMap contributors';

function pathFeature(hole:number,path:readonly {latitude:number;longitude:number}[]):MapFeature|null{
  if(!Number.isInteger(hole)||hole<1||hole>36||path.length<2||path.length>1200||path.some(point=>!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)))return null;
  return{type:'Feature',geometry:{type:'LineString',coordinates:path.map(point=>[point.longitude,point.latitude])},properties:{kind:'hole',hole,source:OSM_SOURCE,license:'ODbL-1.0',assignment:'explicit'}};
}

/** Add only the exact numbered OSM playing paths; nearby surfaces remain unassigned context. */
export function directoryCourseGeometry(discovery:DiscoveryCourse,layout:PublicLayout|null):Course|null{
  const course=discovery.course;
  if(!course)return null;
  if(!layout||layout.kind!=='fairwaymapper-osm'||!/openstreetmap|fairwaymapper/i.test(layout.sourceURL))return course;
  const holes=course.holes.map(hole=>{
    const feature=pathFeature(hole.number,layout.paths.get(hole.number)??[]);
    return feature?{...hole,features:[...hole.features.filter(row=>row.properties.source!==OSM_SOURCE),feature]}:hole;
  });
  return{...course,holes};
}

export function directoryHoleMap(courseId:string,layout:PublicLayout|null,hole:number):HoleMapData|null{
  if(!layout||layout.kind!=='fairwaymapper-osm'||!/openstreetmap|fairwaymapper/i.test(layout.sourceURL))return null;
  const feature=pathFeature(hole,layout.paths.get(hole)??[]);
  const fetchedAt=Date.parse(layout.fetchedAt??'');
  if(!feature||!Number.isFinite(fetchedAt))return null;
  return{courseId,hole,features:[feature],source:OSM_SOURCE,attribution:layout.attribution,license:'ODbL-1.0',fetchedAt,demo:false};
}
