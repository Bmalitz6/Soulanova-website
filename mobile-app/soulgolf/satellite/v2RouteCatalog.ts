import catalogData from './data/v2RouteCatalog.json';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {identityName} from '../canonical/src/data/courseIdentity';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import {publicCourseId} from '../canonical/src/data/openGolf';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {MapPoint} from './model';
import {planHoleFlyover} from './holeFlyover';

type RouteCatalog={schema:string;license:string;attribution:string;sourceURL:string;courses:{
 publicCourseId:string;directoryName:string;city:string;state:string;sourceSHA256:string;
 facilityReference?:string;physicalHoles:number;holes:{number:number;osmRoute:string;sourceSHA256:string;coordinates:[number,number][]}[];
}[]};
const catalog:RouteCatalog=catalogData;

// This is an attributed public-geometry cache. Any course with a verified
// playing line from the ordinary geometry services can also use the flyover.
const layouts=new Map<string,OwnerExportLayout|null>();

export function v2CatalogLayout(courseId:string):OwnerExportLayout|null{
  if(!publicCourseId.test(courseId)||catalog.schema!=='soulgolf-v2-osm-playing-routes-v1'||catalog.license!=='ODbL-1.0')return null;
  const id=courseId.toLowerCase();
  if(layouts.has(id))return layouts.get(id)??null;
  const matches=catalog.courses.filter(course=>course.publicCourseId===id);
  const course=matches.length===1?matches[0]:undefined;
  if(!course||course.holes.length!==course.physicalHoles||!/^[a-f0-9]{64}$/.test(course.sourceSHA256))return null;
  const paths=new Map<number,readonly MapPoint[]>();
  for(const [index,hole] of course.holes.entries()){
    const path=hole.coordinates.map(([longitude,latitude])=>({longitude,latitude}));
    if(hole.number!==index+1||!/^way\/\d+$/.test(hole.osmRoute)||!planHoleFlyover(path)||
      !/^[a-f0-9]{64}$/.test(hole.sourceSHA256))return null;
    paths.set(hole.number,path);
  }
  const layout:OwnerExportLayout={kind:'opengolf-osm',sourceHash:course.sourceSHA256,
    sourceURL:course.facilityReference?'https://www.openstreetmap.org/'+course.facilityReference:catalog.sourceURL,
    attribution:catalog.attribution,holeNumbers:[...paths.keys()],paths};
  layouts.set(id,layout);
  return layout;
}

export function v2CatalogLayoutForCourse(course:DiscoveryCourse):OwnerExportLayout|null{
  const id=course.key.startsWith('course:')?course.key.slice(7).toLowerCase():'';
  if(course.source!=='course-api'||course.course?.demo||!publicCourseId.test(id)||
    course.course&&(String(course.course.id).toLowerCase()!==id||!course.course.source.startsWith('OpenGolfAPI / ')))return null;
  const candidate=catalog.courses.find(row=>row.publicCourseId===id);
  if(!candidate||identityName(candidate.directoryName)!==identityName(course.name)||
    identityName(candidate.city)!==identityName(course.city)||normalizeUSStateCode(candidate.state)!==normalizeUSStateCode(course.state))return null;
  const layout=v2CatalogLayout(id);
  return layout?{...layout,directoryKey:course.key}:null;
}

export function v2CatalogHoleLayouts(courseId:string):ReadonlyMap<number,OwnerExportLayout>|null{
  const layout=v2CatalogLayout(courseId);
  if(!layout)return null;
  return new Map([...layout.paths].map(([hole,path])=>[hole,{...layout,holeNumbers:[hole],paths:new Map([[hole,path]])}]));
}
