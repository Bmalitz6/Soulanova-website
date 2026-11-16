import{reportedCourseAccess}from'./courseAccess';
import type{SearchInput,SearchResult,Coordinate}from'../../domain/types.ts';
import type{ZipProvider}from'../zip.ts';
import{validCoordinate}from'../../domain/golf.ts';
import{courseMiles}from'../zip.ts';
import{validateFilters}from'../../domain/teeTimes/types.ts';
import type{DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters,TeeAvailabilityProvider}from'../../domain/teeTimes/types.ts';
import{bookingLinks,matchedBooking}from'./bookingLinks.ts';
type DiscoveryCourseProvider={search(input:SearchInput & {radiusMiles?:5|10|25|50},signal?:AbortSignal):Promise<SearchResult>};
export class CourseBookingDiscovery implements TeeCourseDiscoveryProvider{
 readonly id='course-discovery-official-links';
 private courses:DiscoveryCourseProvider;private zip:ZipProvider;
 constructor(courses:DiscoveryCourseProvider,zip:ZipProvider){this.courses=courses;this.zip=zip;}
 directory():DiscoveryResult{return{courses:bookingLinks.map(b=>({key:`directory:${b.key}`,name:b.name,city:b.city,state:b.state,zip:b.zip,booking:b,source:'verified-directory'})),note:'Limited verified Hudson Valley directory. No course coordinates, distances, availability or prices are supplied.'};}
 async searchNearby(filters:TeeFilters,origin:Coordinate,signal?:AbortSignal):Promise<DiscoveryResult>{
  if(!validCoordinate(origin))throw Error('Nearby location unavailable. Use city or ZIP.');
  return this.search({...filters,location:''},signal,0,origin);
 }
 async search(filters:TeeFilters,signal?:AbortSignal,offset=0,nearbyOrigin?:Coordinate):Promise<DiscoveryResult>{
  validateFilters(nearbyOrigin?{...filters,courseName:filters.courseName||'Nearby'}:filters);const location=filters.location.trim(),name=filters.courseName.trim(),isZip=/^\d{5}$/.test(location),cityMatch=!isZip?location.match(/^(.+),\s*([a-z]{2})$/i):null;
  const curated=this.directory().courses.filter(c=>(!name||c.name.toLowerCase().includes(name.toLowerCase())||c.booking!.names.some(n=>n.toLowerCase().includes(name.toLowerCase())))&&(!location||(isZip?c.zip===location:c.city.toLowerCase()===cityMatch?.[1].trim().toLowerCase()&&c.state===cityMatch?.[2].toUpperCase())));
  try{
   const origin=nearbyOrigin??(isZip?(await this.zip.lookup(location,signal)).location:undefined);
   const response=await this.courses.search({name:name||undefined,near:origin,radiusMiles:filters.radiusMiles,city:cityMatch?.[1].trim(),state:cityMatch?.[2].toUpperCase(),offset},signal);
   if(signal?.aborted)throw Error('Search cancelled.');
   const located=response.courses.flatMap(c=>{const distance=courseMiles(c,origin);if(c.demo||!c.name.trim()||origin&&(distance===null||distance>filters.radiusMiles))return[];return[{key:`course:${c.id}`,name:c.name,city:c.city,state:c.state,zip:c.postalCode,providerAccess:reportedCourseAccess(c),course:{...c,discoveryOrigin:undefined},booking:matchedBooking(c),distanceMiles:distance??undefined,source:'course-api' as const}];}).sort((a,b)=>(a.distanceMiles??Infinity)-(b.distanceMiles??Infinity)||a.name.localeCompare(b.name));
   const covered=new Set(located.flatMap(c=>c.booking?[c.booking.key]:[]));const extras=offset||origin?[]:curated.filter(c=>!covered.has(c.booking!.key));
   return{courses:[...located,...extras],nextOffset:response.nextOffset,note:`Course discovery only. Date, golfers and time are preferences to confirm externally. ${origin?`Located API results filtered to ${filters.radiusMiles} miles. Distances are approximate straight-line distances to provider-supplied course locations, not driving routes or hole yardages.`:'City/name results have no verified distance or radius guarantee. Use ZIP or Find Courses Near Me for a radius search.'}${response.note?' '+response.note:''}`};
  }catch(e){if(signal?.aborted)throw Error('Search cancelled.');if(curated.length&&!offset&&!nearbyOrigin)return{courses:curated,note:`Live discovery unavailable: ${e instanceof Error?e.message:'provider error'} Showing verified directory matches only; distance/radius and live availability are unavailable.`};throw e;}
 }
}
export class UnconnectedAvailability implements TeeAvailabilityProvider{
 readonly id='not-connected';readonly capabilities={liveAvailability:false,pricing:false};
 async search(){return{status:'not-connected' as const,reason:'No authorized live tee-time inventory is connected. Check availability and price on the official reservation page.'};}
}
