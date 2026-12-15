import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {FairwayMapperThumbnail} from './memberGeometry';
import {reviewedDirectoryBinding} from '../completeCourse/reviewedDirectory';
import {directoryDiscovery} from '../canonical/src/data/teeTimes/directory';
import {validatedLayoutContext} from '../satellite/layoutContext';
import type {LayoutContext} from '../satellite/layoutContext';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import type {MapPoint} from '../satellite/model';
import otterkill from './data/otterkill.json';
import stonyFord from './data/stony-ford.json';
const cache=new Map<string,OwnerExportLayout>();
// Actual subscribed Overpass response: OSM source paths/closed surfaces, never surveyed targets or imagery.
function buildFairwayMapperLayout(course:DiscoveryCourse):OwnerExportLayout|null{
 const binding=reviewedDirectoryBinding(course);if(!binding)return null;
 const raw=binding.publicId==='2FYFPX7Z'?otterkill:binding.publicId==='2XS4FGGP'?stonyFord:null;if(!raw)return null;
 // Geometry is cached by its reviewed FairwayMapper course, but the layout's
 // directoryKey binds it to one runtime result row. Rebind that lightweight
 // key on every lookup so a cached directory/booking row cannot poison a
 // later provider-backed row for the same exact OSM course identity.
 const cached=cache.get(raw.courseKey);if(cached)return{...cached,directoryKey:course.key};
 const paths=new Map<number,readonly MapPoint[]>(),facts=new Map<number,{par?:number;allocation?:number}>(),surfaces:LayoutContext[]=[];
 const bounds=binding.publicId==='2FYFPX7Z'?{south:41.43,north:41.49,west:-74.26,east:-74.19}:{south:41.44,north:41.51,west:-74.31,east:-74.24};
 for(const row of raw.features){const tags=row.tags as Record<string,string|undefined>,points=row.points.map(p=>({longitude:p[0],latitude:p[1]}));
 if(points.some(p=>!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||p.latitude<bounds.south||p.latitude>bounds.north||p.longitude<bounds.west||p.longitude>bounds.east))continue;
 if(tags.golf==='hole'){const n=Number(tags.ref);if(!Number.isInteger(n)||n<1||n>18||paths.has(n)||points.length<2)continue;paths.set(n,points);const par=Number(tags.par),allocation=Number(tags.handicap??tags['golf:stroke_index']);facts.set(n,{par:Number.isInteger(par)&&par>=3&&par<=6?par:undefined,allocation:Number.isInteger(allocation)&&allocation>=1&&allocation<=18?allocation:undefined});}
 else{const kind=tags.golf==='water'||tags.natural==='water'?'water_hazard':tags.golf;const rings=('rings'in row&&Array.isArray(row.rings)?row.rings:[row.points]).map(r=>r.map(p=>({longitude:p[0],latitude:p[1]})));const surface=validatedLayoutContext(row.type+'/'+row.id+('shapeGroup'in row?':'+row.shapeGroup:''),kind??'unknown',rings,bounds);if(surface)surfaces.push(surface);}}
 // A spatial drawing context is not a declaration of hole ownership or distance target semantics.
 const contexts=new Map<number,readonly LayoutContext[]>();for(const [n,path]of paths){const west=Math.min(...path.map(p=>p.longitude))-.00045,east=Math.max(...path.map(p=>p.longitude))+.00045,south=Math.min(...path.map(p=>p.latitude))-.00035,north=Math.max(...path.map(p=>p.latitude))+.00035;contexts.set(n,surfaces.filter(s=>s.rings[0].some(p=>p.longitude>=west&&p.longitude<=east&&p.latitude>=south&&p.latitude<=north)));}
 const layout:OwnerExportLayout={kind:'fairwaymapper-osm',sourceHash:raw.sourceResponseSHA256,sourceURL:raw.sourceURL,attribution:raw.attribution+' · ODbL 1.0 · mapped, not surveyed',fetchedAt:raw.fetchedAt,directoryKey:course.key,holeNumbers:[...paths.keys()].sort((a,b)=>a-b),paths,context:contexts,facts};cache.set(raw.courseKey,layout);return layout;
}

// These are public, attributed OSM/FairwayMapper features. Rendering them does
// not expose owner diagnostics, targets, licensed snapshots, or Watch delivery.
// Identity remains bound by reviewedDirectoryBinding before any geometry is
// returned. Public FairwayMapper geometry is available to every signed-in
// member; private owner-export layouts remain separately gated.
export function fairwayMapperCourseThumbnailLayout(course:DiscoveryCourse):OwnerExportLayout|null{
 return buildFairwayMapperLayout(course);
}

let courseThumbnailSample:OwnerExportLayout|null|undefined;
/** Display-only artwork for cards without their own verified map. */
export function fairwayMapperSampleThumbnailLayout():OwnerExportLayout|null{
 if(courseThumbnailSample===undefined){
  const row=directoryDiscovery.directory().courses.find(course=>course.key===`directory:${otterkill.courseKey}`);
  courseThumbnailSample=row?buildFairwayMapperLayout(row):null;
 }
 return courseThumbnailSample;
}

export function fairwayMapperLayout(course:DiscoveryCourse,_ownerAllowed?:boolean):OwnerExportLayout|null{
 return buildFairwayMapperLayout(course);
}

/** A cache-backed Resume row has no booking metadata. Join the reviewed
 * public layout by the PublicId from the verified course session. */
export function fairwayMapperResumedLayout(course:DiscoveryCourse,verifiedPublicId:string):OwnerExportLayout|null{
 if(course.source!=='course-api'||course.key!==`saved-course:${verifiedPublicId}`||course.course?.id!==verifiedPublicId||course.course.demo)return null;
 return fairwayMapperVerifiedCourseLayout(course,verifiedPublicId);
}

/** Use only after the active course session has verified the provider identity. */
export function fairwayMapperVerifiedCourseLayout(course:DiscoveryCourse|null|undefined,verifiedPublicId:string):OwnerExportLayout|null{
 if(course?.course?.demo)return null;
 const matches=directoryDiscovery.directory().courses.filter(row=>reviewedDirectoryBinding(row)?.publicId===verifiedPublicId);
 if(matches.length!==1)return null;
 const layout=buildFairwayMapperLayout(matches[0]);
 return layout?{...layout,verifiedPublicId,...(course?{directoryKey:course.key}:{})}:null;
}

/** Convert the already validated, receipt-bound member response into a display
 * layout. This keeps public FairwayMapper geometry attached as a separate
 * source when the licensed STRACKA cache arrives; it never supplies scorecard
 * facts, targets, or yardage authority. */
export function fairwayMapperMemberGeometryLayout(course:DiscoveryCourse,geometry:FairwayMapperThumbnail|null|undefined,now=Date.now(),expectedPublicId?:string):OwnerExportLayout|null{
 const courseId=expectedPublicId??String(course.course?.id??'');
 if(!geometry||!courseId||geometry.courseId!==courseId||geometry.expiresAt<=now||!/^[a-f0-9]{64}$/.test(geometry.sourceSHA256))return null;
 const candidates=new Map<number,readonly MapPoint[]>(),lineCounts=new Map<number,number>(),contexts=new Map<number,readonly LayoutContext[]>(),surfaces:LayoutContext[]=[];
 for(const [index,feature] of (geometry.courseFeatures??geometry.features).entries()){
  const props=feature.properties as Record<string,unknown>,hole=props.hole;
  if(props.source!=='FairwayMapper / OpenStreetMap'||props.license!=='ODbL-1.0')continue;
  if(feature.geometry.type==='LineString'&&props.kind==='hole'&&Number.isInteger(hole)&&Number(hole)>=1&&Number(hole)<=36){
   const n=Number(hole),points=feature.geometry.coordinates.map(([longitude,latitude])=>({longitude,latitude}));
   if(points.length>=2){lineCounts.set(n,(lineCounts.get(n)??0)+1);candidates.set(n,points);}
  }
  if(feature.geometry.type==='Polygon'){
   const rings=feature.geometry.coordinates.map(ring=>ring.map(([longitude,latitude])=>({longitude,latitude})));
   const surface=validatedLayoutContext(String(props.sourceId??index),String(props.kind),rings,{south:-85,north:85,west:-180,east:180});
   if(surface)surfaces.push(surface);
  }
 }
 const paths=new Map<number,readonly MapPoint[]>(),ambiguousHoleNumbers:number[]=[];
 for(const [n,count]of lineCounts){
  if(count===1)paths.set(n,candidates.get(n)!);
  else ambiguousHoleNumbers.push(n);
 }
 if(!paths.size)return null;
 // Nearby polygons are drawing context only, not inferred hole ownership or surveyed targets.
 for(const [n,path]of paths){
  const west=Math.min(...path.map(p=>p.longitude))-.00045,east=Math.max(...path.map(p=>p.longitude))+.00045,south=Math.min(...path.map(p=>p.latitude))-.00035,north=Math.max(...path.map(p=>p.latitude))+.00035;
  contexts.set(n,surfaces.filter(s=>s.rings[0].some(p=>p.longitude>=west&&p.longitude<=east&&p.latitude>=south&&p.latitude<=north)));
 }

 return{kind:'fairwaymapper-osm',sourceHash:geometry.sourceSHA256,sourceURL:'https://api.fairwaymapper.com/api/interpreter',attribution:geometry.attribution+' · ODbL 1.0 · mapped, not surveyed',fetchedAt:new Date(geometry.fetchedAt).toISOString(),expiresAt:geometry.expiresAt,verifiedPublicId:geometry.directoryBound?undefined:expectedPublicId,directoryKey:course.key,holeNumbers:[...paths.keys()].sort((a,b)=>a-b),ambiguousHoleNumbers:ambiguousHoleNumbers.sort((a,b)=>a-b),paths,context:contexts};
}

/** Build the active-hole thumbnail from an already verified FairwayMapper
 * layout. Nearby polygons are drawing context, not surveyed GPS targets. */
export function fairwayMapperActiveHoleThumbnail(layout:OwnerExportLayout|null,courseId:string,holeNumber:number,expiresAt?:number){
 const points=layout?.paths.get(holeNumber);
 if(!layout||layout.kind!=='fairwaymapper-osm'||!points||points.length<2)return undefined;
 const fetchedAt=Date.parse(layout.fetchedAt??'');
 const deadline=expiresAt??fetchedAt+30*24*60*60*1000;
 if(!Number.isFinite(fetchedAt)||deadline<=Date.now())return undefined;
 const coords=(path:readonly MapPoint[])=>path.map(point=>[point.longitude,point.latitude]);
 const props={hole:holeNumber,source:'FairwayMapper / OpenStreetMap',license:'ODbL-1.0'};
 return{courseId,scope:'active-hole' as const,holeNumber,sourceSHA256:layout.sourceHash,fetchedAt,expiresAt:deadline,attribution:layout.attribution,
  features:[{type:'Feature',properties:{...props,kind:'hole'},geometry:{type:'LineString',coordinates:coords(points)}},
   ...(layout.context?.get(holeNumber)??[]).map(shape=>({type:'Feature',properties:{...props,kind:shape.kind},geometry:{type:'Polygon',coordinates:shape.rings.map(coords)}}))]};
}
