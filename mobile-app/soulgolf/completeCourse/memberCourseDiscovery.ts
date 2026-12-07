export type CourseDiscoveryCandidate=Readonly<{publicId:string;name:string;city:string|null;regionCode:string|null;countryCode:string|null;postalCode:string|null}>;
export type CourseDiscoveryReceipt=Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type CourseDiscoveryResponse=Readonly<{schemaVersion:'soulgolf.member-course-discovery.v2';candidates:readonly CourseDiscoveryCandidate[];suggestedPublicId:string|null;discoveryReceipt:CourseDiscoveryReceipt;expiresAt:number;providerCredits:0;providerRequests:1;paidRequestsAuthorized:0}>;
const publicId=(value:unknown):value is string=>typeof value==='string'&&/^[-A-Za-z0-9_:]{1,150}$/.test(value);
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const base64=(value:unknown,max:number)=>typeof value==='string'&&value.length<=max&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);

/** Structural checks only. The acquisition service verifies the receipt signature,
 * authenticated member, canonical query, candidate list and selected PublicId. */
export function parseMemberCourseDiscovery(value:unknown,now=Date.now()):CourseDiscoveryResponse{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Course matches are temporarily unavailable.');
 const row=value as Record<string,unknown>,receipt=row.discoveryReceipt as Record<string,unknown>|null;
 if(row.schemaVersion!=='soulgolf.member-course-discovery.v2'||!Array.isArray(row.candidates)||row.candidates.length<1||row.candidates.length>25||
   !Number.isSafeInteger(row.expiresAt)||Number(row.expiresAt)<=now||Number(row.expiresAt)>now+5*60_000||
   row.providerCredits!==0||row.providerRequests!==1||row.paidRequestsAuthorized!==0||
   !receipt||receipt.algorithm!=='ECDSA-SHA256'||!base64(receipt.payloadBase64,32768)||!base64(receipt.signatureBase64,2048))throw Error('Course matches could not be verified.');
 const ids=new Set<string>(),candidates:CourseDiscoveryCandidate[]=[];
 for(const candidate of row.candidates){
  if(!candidate||typeof candidate!=='object'||Array.isArray(candidate))throw Error('Course matches could not be verified.');
  const c=candidate as Record<string,unknown>;
  if(!publicId(c.publicId)||ids.has(c.publicId)||!text(c.name,200)||
    !(c.countryCode===undefined||c.countryCode===null||(text(c.countryCode,2)&&/^[A-Z]{2}$/.test(c.countryCode)))||
    !(c.city===undefined||c.city===null||text(c.city,120))||!(c.regionCode===undefined||c.regionCode===null||text(c.regionCode,100))||!(c.postalCode===undefined||c.postalCode===null||text(c.postalCode,20)))throw Error('Course matches could not be verified.');
  ids.add(c.publicId);candidates.push(Object.freeze({publicId:c.publicId,name:c.name.trim(),city:typeof c.city==='string'?c.city.trim():null,regionCode:typeof c.regionCode==='string'?c.regionCode.trim():null,countryCode:typeof c.countryCode==='string'?c.countryCode.toUpperCase():null,postalCode:typeof c.postalCode==='string'?c.postalCode.trim():null}));
 }
 const suggested=row.suggestedPublicId;
 if(suggested!==null&&(!publicId(suggested)||!ids.has(suggested)))throw Error('Course matches could not be verified.');
 return Object.freeze({schemaVersion:'soulgolf.member-course-discovery.v2',candidates:Object.freeze(candidates),suggestedPublicId:suggested as string|null,discoveryReceipt:Object.freeze({algorithm:'ECDSA-SHA256',payloadBase64:receipt.payloadBase64 as string,signatureBase64:receipt.signatureBase64 as string}),expiresAt:Number(row.expiresAt),providerCredits:0,providerRequests:1,paidRequestsAuthorized:0});
}

export function canonicalDiscoveryQuery(course:{name:string;city?:string|null;state?:string|null;zip?:string|null;countryCode?:string|null;location?:{latitude:number;longitude:number}|null}){
 const name=course.name.trim(),countryCode=(course.countryCode??'').trim().toUpperCase();
 if(!text(name,100)||!(/^[A-Z]{2}$/).test(countryCode))throw Error('Course location details are unavailable. Choose another listing or search by city.');
 const query:{name:string;city?:string;regionCode?:string;countryCode:string;postalCode?:string;gpsCoordinate?:{latitude:number;longitude:number}}={name,countryCode};
 if(course.city?.trim())query.city=course.city.trim();if(course.state?.trim())query.regionCode=course.state.trim();if(course.zip?.trim())query.postalCode=course.zip.trim();
 const p=course.location;if(p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&p.latitude>=-90&&p.latitude<=90&&p.longitude>=-180&&p.longitude<=180)query.gpsCoordinate={latitude:p.latitude,longitude:p.longitude};
 return Object.freeze(query);
}

type DiscoveryFailureCode = 'discovery_local_validation' | 'discovery_transport_failed' |
 'discovery_http_rate_limited' | 'discovery_http_error' | 'discovery_response_rejected' |
 'discovery_receipt_rejected' | 'discovery_no_candidates';

export type DiscoveryGeometryBinding=Readonly<{publicId:string;receipt:CourseDiscoveryReceipt;expiresAt:number}>;

export type DiscoveryDiagnostic = (stage:'course_discovery_started'|'course_discovery_failed'|'course_discovery_returned',
 code:string, attempt?:Readonly<{attemptId:string;httpStatus?:number}>)=>void;

export class DiscoveryFailure extends Error {
 constructor(readonly code:DiscoveryFailureCode,message:string,readonly httpStatus?:number,readonly retryAfterSeconds?:number){
  super(message);
 }
}

// A new, data-independent correlation ID for each attempt. It is never used
// for authentication, receipt binding, caching, or rate limiting.
export function newCourseRequestId():string{
 if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
 return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,character=>{
  const random=Math.floor(Math.random()*16);
  return (character==='x'?random:(random&3)|8).toString(16);
 });
}

export async function traceCourseDiscovery(
 diagnostic:DiscoveryDiagnostic|undefined, operation:string,
 run:(attemptId?:string)=>Promise<CourseDiscoveryResponse>,
):Promise<CourseDiscoveryResponse>{
 const attemptId=diagnostic?newCourseRequestId():undefined;
 const record=(stage:Parameters<DiscoveryDiagnostic>[0],code:string,httpStatus?:number)=>{
  if(attemptId)try{diagnostic?.(stage,code,{attemptId,httpStatus});}catch{/* Diagnostics must not affect discovery. */}
 };
 record('course_discovery_started',operation);
 try{
  const result=await run(attemptId);
  record('course_discovery_returned','signed_course_candidates_received');
  return result;
 }catch(error){
  const failure=error instanceof DiscoveryFailure?error:null;
  record('course_discovery_failed',failure?.code??'discovery_local_validation',failure?.httpStatus);
  throw error;
 }
}

export async function discoverMemberCourse(input:{origin:string;publishableKey:string;accessToken:string;query:ReturnType<typeof canonicalDiscoveryQuery>;fetcher?:typeof fetch;now?:()=>number;signal?:AbortSignal;attemptId?:string}):Promise<CourseDiscoveryResponse>{
 let base:URL;
 try{base=new URL(input.origin);}catch{throw new DiscoveryFailure('discovery_local_validation','Course matches are temporarily unavailable.');}
 if(base.protocol!=='https:'||!base.hostname||base.pathname!=='/'||base.username||base.password||base.search||base.hash||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(input.publishableKey)||!input.accessToken||input.accessToken.length>8192)
  throw new DiscoveryFailure('discovery_local_validation','Course matches are temporarily unavailable.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10_000),abort=()=>controller.abort();
 if(input.signal?.aborted)controller.abort();else input.signal?.addEventListener('abort',abort,{once:true});
 const unverified='Course matches could not be verified.';
 try{
  let response:Response;
  try{
   response=await(input.fetcher??fetch)(new URL('/v2/course-discovery',base.origin),{method:'POST',cache:'no-store',redirect:'error',signal:controller.signal,
    headers:{apikey:input.publishableKey,authorization:`Bearer ${input.accessToken}`,accept:'application/json','content-type':'application/json',
     ...(input.attemptId?{'x-soulgolf-discovery-attempt':input.attemptId}:{})},body:JSON.stringify(input.query)});
  }catch{throw new DiscoveryFailure('discovery_transport_failed','Course search is temporarily unavailable.');}
  const status=response.status;
  if(!response.ok){
   const retry=Number(response.headers.get('retry-after'));
   const retryAfterSeconds=status===429&&Number.isInteger(retry)&&retry>=1&&retry<=60?retry:undefined;
   throw new DiscoveryFailure(status===429?'discovery_http_rate_limited':'discovery_http_error',
    status===429?'Course search is rate limited. Try again in a minute.':status===401||status===403?'Sign in again to find this course.':'Course search is temporarily unavailable.',status,retryAfterSeconds);
  }
  const size=Number(response.headers.get('content-length'));
  if(!response.headers.get('cache-control')?.toLowerCase().includes('no-store')||(Number.isFinite(size)&&size>128*1024))
   throw new DiscoveryFailure('discovery_response_rejected',unverified,status);
  let payload:unknown;
  try{payload=await response.json();}catch{throw new DiscoveryFailure('discovery_response_rejected',unverified,status);}
  if(payload&&typeof payload==='object'&&'candidates' in payload&&Array.isArray(payload.candidates)&&payload.candidates.length===0)
   throw new DiscoveryFailure('discovery_no_candidates',unverified,status);
  try{return parseMemberCourseDiscovery(payload,(input.now??Date.now)());}
  catch{throw new DiscoveryFailure('discovery_receipt_rejected',unverified,status);}
 }finally{clearTimeout(timer);input.signal?.removeEventListener('abort',abort);}
}
