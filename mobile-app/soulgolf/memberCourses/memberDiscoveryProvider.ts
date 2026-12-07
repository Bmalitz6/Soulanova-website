import type {DiscoveryCourse,DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters} from '../canonical/src/domain/teeTimes/types';
import type {CourseDiscoveryResponse} from '../completeCourse/memberCourseDiscovery';
import {canonicalDiscoveryQuery,discoverMemberCourse} from '../completeCourse/memberCourseDiscovery';
import type {WatchV3DiagnosticStage} from '../watchV3RequestDiagnostics';

type MemberSearchContext=Readonly<{
 memberId:string;currentMember:()=>string|null;verifyMember:()=>Promise<unknown>;accessToken:()=>Promise<string|null>;foreground:()=>boolean;
 origin:string;publishableKey:string;fetcher?:typeof fetch;now?:()=>number;
 diagnostic?:(stage:WatchV3DiagnosticStage,code:string)=>void;
}>;
type ReceiptBoundCourse=NonNullable<DiscoveryCourse['course']>&{memberCourseDiscovery?:CourseDiscoveryResponse};
const norm=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
function locationParts(value:string){const place=value.trim();if(/^\d{5}(?:-\d{4})?$/.test(place))return{postalCode:place.slice(0,5)};const pair=place.match(/^(.+?),\s*([^,]+)$/);return pair?{city:pair[1].trim(),regionCode:pair[2].trim()}:place?{city:place}:{};}
function sameCourse(a:DiscoveryCourse,b:DiscoveryCourse){
 const aid=a.course?.id,bid=b.course?.id;if(aid&&bid&&String(aid)===String(bid))return true;
 if(norm(a.name)!==norm(b.name))return false;
 const fields:[string|undefined,string|undefined][]=[[a.city,b.city],[a.state,b.state],[a.zip??a.course?.postalCode,b.zip??b.course?.postalCode],[a.countryCode??a.course?.countryCode,b.countryCode??b.course?.countryCode]];
 const sharedLocality=fields.slice(0,3).filter(([left,right])=>left&&right),countries=fields[3];
 return sharedLocality.length>0&&sharedLocality.every(([left,right])=>norm(left!)===norm(right!))&&(!countries[0]||!countries[1]||norm(countries[0])===norm(countries[1]));
}
/** Adds the authenticated, zero-credit provider identity directory to normal
 * Browse and Near Me results. Provider candidates retain only their short-lived
 * signed discovery receipt in memory; acquisition still revalidates it server-side. */
export function createMemberDiscoveryProvider(base:TeeCourseDiscoveryProvider,context:MemberSearchContext):TeeCourseDiscoveryProvider{
 const searchSigned=async(filters:TeeFilters,signal?:AbortSignal,coordinate?:{latitude:number;longitude:number}):Promise<DiscoveryCourse[]>=>{
  const countryCode=filters.countryCode?.trim().toUpperCase();if(!countryCode||!/^[A-Z]{2}$/.test(countryCode))return[];
  const parts=locationParts(filters.location),name=filters.courseName.trim()||parts.city||parts.postalCode||'Golf course';
  const query=canonicalDiscoveryQuery({name,city:parts.city,state:parts.regionCode,zip:parts.postalCode,countryCode,location:coordinate??null});
  const current=()=>!signal?.aborted&&context.currentMember()===context.memberId&&context.foreground();
  if(!current())throw Error('Course search was cancelled.');await context.verifyMember();if(!current())throw Error('Member session changed.');
  const token=await context.accessToken();if(!token)throw Error('Sign in to search supported courses.');
  try{context.diagnostic?.('course_discovery_started','nearby_signed_course_lookup');}catch{}
  let response:CourseDiscoveryResponse;
  try{response=await discoverMemberCourse({origin:context.origin,publishableKey:context.publishableKey,accessToken:token,query,fetcher:context.fetcher,now:context.now,signal});}
  catch{try{context.diagnostic?.('course_discovery_failed','nearby_discovery_request_rejected');}catch{}throw Error('Nearby course discovery is temporarily unavailable.');}
  try{context.diagnostic?.('course_discovery_returned','signed_course_candidates_received');}catch{}
  await context.verifyMember();if(!current())throw Error('Member session changed.');
  return response.candidates.map(candidate=>{
  const course={id:candidate.publicId,name:candidate.name,city:candidate.city??'',state:candidate.regionCode??'',countryCode:candidate.countryCode??countryCode,postalCode:candidate.postalCode??undefined,holes:[],tees:[],source:'STRACKA-free-discovery',demo:false,memberCourseDiscovery:response} as ReceiptBoundCourse;
   return{key:`stracka:${candidate.publicId}`,name:candidate.name,city:candidate.city??'',state:candidate.regionCode??'',zip:candidate.postalCode??undefined,countryCode:candidate.countryCode??countryCode,course,source:'course-api' as const,discoveryNote:'STRACKA course identity verified · course data loads after selection'};
  });
 };
 const merge=(primary:DiscoveryCourse[],provider:DiscoveryCourse[],countryCode?:string)=>{
  // A country selected for search is a query hint, not a claim about a
  // public directory listing. The signed provider response still binds selection.
  const result=[...provider];for(const course of primary){const duplicate=result.findIndex(row=>sameCourse(row,course));if(duplicate>=0){const dynamic=result[duplicate];result[duplicate]={...course,key:dynamic.key,course:{...course.course,...dynamic.course,memberCourseDiscovery:(dynamic.course as ReceiptBoundCourse|undefined)?.memberCourseDiscovery} as ReceiptBoundCourse,providerAccess:course.providerAccess??dynamic.providerAccess,distanceMiles:course.distanceMiles,booking:course.booking??dynamic.booking,discoveryNote:dynamic.discoveryNote,source:'course-api'};}else result.push(countryCode?{...course,discoveryCountryCode:countryCode}:course);}return result;
 };
 return{
  id:'member-course-discovery-v2',directory:()=>base.directory(),fallback:(filters,origin,failure)=>base.fallback?.(filters,origin,failure)??{courses:[],availability:'fallback',failure,note:'Live course search is unavailable.'},clearRetained:()=>base.clearRetained?.(),
  async search(filters,signal,offset){
   const [listed,dynamic]=await Promise.allSettled([base.search(filters,signal,offset),searchSigned(filters,signal)]);
   if(signal?.aborted)throw Error('Course search cancelled.');
   const primary=listed.status==='fulfilled'?listed.value.courses:[],courses=dynamic.status==='fulfilled'?dynamic.value:[];
   if(listed.status==='rejected'&&dynamic.status==='rejected')throw listed.reason;
   return{courses:merge(primary,courses,filters.countryCode),availability:listed.status==='fulfilled'&&listed.value.availability==='live'||dynamic.status==='fulfilled'?'live':'fallback',nextOffset:listed.status==='fulfilled'?listed.value.nextOffset:undefined,note:[listed.status==='fulfilled'?listed.value.note:'',dynamic.status==='fulfilled'?'STRACKA-supported courses are included. Missing location coordinates are left unconfirmed.':'Signed provider search is temporarily unavailable.'].filter(Boolean).join(' '),...(listed.status==='rejected'?{failure:'Public directory search is temporarily unavailable.'}:{})};
  },
  async searchNearby(filters,origin,signal){
   const empty:DiscoveryResult={courses:[],note:'Nearby directory search is unavailable.'};
   const [listed,dynamic]=await Promise.allSettled([base.searchNearby?base.searchNearby(filters,origin,signal):Promise.resolve(empty),searchSigned(filters,signal,origin)]);
   if(signal?.aborted)throw Error('Course search cancelled.');const primary=listed.status==='fulfilled'?listed.value.courses:[],courses=dynamic.status==='fulfilled'?dynamic.value:[];
   if(listed.status==='rejected'&&dynamic.status==='rejected')throw listed.reason;
   return{courses:merge(primary,courses,filters.countryCode),availability:listed.status==='fulfilled'&&listed.value.availability==='live'||dynamic.status==='fulfilled'?'live':'fallback',note:[listed.status==='fulfilled'?listed.value.note:'',dynamic.status==='fulfilled'?'STRACKA results are shown without distances unless verified coordinates are available.':'Signed provider search is temporarily unavailable.'].filter(Boolean).join(' '),...(listed.status==='rejected'?{failure:'Nearby directory search is temporarily unavailable.'}:{})};
  },
 };
}
