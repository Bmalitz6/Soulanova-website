import {classifyCourseAccess} from '../canonical/src/data/teeTimes/courseAccess';
import type {CourseAccessReport} from '../canonical/src/data/teeTimes/courseAccess';
import snapshot from './data/directory.json';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import type {Coordinate,Course,SearchInput,SearchResult} from '../canonical/src/domain/types';
import {identityName} from '../canonical/src/data/courseIdentity';
import {OpenGolfProvider} from '../canonical/src/data/openGolf';
import {CourseDirectoryProvider,mergeCourseDirectoryResults,normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import type {OpenGolfProvider as OpenGolfProviderType} from '../canonical/src/data/openGolf';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';

/** Restore the location of an older Favorite using a unique name and locality. */
export function directoryCoursePreviewLocation(course: DiscoveryCourse): Coordinate | undefined {
 const name=identityName(course.name), city=identityName(course.city), state=normalizeUSStateCode(course.state);
 const country=course.countryCode??course.course?.countryCode??course.discoveryCountryCode;
 if(course.course?.demo||!name||!city||!state||(country&&country.trim().toUpperCase()!=='US'))return undefined;
 const zip=(course.zip??course.course?.postalCode)?.slice(0,5);
 const matches=snapshot.courses.filter(row=>identityName(row.name)===name&&identityName(row.city)===city&&
  normalizeUSStateCode(row.state)===state&&(!zip||!row.postalCode||row.postalCode.slice(0,5)===zip));
 if(matches.length!==1)return undefined;
 const {latitude,longitude}=matches[0];
 const location={latitude,longitude};
 return validCoordinate(location)?location:undefined;
}
/** Keep the selected layout identity. Facility coordinates are evidence for the match, never hole coordinates. */
export function directoryOsmRefForLocation(course: Course, location: Coordinate): Course['osmRef'] {
 const name=identityName(course.name), state=normalizeUSStateCode(course.state);
 if(course.demo||!name||!state||!validCoordinate(location))return undefined;
 const matches=snapshot.courses.filter(row=>identityName(row.name)===name&&
  (!row.state||normalizeUSStateCode(row.state)===state)&&
  (!row.postalCode||!course.postalCode||row.postalCode.slice(0,5)===course.postalCode.slice(0,5))&&
  distanceMeters(location,{latitude:row.latitude,longitude:row.longitude})<=1000);
 if(matches.length!==1)return undefined;
 const [row]=matches;
 const type=row.osmType;
 if(type!=='node'&&type!=='way'&&type!=='relation')return undefined;
 return {type,id:row.osmId};
}

// No key, provider request or licensed STRACKA payload lives here. ODbL snapshot can be searched offline.
type DirectoryQuery = SearchInput & {radiusMiles?:5|10|25|50};
type DirectoryFallback = (query:DirectoryQuery,signal?:AbortSignal)=>Promise<readonly Course[]>;
export class MappedCourseDirectory {
 readonly publicDiscovery=true;
 private nationwide:CourseDirectoryProvider|null;
 constructor(private backup:Pick<OpenGolfProviderType,'search'>|null=new OpenGolfProvider(),private fetcher:typeof fetch=fetch,private searchFallback?:DirectoryFallback){
  this.nationwide=this.backup instanceof OpenGolfProvider?new CourseDirectoryProvider(this.backup,this.fetcher):this.backup?new CourseDirectoryProvider(this.backup as OpenGolfProvider,this.fetcher):null;
 }
 async search(query:DirectoryQuery,signal?:AbortSignal):Promise<SearchResult>{
  if(signal?.aborted)throw Error('Search cancelled.');
  const origin=query.near,b=snapshot.coverageBounds,covered=origin&&validCoordinate(origin)&&origin.latitude>=b.south&&origin.latitude<=b.north&&origin.longitude>=b.west&&origin.longitude<=b.east;
  let rows=snapshot.courses.map(row=>{const reviewed=row.osmType==='way'&&row.osmId===296970960?{city:'Campbell Hall',state:'NY',postalCode:'10916'}:row.osmType==='way'&&row.osmId===382389545?{city:'Campbell Hall',state:'NY',postalCode:'10916'}:null;
   const count=Number(row.holes);return{id:'osm:'+row.osmType+':'+row.osmId,name:row.name,city:reviewed?.city??row.city,state:reviewed?.state??row.state,postalCode:reviewed?.postalCode??row.postalCode,address:row.address,location:{latitude:row.latitude,longitude:row.longitude},locationSource:'FairwayMapper / OpenStreetMap mapped course centroid (approximate)',osmRef:{type:row.osmType as 'way'|'node'|'relation',id:row.osmId},holes:[],tees:[],holeCount:Number.isInteger(count)&&count>0?count:undefined,source:'FairwayMapper / © OpenStreetMap contributors / ODbL-1.0',demo:false,providerAccess:{...classifyCourseAccess({type:row.accessType}),source:'FairwayMapper / OpenStreetMap',field:row.accessField as CourseAccessReport['field']}};
  }).filter(row=>(!query.name||identityName(row.name).includes(identityName(query.name)))&&(!query.city||identityName(row.city)===identityName(query.city))&&(!query.state||identityName(row.state)===identityName(query.state))&&(!origin||distanceMeters(origin,row.location)<=((query.radiusMiles??50)*1609.344)));
  if(origin)rows=rows.sort((a,b)=>distanceMeters(origin,a.location)-distanceMeters(origin,b.location));
  const local=rows as Course[];
  if(query.city&&!query.state&&!origin&&!this.nationwide){
   const offset=query.offset??0;
   return {courses:local.slice(offset,offset+100),total:local.length,
    nextOffset:local.length>offset+100?offset+100:undefined,
    note:'City-only results cover the regional directory. Add a state to search the wider directory.'};
  }
  if(!this.nationwide){
   if(local.length||covered){const offset=query.offset??0;return{courses:local.slice(offset,offset+100),total:local.length,nextOffset:local.length>offset+100?offset+100:undefined,note:'Regional mapped course directory · © OpenStreetMap contributors · ODbL. Snapshot '+snapshot.fetchedAt.slice(0,10)+'. Locations are approximate; booking eligibility is separately verified.'};}
   throw Error('Mapped directory coverage is not available in this area. This is not a verified empty nationwide search.');
  }
  const secondary = async () => {
   if (!this.searchFallback || query.offset) return [];
   return this.searchFallback(query,signal).catch(error=>{
    if(signal?.aborted)throw error;
    return [];
   });
  };
  let publicResult:SearchResult;
  try{
   publicResult=await this.nationwide.search(query,signal,query.near&&this.searchFallback?secondary:undefined);
  }catch(error){
   if(signal?.aborted)throw Error('Search cancelled.');
   const backup=query.near?[]:await secondary();
   if (signal?.aborted) throw Error('Search cancelled.');
   if (backup.length) return {courses:[...backup],total:backup.length,
    note:'OpenGolfAPI search is unavailable. Showing course listings from Golfbert.'};
   if(local.length||covered){const offset=query.offset??0;return{courses:local.slice(offset,offset+100),total:local.length,nextOffset:local.length>offset+100?offset+100:undefined,note:'Live course search is unavailable. Showing the regional FairwayMapper directory · © OpenStreetMap contributors · ODbL.'};}
   throw error;
  }
  if (!publicResult.courses.length && publicResult.total === 0) {
   const backup=query.near?[]:await secondary();
   if (signal?.aborted) throw Error('Search cancelled.');
   if (backup.length) return {courses:[...backup],total:backup.length,note:'Showing course listings from Golfbert.'};
  }

  const merged=mergeCourseDirectoryResults(publicResult.courses,local);
  const result=origin?merged.filter(course=>!course.location||distanceMeters(origin,course.location)<=((query.radiusMiles??25)*1609.344)):merged;
  return{...publicResult,courses:result,total:Math.max(publicResult.total,result.length),nextOffset:publicResult.nextOffset??(result.length>100?100:undefined),note:[publicResult.note,local.length?'Regional OpenStreetMap snapshot included · © OpenStreetMap contributors · ODbL.':''].filter(Boolean).join(' ')};
 }
}
