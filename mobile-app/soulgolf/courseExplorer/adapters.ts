import type {Course} from './domain/types';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {HoleMapData, MapFeature} from './domain/holeGeometry';
import {validMapFeature} from './domain/holeGeometry';

type PublicLayout={kind:string;sourceURL:string;attribution:string;fetchedAt?:string;directoryKey?:string;paths:ReadonlyMap<number,readonly {latitude:number;longitude:number}[]>};
const OSM_SOURCE='FairwayMapper / © OpenStreetMap contributors';

function pathFeature(hole:number,path:readonly {latitude:number;longitude:number}[]):MapFeature|null{
  if(!Number.isInteger(hole)||hole<1||hole>36||path.length<2||path.length>1200||path.some(point=>!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)))return null;
  return{type:'Feature',geometry:{type:'LineString',coordinates:path.map(point=>[point.longitude,point.latitude])},properties:{kind:'hole',hole,source:OSM_SOURCE,license:'ODbL-1.0',assignment:'explicit'}};
}

/** Add only the exact numbered OSM playing paths; nearby surfaces remain unassigned context. */
export function directoryCourseGeometry(discovery:DiscoveryCourse,layout:PublicLayout|null):Course|null{
  const course=discovery.course??(layout?.kind==='fairwaymapper-osm'&&layout.directoryKey===discovery.key?{
    id:discovery.key,name:discovery.name,city:discovery.city,state:discovery.state,
    holes:[],tees:[],source:discovery.source,demo:false,
  }:undefined);
  if(!course)return null;
  if(!layout||layout.kind!=='fairwaymapper-osm'||layout.directoryKey!==discovery.key||!/openstreetmap|fairwaymapper/i.test(layout.sourceURL))return course;
  // Nearby directory matches can contain a verified course identity and mapped
  // FairwayMapper paths while the scorecard provider has not supplied hole
  // records. Create geometry-only rows for explicit source hole numbers so the
  // shared course illustrator can draw the actual mapped perspective. These
  // rows intentionally contain no tee, par, rating, slope, or yardage facts.
  const existing=new Map(course.holes.map(hole=>[hole.number,hole]));
  const numbers=new Set([...existing.keys(),...layout.paths.keys()]);
  const holes=[...numbers].sort((a,b)=>a-b).map(number=>{
    const hole=existing.get(number)??{number,features:[]};
    const feature=pathFeature(hole.number,layout.paths.get(hole.number)??[]);
    // Refresh only the adapter-owned path for this exact hole. Do not discard
    // existing polygons, tee surfaces, markers, or richer verified geometry.
    const retained=hole.features.filter(row=>{const mapped=row as MapFeature;return !(mapped.properties.source===OSM_SOURCE&&mapped.properties.kind==='hole'&&mapped.properties.assignment==='explicit'&&mapped.properties.hole===hole.number&&mapped.geometry.type==='LineString');});
    return feature?{...hole,features:[...retained,feature]}:hole;
  });
  return{...course,holes};
}

export function directoryHoleMap(courseId:string,layout:PublicLayout|null,hole:number,course?:Course|null,directoryKey?:string):HoleMapData|null{
  if(!Number.isInteger(hole)||hole<1||hole>36||(course&&course.id!==courseId)||!layout||layout.kind!=='fairwaymapper-osm'||!directoryKey||layout.directoryKey!==directoryKey||!/openstreetmap|fairwaymapper/i.test(layout.sourceURL))return null;
  const associated=course?.id===courseId&&Array.isArray(course.holes)?course.holes.find(row=>row.number===hole)?.features.filter((row):row is MapFeature=>{
    const properties=(row as MapFeature).properties;
    return properties.hole===hole&&properties.assignment==='explicit'&&properties.source===OSM_SOURCE&&properties.license==='ODbL-1.0'&&validMapFeature(row as MapFeature);
  })??[]:[];
  const fromLayout=pathFeature(hole,layout.paths.get(hole)??[]);
  const feature=fromLayout&&!associated.some(row=>row.geometry.type===fromLayout.geometry.type&&row.properties.kind==='hole')?fromLayout:null;
  const features=[...associated,...(feature?[feature]:[])];
  if(!features.length)return null;
  if(!layout.fetchedAt)return null;
  const fetchedAt=Date.parse(layout.fetchedAt);
  if(!Number.isFinite(fetchedAt))return null;
  const sources=[...new Set(features.map(row=>row.properties.source))],licenses=[...new Set(features.map(row=>row.properties.license))];
  return{courseId,hole,features,source:sources.join(' / '),attribution:layout?.attribution??sources.join(' · '),license:licenses.length===1?licenses[0]:'ODbL-1.0',fetchedAt,demo:false};
}
