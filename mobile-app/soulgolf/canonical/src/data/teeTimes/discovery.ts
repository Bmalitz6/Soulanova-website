import{reportedCourseAccess}from'./courseAccess';
import type{SearchInput,SearchResult,Coordinate}from'../../domain/types.ts';
import type{ZipProvider}from'../zip.ts';
import{validCoordinate}from'../../domain/golf.ts';
import{courseMiles}from'../zip.ts';
import{validateCourseDiscoveryFilters}from'../../domain/teeTimes/types.ts';
import type{DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters,TeeAvailabilityProvider,DiscoveryCourse}from'../../domain/teeTimes/types.ts';
import{bookingLinks,matchedBooking}from'./bookingLinks.ts';
type DiscoveryCourseProvider={publicDiscovery?:boolean;search(input:SearchInput & {radiusMiles?:5|10|25|50},signal?:AbortSignal):Promise<SearchResult>};
export class CourseBookingDiscovery implements TeeCourseDiscoveryProvider{
 readonly id='course-discovery-official-links';
 private courses:DiscoveryCourseProvider;private zip:ZipProvider;
 private retained=new Map<string,{at:number;course:DiscoveryCourse}>();
 private readonly retainedMs=1800000;
 clearRetained(){this.retained.clear();}
 private prune(){for(const [key,row]of this.retained)if(this.now()<row.at||this.now()-row.at>=this.retainedMs)this.retained.delete(key);}
 private remember(courses:DiscoveryCourse[]){if(!this.courses.publicDiscovery)return;this.prune();for(const course of courses){if(this.retained.size>=200&&!this.retained.has(course.key))this.retained.delete(this.retained.keys().next().value!);this.retained.set(course.key,{at:this.now(),course});}}
 fallback(filters:TeeFilters,origin?:Coordinate,failure='Live discovery unavailable.'):DiscoveryResult{
  this.prune();const name=filters.courseName.trim().toLowerCase(),location=filters.location.trim(),isZip=/^\d{5}$/.test(location),city=location.match(/^(.+),\s*([a-z]{2})$/i);
  const matches=(c:DiscoveryCourse)=>(!name||c.name.toLowerCase().includes(name)||c.booking?.names.some(n=>n.toLowerCase().includes(name)))&&(!location||(isZip?c.zip===location:c.city.toLowerCase()===city?.[1].trim().toLowerCase()&&c.state===city?.[2].toUpperCase()));
  const previous=[...this.retained.values()].flatMap(({course:c})=>{if(!matches(c))return[];const distance=c.course?courseMiles(c.course,origin):null;if(origin&&(distance===null||distance>filters.radiusMiles))return[];return[{...c,distanceMiles:distance??undefined,discoveryNote:'Recent public listing · not refreshed'}];}).sort((a,b)=>(a.distanceMiles??Infinity)-(b.distanceMiles??Infinity));
  const covered=new Set(previous.flatMap(c=>c.booking?[c.booking.key]:[]));const local=this.directory().courses.filter(c=>matches(c)&&!covered.has(c.booking!.key)).map(c=>({...c,discoveryNote:'Local directory · distance unconfirmed'}));
  return{courses:[...previous,...local],availability:'fallback',failure,note:`${failure} Showing recent public listings and limited verified Hudson Valley links. Directory courses are not radius-matched; unverified distances and tee-time availability are not supplied.`};
 }
 constructor(courses:DiscoveryCourseProvider,zip:ZipProvider,private now:()=>number=Date.now){this.courses=courses;this.zip=zip;}
 directory():DiscoveryResult{return{courses:bookingLinks.map(b=>({key:`directory:${b.key}`,name:b.name,city:b.city,state:b.state,zip:b.zip,countryCode:'US',booking:b,discoveryNote:'Local directory · distance unconfirmed',source:'verified-directory'})),note:'Limited verified Hudson Valley directory. No course coordinates, distances, availability or prices are supplied.'};}
 async searchNearby(filters:TeeFilters,origin:Coordinate,signal?:AbortSignal):Promise<DiscoveryResult>{
  if(!validCoordinate(origin))throw Error('Nearby location unavailable. Use city or ZIP.');
  return this.search({...filters,location:''},signal,0,origin);
 }
 async search(filters:TeeFilters,signal?:AbortSignal,offset=0,nearbyOrigin?:Coordinate):Promise<DiscoveryResult>{
  validateCourseDiscoveryFilters(nearbyOrigin?{...filters,courseName:filters.courseName||'Nearby'}:filters);const location=filters.location.trim(),name=filters.courseName.trim(),isZip=/^\d{5}$/.test(location),cityMatch=!isZip?location.match(/^(.+),\s*([a-z]{2})$/i):null;
  const curated=this.directory().courses.filter(c=>(!name||c.name.toLowerCase().includes(name.toLowerCase())||c.booking!.names.some(n=>n.toLowerCase().includes(name.toLowerCase())))&&(!location||(isZip?c.zip===location:c.city.toLowerCase()===cityMatch?.[1].trim().toLowerCase()&&c.state===cityMatch?.[2].toUpperCase())));
  try{
   const origin=nearbyOrigin??(isZip?(await this.zip.lookup(location,signal)).location:undefined);
   const response=await this.courses.search({name:name||undefined,near:origin,radiusMiles:filters.radiusMiles,city:cityMatch?.[1].trim(),state:cityMatch?.[2].toUpperCase(),offset},signal);
   if(signal?.aborted)throw Error('Search cancelled.');
   const located=response.courses.flatMap(c=>{const distance=courseMiles(c,origin);if(c.demo||!c.name.trim()||origin&&(distance===null||distance>filters.radiusMiles))return[];return[{key:`course:${c.id}`,name:c.name,city:c.city,state:c.state,zip:c.postalCode,countryCode:c.countryCode,providerAccess:reportedCourseAccess(c),course:{...c,discoveryOrigin:undefined},booking:matchedBooking(c),distanceMiles:distance??undefined,source:'course-api' as const}];}).sort((a,b)=>(a.distanceMiles??Infinity)-(b.distanceMiles??Infinity)||a.name.localeCompare(b.name));
   this.remember(located);
   const covered=new Set(located.flatMap(c=>c.booking?[c.booking.key]:[]));const extras=offset||origin?[]:curated.filter(c=>!covered.has(c.booking!.key));
   return{courses:[...located,...extras],availability:'live',nextOffset:response.nextOffset,note:`Course discovery only. Date, golfers and time are preferences to confirm externally. ${origin?`Located API results filtered to ${filters.radiusMiles} miles. Distances are approximate straight-line distances to provider-supplied course locations, not driving routes or hole yardages.`:'City/name results have no verified distance or radius guarantee. Use ZIP or Find Courses Near Me for a radius search.'}${response.note?' '+response.note:''}`};
  }catch(e){if(signal?.aborted)throw Error('Search cancelled.');if(offset)throw e;return this.fallback(filters,nearbyOrigin,e instanceof Error?e.message:'Live discovery unavailable.');}
 }
}
export class UnconnectedAvailability implements TeeAvailabilityProvider{
 readonly id='not-connected';readonly capabilities={liveAvailability:false,pricing:false};
 async search(){return{status:'not-connected' as const,reason:'No authorized live tee-time inventory is connected. Check availability and price on the official reservation page.'};}
}
