import {normalizeUSStateCode} from '../courseDirectory.ts';
import {identityName} from '../courseIdentity.ts';
import{reportedCourseAccess}from'./courseAccess';
import type{SearchInput,SearchResult,Coordinate}from'../../domain/types.ts';
import type{ZipProvider}from'../zip.ts';
import{validCoordinate}from'../../domain/golf.ts';
import{courseMiles}from'../zip.ts';
import{validateCourseDiscoveryFilters}from'../../domain/teeTimes/types.ts';
import type{DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters,TeeAvailabilityProvider,DiscoveryCourse}from'../../domain/teeTimes/types.ts';
import{bookingLinks,matchedBooking}from'./bookingLinks.ts';
type DiscoveryCourseProvider={publicDiscovery?:boolean;search(input:SearchInput & {radiusMiles?:5|10|25|50},signal?:AbortSignal):Promise<SearchResult>};
function locationFilters(value:string) {
 const input=value.trim();
 if(!input)return {};
 if(/^\d{5}$/.test(input))return {zip:input};
 const [city,region]=input.split(',').map(part=>part.trim());
 if(region){
  const state=normalizeUSStateCode(region);
  if(!state)throw Error('Enter a valid US state after the city.');
  return {city,state};
 }
 const state=normalizeUSStateCode(input);
 return state?{state}:{city:input};
}
function matchesDirectory(course:DiscoveryCourse,name:string,location:ReturnType<typeof locationFilters>){
 const query=identityName(name);
 return (!query||[course.name,...(course.booking?.names??[])].some(label=>identityName(label).includes(query)))&&
  (!location.zip||course.zip===location.zip)&&
  (!location.city||[course.city,...(course.booking?.searchLocalities??[])].some(city=>identityName(city)===identityName(location.city!)))&&
  (!location.state||normalizeUSStateCode(course.state)===location.state);
}
export class CourseBookingDiscovery implements TeeCourseDiscoveryProvider{
 readonly id='course-discovery-official-links';
 private courses:DiscoveryCourseProvider;private zip:ZipProvider;
 private retained=new Map<string,{at:number;course:DiscoveryCourse}>();
 private readonly retainedMs=1800000;
 clearRetained(){this.retained.clear();}
 private prune(){for(const [key,row]of this.retained)if(this.now()<row.at||this.now()-row.at>=this.retainedMs)this.retained.delete(key);}
 private remember(courses:DiscoveryCourse[]){if(!this.courses.publicDiscovery)return;this.prune();for(const course of courses){if(this.retained.size>=200&&!this.retained.has(course.key))this.retained.delete(this.retained.keys().next().value!);this.retained.set(course.key,{at:this.now(),course});}}
 fallback(filters:TeeFilters,origin?:Coordinate,failure='Live discovery unavailable.'):DiscoveryResult{
  this.prune();
  let location:ReturnType<typeof locationFilters>;
  try{location=locationFilters(filters.location);}catch{return{courses:[],availability:'fallback',failure,note:''};}
  const matches=(course:DiscoveryCourse)=>matchesDirectory(course,filters.courseName,location);
  const previous=[...this.retained.values()].flatMap(({course:c})=>{if(!matches(c))return[];const distance=c.course?courseMiles(c.course,origin):null;if(origin&&(distance===null||distance>filters.radiusMiles))return[];return[{...c,distanceMiles:distance??undefined,discoveryNote:'Recent public listing · not refreshed'}];}).sort((a,b)=>(a.distanceMiles??Infinity)-(b.distanceMiles??Infinity));
  const covered=new Set(previous.flatMap(c=>c.booking?[c.booking.key]:[]));const local=(origin?[]:this.directory().courses).filter(c=>matches(c)&&!covered.has(c.booking!.key)).map(c=>({...c,discoveryNote:'Local directory · distance unconfirmed'}));
  return{courses:[...previous,...local],availability:'fallback',failure,note:`${failure} Showing recent public listings and limited verified Hudson Valley links. Directory courses are not radius-matched; unverified distances and tee-time availability are not supplied.`};
 }
 constructor(courses:DiscoveryCourseProvider,zip:ZipProvider,private now:()=>number=Date.now){this.courses=courses;this.zip=zip;}
 directory():DiscoveryResult{return{courses:bookingLinks.map(b=>({key:`directory:${b.key}`,name:b.name,city:b.city,state:b.state,zip:b.zip,countryCode:'US',booking:b,discoveryNote:'Local directory · distance unconfirmed',source:'verified-directory'})),note:'Limited verified Hudson Valley directory. No course coordinates, distances, availability or prices are supplied.'};}
 async searchNearby(filters:TeeFilters,origin:Coordinate,signal?:AbortSignal):Promise<DiscoveryResult>{
  if(!validCoordinate(origin))throw Error('Nearby location unavailable. Use city or ZIP.');
  return this.search({...filters,location:''},signal,0,origin);
 }
 async search(filters:TeeFilters,signal?:AbortSignal,offset=0,nearbyOrigin?:Coordinate):Promise<DiscoveryResult>{
  validateCourseDiscoveryFilters(nearbyOrigin?{...filters,courseName:filters.courseName||'Nearby'}:filters);
  const place=locationFilters(filters.location),name=filters.courseName.trim();
  const curated=this.directory().courses.filter(course=>matchesDirectory(course,name,place));
  try{
   const origin=nearbyOrigin??(place.zip?(await this.zip.lookup(place.zip,signal)).location:undefined);
   const response=await this.courses.search({name:name||undefined,near:origin,radiusMiles:filters.radiusMiles,city:place.city,state:place.state,offset},signal);
   if(signal?.aborted)throw Error('Search cancelled.');
   const located=response.courses.flatMap(c=>{const distance=courseMiles(c,origin);if(c.demo||!c.name.trim()||origin&&(distance===null||distance>filters.radiusMiles))return[];return[{key:`course:${c.id}`,name:c.name,city:c.city,state:c.state,zip:c.postalCode,countryCode:c.countryCode,providerAccess:reportedCourseAccess(c),course:{...c,discoveryOrigin:undefined},booking:matchedBooking(c),distanceMiles:distance??undefined,source:'course-api' as const}];}).sort((a,b)=>(a.distanceMiles??Infinity)-(b.distanceMiles??Infinity)||a.name.localeCompare(b.name));
   this.remember(located);
   const covered=new Set(located.flatMap(c=>c.booking?[c.booking.key]:[]));const extras=offset||origin?[]:curated.filter(c=>!covered.has(c.booking!.key));
   return{courses:[...located,...extras],availability:'live',nextOffset:response.nextOffset,note:`${origin?`Located API results filtered to ${filters.radiusMiles} miles. Distances are approximate straight-line distances to provider-supplied course locations, not driving routes or hole yardages.`:'City/name results have no verified distance or radius guarantee. Use ZIP or Find Courses Near Me for a radius search.'}${response.note?' '+response.note:''}`};
  }catch(e){if(signal?.aborted)throw Error('Search cancelled.');if(offset)throw e;return this.fallback(filters,nearbyOrigin,e instanceof Error?e.message:'Live discovery unavailable.');}
 }
}
export class UnconnectedAvailability implements TeeAvailabilityProvider{
 readonly id='not-connected';readonly capabilities={liveAvailability:false,pricing:false};
 async search(){return{status:'not-connected' as const,reason:'No authorized live tee-time inventory is connected. Check availability and price on the official reservation page.'};}
}
