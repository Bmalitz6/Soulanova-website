import type {DiscoveryCourse,DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters} from '../canonical/src/domain/teeTimes/types';
import {canonicalDiscoveryQuery,discoverMemberCourse,DiscoveryFailure,traceCourseDiscovery,type CourseDiscoveryResponse,type DiscoveryDiagnostic} from '../completeCourse/memberCourseDiscovery';

type MemberSearchContext=Readonly<{
 memberId:string;currentMember:()=>string|null;verifyMember:()=>Promise<unknown>;accessToken:()=>Promise<string|null>;foreground:()=>boolean;
 origin:string;publishableKey:string;fetcher?:typeof fetch;now?:()=>number;
 diagnostic?:DiscoveryDiagnostic;
}>;
type ReceiptBoundCourse=NonNullable<DiscoveryCourse['course']>&{memberCourseDiscovery?:CourseDiscoveryResponse};
const norm=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
function locationParts(value:string){const place=value.trim();if(/^\d{5}(?:-\d{4})?$/.test(place))return{postalCode:place.slice(0,5)};const pair=place.match(/^(.+?),\s*([^,]+)$/);return pair?{city:pair[1].trim(),regionCode:pair[2].trim()}:place?{city:place}:{};}
function signedSearchFailure(reason:unknown):string{
 if(reason instanceof DiscoveryFailure&&reason.retryAfterSeconds){
  const seconds=reason.retryAfterSeconds;
  return `Live course search is rate limited. Retry in ${seconds} second${seconds===1?'':'s'}.`;
 }
 return 'Live course details could not be verified. Directory listings may still be available.';
}
function sameCourse(a:DiscoveryCourse,b:DiscoveryCourse){
 const aid=a.course?.id,bid=b.course?.id;if(aid&&bid&&String(aid)===String(bid))return true;
 if(norm(a.name)!==norm(b.name))return false;
 const fields:[string|undefined,string|undefined][]=[[a.city,b.city],[a.state,b.state],[a.zip??a.course?.postalCode,b.zip??b.course?.postalCode],[a.countryCode??a.course?.countryCode,b.countryCode??b.course?.countryCode]];
 const sharedLocality=fields.slice(0,3).filter(([left,right])=>left&&right),countries=fields[3];
 return sharedLocality.length>0&&sharedLocality.every(([left,right])=>norm(left!)===norm(right!))&&(!countries[0]||!countries[1]||norm(countries[0])===norm(countries[1]));
}
// Reuse a receipt across listing refreshes only when the directory and signed
// row have the same name and complete locality. An entry query hint alone
// cannot establish identity.
function exactCourseLocality(course:DiscoveryCourse){
 const fields=[course.name,course.city,course.state,course.countryCode??course.course?.countryCode];
 if(!fields.every(field=>field&&norm(field)))return null;
 return JSON.stringify(fields.map(field=>norm(field!)));
}
function attachSignedCourse(course:DiscoveryCourse,signed:DiscoveryCourse):DiscoveryCourse{
 return {...course,key:signed.key,course:{...course.course,...signed.course,memberCourseDiscovery:(signed.course as ReceiptBoundCourse|undefined)?.memberCourseDiscovery} as ReceiptBoundCourse,
  providerAccess:course.providerAccess??signed.providerAccess,distanceMiles:course.distanceMiles,booking:course.booking??signed.booking,discoveryNote:signed.discoveryNote,source:'course-api'};
}
/** Adds the authenticated, zero-credit provider identity directory to normal
 * Browse and Near Me results. Provider candidates retain only their short-lived
 * signed discovery receipt in memory; acquisition still revalidates it server-side. */
export function createMemberDiscoveryProvider(base:TeeCourseDiscoveryProvider,context:MemberSearchContext):TeeCourseDiscoveryProvider{
 let retained:DiscoveryCourse[]=[];
 const searchSigned=async(filters:TeeFilters,signal?:AbortSignal,coordinate?:{latitude:number;longitude:number}):Promise<DiscoveryCourse[]>=>{
  const countryCode=filters.countryCode?.trim().toUpperCase();if(!countryCode||!/^[A-Z]{2}$/.test(countryCode))return[];
  const parts=locationParts(filters.location),name=filters.courseName.trim()||parts.city||parts.postalCode||'Golf course';
  const current=()=>!signal?.aborted&&context.currentMember()===context.memberId&&context.foreground();
  const response=await traceCourseDiscovery(context.diagnostic,coordinate?'nearby_signed_course_lookup':'browse_signed_course_lookup',async attemptId=>{
   const query=canonicalDiscoveryQuery({name,city:parts.city,state:parts.regionCode,zip:parts.postalCode,countryCode,location:coordinate??null});
   if(!current())throw Error('Course search was cancelled.');await context.verifyMember();if(!current())throw Error('Member session changed.');
   const token=await context.accessToken();if(!token)throw Error('Sign in to search supported courses.');
   return discoverMemberCourse({origin:context.origin,publishableKey:context.publishableKey,accessToken:token,query,fetcher:context.fetcher,now:context.now,signal,attemptId});
  });
  await context.verifyMember();if(!current())throw Error('Member session changed.');
  retained=response.candidates.map(candidate=>{
  const course={id:candidate.publicId,name:candidate.name,city:candidate.city??'',state:candidate.regionCode??'',countryCode:candidate.countryCode??countryCode,postalCode:candidate.postalCode??undefined,holes:[],tees:[],source:'STRACKA-free-discovery',demo:false,memberCourseDiscovery:response} as ReceiptBoundCourse;
   return{key:`stracka:${candidate.publicId}`,name:candidate.name,city:candidate.city??'',state:candidate.regionCode??'',zip:candidate.postalCode??undefined,countryCode:candidate.countryCode??countryCode,course,source:'course-api' as const,discoveryNote:'STRACKA course identity verified · course data loads after selection'};
  });
  return retained;
 };
 const merge=(primary:DiscoveryCourse[],provider:DiscoveryCourse[],countryCode?:string)=>{
  // A country selected for search is a query hint, not a claim about a
  // public directory listing. The signed provider response still binds selection.
  const result=[...provider];for(const course of primary){const duplicate=result.findIndex(row=>sameCourse(row,course));if(duplicate>=0){result[duplicate]=attachSignedCourse(course,result[duplicate]);}else result.push(countryCode?{...course,discoveryCountryCode:countryCode}:course);}return result;
 };
 return{
  id:'member-course-discovery-v2',directory:()=>base.directory(),fallback:(filters,origin,failure)=>base.fallback?.(filters,origin,failure)??{courses:[],availability:'fallback',failure,note:'Live course search is unavailable.'},clearRetained:()=>{retained=[];base.clearRetained?.();},
  async listNearby(filters,origin,signal){
   const list=base.listNearby??base.searchNearby;
   const listed=list?await list.call(base,filters,origin,signal):base.directory();
   if(signal?.aborted||context.currentMember()!==context.memberId||!context.foreground())throw Error('Course search cancelled.');
   const now=(context.now??Date.now)();
   retained=retained.filter(row=>((row.course as ReceiptBoundCourse|undefined)?.memberCourseDiscovery?.expiresAt??0)>now);
   const localities=listed.courses.map(exactCourseLocality);
   const counts=new Map<string|null,number>();
   for(const locality of localities)counts.set(locality,(counts.get(locality)??0)+1);
   const courses=listed.courses.map((course,index)=>{
    const locality=localities[index];
    if(locality&&counts.get(locality)===1){
     const postal=course.zip??course.course?.postalCode;
     const matches=retained.filter(row=>{
      const exact=(row.course as ReceiptBoundCourse|undefined)?.memberCourseDiscovery?.candidates.find(candidate=>candidate.publicId===row.course?.id);
      return !!exact?.countryCode&&exactCourseLocality(row)===locality&&
       (!postal||!exact.postalCode||norm(postal)===norm(exact.postalCode));
     });
     if(matches.length===1)return attachSignedCourse(course,matches[0]);
    }
    return filters.countryCode?{...course,discoveryCountryCode:filters.countryCode}:course;
   });
   return {...listed,courses};
  },
  async search(filters,signal,offset){
   // The signed directory has no pagination. Only the public directory advances.
   if(offset){
    const page=await base.search(filters,signal,offset);
    if(signal?.aborted)throw Error('Course search cancelled.');
    return {...page,courses:merge(page.courses,[],filters.countryCode)};
   }
   const [listed,dynamic]=await Promise.allSettled([base.search(filters,signal,offset),searchSigned(filters,signal)]);
   if(signal?.aborted)throw Error('Course search cancelled.');
   const primary=listed.status==='fulfilled'?listed.value.courses:[],courses=dynamic.status==='fulfilled'?dynamic.value:[];
   if(listed.status==='rejected'&&dynamic.status==='rejected')throw listed.reason;
   return{courses:merge(primary,courses,filters.countryCode),availability:listed.status==='fulfilled'&&listed.value.availability==='live'||dynamic.status==='fulfilled'?'live':'fallback',nextOffset:listed.status==='fulfilled'?listed.value.nextOffset:undefined,note:[listed.status==='fulfilled'?listed.value.note:'',dynamic.status==='fulfilled'?'STRACKA-supported courses are included. Missing location coordinates are left unconfirmed.':'Signed provider search is temporarily unavailable.'].filter(Boolean).join(' '),...(dynamic.status==='rejected'?{failure:signedSearchFailure(dynamic.reason)}:(listed.status==='rejected'?{failure:'Public directory search is temporarily unavailable.'}:{}))};
  },
  async searchNearby(filters,origin,signal){
   const empty:DiscoveryResult={courses:[],note:'Nearby directory search is unavailable.'};
   const [listed,dynamic]=await Promise.allSettled([base.searchNearby?base.searchNearby(filters,origin,signal):Promise.resolve(empty),searchSigned(filters,signal,origin)]);
   if(signal?.aborted)throw Error('Course search cancelled.');const primary=listed.status==='fulfilled'?listed.value.courses:[],courses=dynamic.status==='fulfilled'?dynamic.value:[];
   if(listed.status==='rejected'&&dynamic.status==='rejected')throw listed.reason;
   return{courses:merge(primary,courses,filters.countryCode),availability:listed.status==='fulfilled'&&listed.value.availability==='live'||dynamic.status==='fulfilled'?'live':'fallback',note:[listed.status==='fulfilled'?listed.value.note:'',dynamic.status==='fulfilled'?'STRACKA results are shown without distances unless verified coordinates are available.':'Signed provider search is temporarily unavailable.'].filter(Boolean).join(' '),...(dynamic.status==='rejected'?{failure:signedSearchFailure(dynamic.reason)}:(listed.status==='rejected'?{failure:'Nearby directory search is temporarily unavailable.'}:{}))};
  },
 };
}
