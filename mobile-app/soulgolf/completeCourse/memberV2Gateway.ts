import AsyncStorage from '@react-native-async-storage/async-storage';
import {decodeGPSBytes} from '../outlinesV1/decode';
import {utf8Bytes} from '../outlinesV1/nativeClient';
import {createCourseOutlineSession} from '../outlinesV1/courseSession';
import {createCourseBrowser} from './browser';
import {reviewedDirectoryBinding} from './reviewedDirectory';
import {normalizeCompleteCourse} from './associationV2/complete-course-normalize.mjs';
import {DiscoveryFailure,canonicalDiscoveryQuery,discoverMemberCourse,newCourseRequestId,parseMemberCourseDiscovery,traceCourseDiscovery,type DiscoveryDiagnostic,type CourseDiscoveryResponse,type CourseDiscoveryCandidate,type CourseDiscoveryReceipt} from './memberCourseDiscovery';
import {createCacheViewSession} from '../courseCache/session';
import {createNinePreferences} from '../courseCache/ninePreferences';
import {fullTee,readNines,unifiedTeeChoices} from '../courseCache/nines';
import type {NativeCacheView} from '../courseCache/view';
import type {GPSHost} from '../outlinesV1/nativeClient';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseGeometryGateway,CourseMapSession,FieldRoundTeeOption} from '../memberCourses/flow';
import type {NormalizedCompleteCourse} from './associationV2/complete-course-normalize.mjs';
import type {WatchV3DiagnosticStage} from '../watchV3RequestDiagnostics';

type Acquired=Readonly<{body:string;sourceReceipt:string;peerCertificateDERBase64:string;requestId:string;acquiredAt:number;expiresAt:number}>;
type Stored=Readonly<{stored:true;memberId:string;publicId:string;installationScope:string;acquiredAt:number;expiresAt:number;encrypted:true}>;
type Opened=Readonly<{status:'miss'}|({status:'hit';memberId:string;publicId:string;installationScope:string;rawBody:string;requestId:string;acquiredAt:number;expiresAt:number;encrypted:true})>;
export type MemberCourseV2Bridge={
 memberCourseV2Acquire(config:{developmentProjectRef:string;memberId:string;accessToken:string;publicId:string;requestId:string;discoveryReceipt?:CourseDiscoveryReceipt}):Promise<Acquired>;
 memberCourseV2Store(config:{developmentProjectRef:string;memberId:string;publicId:string;requestId:string;body:string;sourceReceipt:string;peerCertificateDERBase64:string}):Promise<Stored>;
 memberCourseV2Open(config:{developmentProjectRef:string;memberId:string;publicId:string}):Promise<Opened>;
 memberCourseV2SendWatch(config:{developmentProjectRef:string;memberId:string;publicId:string;roundId:string;courseId:string;teeId:string;holeNumber:number;sequence:number;hole:Record<string,unknown>}):Promise<{accepted:boolean;reason?:string}>;
};
const project='rhkaerduobytsmezllpe';
const retention=365*24*60*60*1000;
const worldBounds=Object.freeze({west:-180,east:180,south:-90,north:90});
const providerPublicId=(course:DiscoveryCourse):string|null=>{
 const value=course.course?.id;
 // A selected row from the authenticated STRACKA free-discovery adapter may
 // be used to look for an existing member cache. It is not acquisition proof;
 // a cache miss still requires a fresh signed discovery receipt below.
 return course.source==='course-api'&&course.course?.source==='STRACKA-free-discovery'&&typeof value==='string'&&/^[-A-Za-z0-9_:]{1,150}$/.test(value)?value:null;
};
function exactSignedCandidate(course:DiscoveryCourse,response:CourseDiscoveryResponse):CourseDiscoveryCandidate|null{
 const normalized=(value:string|null|undefined)=>value?.normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
 const country=normalized(course.countryCode??course.course?.countryCode??course.discoveryCountryCode);
 const name=normalized(course.name),city=normalized(course.city),region=normalized(course.state);
 if(!name||!city||!region||!country)return null;
 const postalCode=(value:string|null|undefined)=>value&&country==='us'&&/^\d{5}(?:-\d{4})?$/.test(value)
  ?value.slice(0,5):normalized(value);
 const postal=postalCode(course.zip??course.course?.postalCode);
 const matching=response.candidates.filter(candidate=>normalized(candidate.name)===name&&
  normalized(candidate.city)===city&&normalized(candidate.regionCode)===region&&
  normalized(candidate.countryCode)===country&&(!postal||postalCode(candidate.postalCode)===postal));
 return matching.length===1?matching[0]:null;
}
class CandidateSelectionRequired extends Error{constructor(readonly candidates:readonly CourseDiscoveryCandidate[]){super('Choose the matching course from the provider results.');}}

function normalize(body:string,publicId:string):NormalizedCompleteCourse{
 const bytes=utf8Bytes(body);
 try{
  const decoded=decodeGPSBytes(bytes);
  const sourceGPS=decoded.representation==='compressed-data'?decoded.items:decoded.root.gpsItems;
  const value=normalizeCompleteCourse(decoded.root,Array.isArray(sourceGPS)?sourceGPS:null,{expectedPublicId:publicId,bounds:worldBounds});
  const holes=value.holes.filter(h=>h.holeNumber!==null).map(h=>h.holeNumber);
  if(value.publicId!==publicId||!holes.length||new Set(holes).size!==holes.length)throw Error('course hole identity validation failed');
  const selectedNumbers=new Set(value.teeCards.flatMap(card=>card.holes.flatMap(row=>row.canonicalHoleNumber===null?[]:[row.canonicalHoleNumber])));
  if(!selectedNumbers.size)throw Error('tee associations are incomplete');
  return value;
 }finally{bytes.fill(0);}
}

function frameFrom(value:{memberId:string;publicId:string;installationScope:string;body:string;requestId:string;acquiredAt:number;expiresAt:number},normalized:NormalizedCompleteCourse,now:number,selection?:NativeCacheView['selection']):NativeCacheView{
 if(!value.installationScope||!Number.isSafeInteger(value.acquiredAt)||value.expiresAt!==value.acquiredAt+retention||value.expiresAt<=now)throw Error('source receipt is expired or incomplete');
 return Object.freeze({schemaVersion:'soulgolf.device-course-cache-view.v1',handle:value.requestId,memberScope:value.memberId,installationScope:value.installationScope,publicId:value.publicId,originalFetchedAt:value.acquiredAt,cacheExpiresAt:value.expiresAt,accessValidUntil:value.expiresAt,normalized,...(selection?{selection}:{})});
}

/** The member V2 route is cache-first and enrollment-profile independent. A cache miss causes one authenticated `/v2/course-once` call; source verification stays native. */
export function createMemberCourseV2Gateway(bridge:MemberCourseV2Bridge,host:GPSHost,readFix?:CourseMapSession['readFix'],discovery?:{fetcher?:typeof fetch;origin?:string;publishableKey?:string;discover?:(input:{course:DiscoveryCourse;accessToken:string})=>Promise<CourseDiscoveryResponse>;diagnostic?:(stage:WatchV3DiagnosticStage,code:string,attempt?:Parameters<DiscoveryDiagnostic>[2])=>void}):CourseGeometryGateway{
 const diagnostic=(stage:WatchV3DiagnosticStage,code:string)=>{try{discovery?.diagnostic?.(stage,code);}catch{}};
 const preferences=createNinePreferences(AsyncStorage,host),tickets=new Map<string,{course:DiscoveryCourse;frame:NativeCacheView}>();
 const discoveries=new Map<string,CourseDiscoveryResponse>(),inflightDiscovery=new Map<string,Promise<CourseDiscoveryResponse>>(),chosen=new Map<string,{publicId:string;receipt:CourseDiscoveryReceipt;expiresAt:number;candidate:CourseDiscoveryCandidate}>();
 let visibilityRevision=0;
 let disposed=false,generation=0,selected:NativeCacheView|null=null,map:{value:CourseMapSession;renew:(next:NativeCacheView)=>boolean}|null=null,hidden=false;
 let acquisition:{publicId:string;promise:Promise<{frame:NativeCacheView;cacheHit:boolean}>}|null=null;
 const current=()=>!disposed&&host.foreground()&&host.currentMember()===host.memberId;
 const verify=async()=>{if(!current())throw Error('Sign in to open this course.');await host.verifyMember();if(!current())throw Error('Your member session changed.');const token=await host.accessToken();if(!token)throw Error('Sign in to continue.');return token;};
 const courseKey=(course:DiscoveryCourse)=>JSON.stringify([course.source,course.key,typeof course.course?.id,course.course?.id??null]);
 const discover=async(course:DiscoveryCourse,accessToken:string)=>{
  const key=courseKey(course),old=discoveries.get(key),now=(host.now??Date.now)();if(old&&old.expiresAt>now)return old;
  const active=inflightDiscovery.get(key);if(active)return active;
  const lookup=(token:string)=>traceCourseDiscovery(discovery?.diagnostic,'member_course_identity_lookup',async attemptId=>{
   const query=canonicalDiscoveryQuery({name:course.name,city:course.city,state:course.state,zip:course.zip??course.course?.postalCode,countryCode:course.countryCode??course.course?.countryCode??course.discoveryCountryCode??(course.source==='verified-directory'&&course.booking?'US':null),location:course.course?.location??null});
   const parsed=discovery?.discover
    ?parseMemberCourseDiscovery(await discovery.discover({course,accessToken:token}),(host.now??Date.now)())
    :await discoverMemberCourse({origin:discovery?.origin??process.env.EXPO_PUBLIC_SOULGOLF_GATEWAY_ORIGIN??'',publishableKey:discovery?.publishableKey??process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'',accessToken:token,query,fetcher:discovery?.fetcher,now:host.now,attemptId});
   discoveries.set(key,parsed);
   return parsed;
  });
  const promise=lookup(accessToken);
  inflightDiscovery.set(key,promise);try{return await promise;}finally{if(inflightDiscovery.get(key)===promise)inflightDiscovery.delete(key);}
 };
 const resolveIdentity=async(course:DiscoveryCourse,accessToken:string)=>{
  const key=courseKey(course),prior=chosen.get(key),now=(host.now??Date.now)();
  if(prior&&prior.expiresAt>now)return{publicId:prior.publicId,receipt:prior.receipt};
  const providerId=providerPublicId(course);
  const attached=(course.course as (DiscoveryCourse['course']&{memberCourseDiscovery?:unknown})|undefined)?.memberCourseDiscovery;
  if(providerId&&attached){
   try{const response=parseMemberCourseDiscovery(attached,now),candidate=response.candidates.find(value=>value.publicId===providerId);
    if(candidate){const selection={publicId:providerId,receipt:response.discoveryReceipt,expiresAt:response.expiresAt,candidate};chosen.set(key,selection);discoveries.set(key,response);return{publicId:providerId,receipt:response.discoveryReceipt};}
   }catch{/* An expired or malformed search receipt cannot block a verified local cache. On a cache miss load() obtains a fresh signed receipt before acquisition. */}
  }
  if(providerId)return{publicId:providerId,receipt:undefined as CourseDiscoveryReceipt|undefined};
  const result=await discover(course,accessToken);
  // A maintained directory binding is course identity evidence, not source
  // authorization. The selected ID must still appear in this signed response.
  const reviewedId=reviewedDirectoryBinding(course)?.publicId;
  const suggested=result.candidates.find(value=>value.publicId===result.suggestedPublicId);
  if(reviewedId&&suggested&&suggested.publicId!==reviewedId)return null;
  const candidate=reviewedId?result.candidates.find(value=>value.publicId===reviewedId):
   suggested??exactSignedCandidate(course,result);
  if(candidate){const selection={publicId:candidate.publicId,receipt:result.discoveryReceipt,expiresAt:result.expiresAt,candidate};chosen.set(key,selection);return{publicId:candidate.publicId,receipt:selection.receipt};}
  return null;
 };
 const frameFromOpen=(opened:Extract<Opened,{status:'hit'}>)=>{
  if(opened.encrypted!==true||opened.memberId!==host.memberId||!opened.requestId)throw Error('Saved course cache binding is invalid.');
  return frameFrom({memberId:opened.memberId,publicId:opened.publicId,installationScope:opened.installationScope,body:opened.rawBody,requestId:opened.requestId,acquiredAt:opened.acquiredAt,expiresAt:opened.expiresAt},normalize(opened.rawBody,opened.publicId),(host.now??Date.now)());
 };
 const load=async(course:DiscoveryCourse,publicId:string,requestId:string):Promise<{frame:NativeCacheView;cacheHit:boolean}>=>{
  let accessToken=await verify();
  diagnostic('course_cache_read_started','member_encrypted_cache_open');
  let saved:Opened;
  try{saved=await bridge.memberCourseV2Open({developmentProjectRef:project,memberId:host.memberId,publicId});}
  catch{diagnostic('course_cache_read_unavailable','native_cache_open_failed');saved={status:'miss'};}
  if(saved.status==='hit'){
   let frame:NativeCacheView|null=null;
   try{frame=frameFromOpen(saved);if(frame.memberScope!==host.memberId||frame.publicId!==publicId||frame.cacheExpiresAt<=(host.now??Date.now)())frame=null;}
   catch{diagnostic('course_cache_read_unavailable','cached_course_validation_failed');}
   // Never treat authentication/session failure as an ordinary cache miss.
   if(frame){await verify();diagnostic('course_cache_hit','member_encrypted_cache_valid');return{frame,cacheHit:true};}
   diagnostic('course_cache_miss','invalid_or_expired_cache_requires_refresh');
  }else diagnostic('course_cache_miss','member_encrypted_cache_empty');
  let receipt=chosen.get(courseKey(course));
  if(!receipt||receipt.publicId!==publicId||receipt.expiresAt<=(host.now??Date.now)()){
   const response=await discover(course,accessToken);accessToken=await verify();
   const candidate=response.candidates.find(value=>value.publicId===publicId);
   if(!candidate)throw new CandidateSelectionRequired(response.candidates);
   // Exact provider identity plus signed candidate membership is enough when
   // the source course itself supplied this ID. Otherwise only a unique
   // server suggestion may proceed without a member choice.
   if(!providerPublicId(course)&&response.suggestedPublicId!==publicId)throw new CandidateSelectionRequired(response.candidates);
   receipt={publicId,receipt:response.discoveryReceipt,expiresAt:response.expiresAt,candidate};chosen.set(courseKey(course),receipt);
  }
  diagnostic('course_acquisition_started','authenticated_course_once');
  let received:Acquired;
  try{received=await bridge.memberCourseV2Acquire({developmentProjectRef:project,memberId:host.memberId,accessToken,publicId,requestId,discoveryReceipt:receipt.receipt});}
  catch{diagnostic('course_acquisition_failed','course_once_request_rejected');throw Error('Course details are temporarily unavailable.');}
  diagnostic('course_acquisition_returned','verified_course_response_received');
  await verify();
  if(received.requestId!==requestId)throw Error('The course response did not match its request.');
  const normalized=normalize(received.body,publicId);
  const stored=await bridge.memberCourseV2Store({developmentProjectRef:project,memberId:host.memberId,publicId,requestId:received.requestId,body:received.body,sourceReceipt:received.sourceReceipt,peerCertificateDERBase64:received.peerCertificateDERBase64});
  await verify();
  if(stored.stored!==true||stored.encrypted!==true||stored.memberId!==host.memberId||stored.publicId!==publicId||stored.acquiredAt!==received.acquiredAt||stored.expiresAt!==received.expiresAt)throw Error('The verified course could not be saved securely. Your previous course cache remains unchanged.');
  const frame=frameFrom({memberId:stored.memberId,publicId:stored.publicId,installationScope:stored.installationScope,body:received.body,requestId:received.requestId,acquiredAt:stored.acquiredAt,expiresAt:stored.expiresAt},normalized,(host.now??Date.now)());
  return{frame,cacheHit:false};
 };
 const bind=(initial:NativeCacheView,sourceCourse:DiscoveryCourse)=>{
  let frame=initial;
  const raw=createCacheViewSession(frame,()=>current()?{member:host.memberId,installation:frame.installationScope}:null,host.now??Date.now,selection=>{
   // Scorecard/tee choices are member preferences only; licensed source bytes remain in encrypted native cache.
   if(selection.fullTeeSelected)void preferences.clear(frame).catch(()=>{});
   else if(selection.courseId!==undefined&&selection.frontTeeId!==undefined&&selection.backTeeId!==undefined)void preferences.save(frame,{courseId:selection.courseId,frontTeeId:selection.frontTeeId,backTeeId:selection.backTeeId}).catch(()=>{});
  });
  const complete=createCourseBrowser(raw,()=>!hidden),outline=createCourseOutlineSession(()=>null,host.now??Date.now);
  const fieldRoundOptions=():FieldRoundTeeOption[]=>{
   if(hidden||!current()||frame.memberScope!==host.memberId||frame.normalized.publicId!==frame.publicId||(host.now??Date.now)()>=Math.min(frame.cacheExpiresAt,frame.accessValidUntil))return[];
   const out:FieldRoundTeeOption[]=[];
   const displayed=complete.read();
   const displayedNines=readNines(displayed);
   for(const courseId of new Set(frame.normalized.teeCards.map(card=>card.courseId))){
    const cards=frame.normalized.teeCards.filter(card=>card.courseId===courseId);
    for(const card of cards.filter(fullTee))out.push({publicId:frame.publicId,courseId,courseName:card.courseName??frame.normalized.name??'Course',countryCode:sourceCourse.countryCode??sourceCourse.course?.countryCode,teeId:card.teeId,teeName:card.teeName??'Tee',pars:Array.from({length:18},(_,i)=>card.holes.find(h=>h.canonicalHoleNumber===i+1)?.facts.par?.value??null)});
    const pairs=displayed?.courseId===courseId&&displayedNines?.pairs
     ?displayedNines.pairs:unifiedTeeChoices(frame.normalized,courseId,frame.originalFetchedAt);
    for(const pair of pairs){
     const rows=[...cards.find(c=>c.teeId===pair.frontTeeId)!.holes,...cards.find(c=>c.teeId===pair.backTeeId)!.holes];
     if(Array.from({length:18},(_,i)=>i+1).some(n=>rows.filter(h=>h.canonicalHoleNumber===n).length!==1))continue;
     out.push({publicId:frame.publicId,courseId,courseName:frame.normalized.name??'Course',countryCode:sourceCourse.countryCode??sourceCourse.course?.countryCode,teeId:pair.frontTeeId,backTeeId:pair.backTeeId,teeName:pair.name,pars:Array.from({length:18},(_,i)=>rows.find(h=>h.canonicalHoleNumber===i+1)?.facts.par?.value??null)});
    }
   }
   return out;
  };
  const value:CourseMapSession={complete,session:outline,classification:'STRACKA_INTERNAL',courseName:frame.normalized.name??'Course',readFix,fieldRoundOptions,holes:()=>[...(complete.read()?.holeNumbers??[])],selectHole:n=>!hidden&&complete.selectHole(n),clear(){complete.clear('END_ROUND');outline.clear('end-round');},dispose(){complete.dispose();outline.dispose();}};
  return{value,renew:(next:NativeCacheView)=>{const previous=frame;frame=next;const accepted=raw.renew(next);if(!accepted)frame=previous;return accepted;}};
 };
 return{
  customerReceive:true,
  selectionIdentity(course){const identity=chosen.get(courseKey(course))?.publicId??providerPublicId(course);return identity?`member-course:${identity}`:`member-course-directory:${courseKey(course)}`;},
  discoveryGeometryBinding(course){
   const binding=chosen.get(courseKey(course));
   if(!current()||!binding||binding.expiresAt<=(host.now??Date.now)())return null;
   return binding;
  },
  discoveryCandidate(course){const binding=chosen.get(courseKey(course));return current()&&binding&&binding.expiresAt>(host.now??Date.now)()?binding.candidate:null;},
  async cachedPreview(publicId){
   if(!/^[-A-Za-z0-9_:]{1,150}$/.test(publicId))return null;
   await verify();
   const opened=await bridge.memberCourseV2Open({developmentProjectRef:project,memberId:host.memberId,publicId});
   await verify();
   if(opened.status!=='hit'||opened.publicId!==publicId)return null;
   const frame=frameFromOpen(opened);
   const name=frame.normalized.name??'Saved course';
   const course:DiscoveryCourse={key:`saved-course:${publicId}`,name,city:'',state:'',source:'course-api',
    course:{id:publicId,name,city:'',state:'',source:'STRACKA-free-discovery',demo:false,holes:[],tees:[]}};
   const ticket=`member-v2-cache:${frame.handle}:${generation}`;
   tickets.set(ticket,{course,frame});
   diagnostic('course_cache_hit','member_encrypted_cache_valid');
   return{course,ticket};
  },
  async restoreCourse(selection){
   if(!/^[-A-Za-z0-9_:]{1,150}$/.test(selection.publicId)||!selection.courseName?.trim())return null;
   return{key:`saved-course:${selection.publicId}`,name:selection.courseName,city:selection.city??'',state:selection.regionCode??'',countryCode:selection.countryCode,zip:selection.postalCode,source:'course-api',course:{id:selection.publicId,name:selection.courseName,city:selection.city??'',state:selection.regionCode??'',countryCode:selection.countryCode,postalCode:selection.postalCode,source:'STRACKA-free-discovery',demo:false,holes:[],tees:[]}} as DiscoveryCourse;
  },
  async prepareForCourseSelection(){await verify();return true;},
  async readiness(course){
   await verify();const generationAtStart=generation,accessToken=await host.accessToken();if(!accessToken)return{ready:false,reason:'Sign in to continue.'};
   let identity:{publicId:string;receipt?:CourseDiscoveryReceipt}|null;
   try{identity=await resolveIdentity(course,accessToken);}catch(error){return{ready:false,reason:error instanceof Error?error.message:'Course search is temporarily unavailable.',...(error instanceof DiscoveryFailure&&error.httpStatus===429?{retryAfterSeconds:error.retryAfterSeconds??60}:{})};}
   try{await verify();}catch(error){return{ready:false,reason:error instanceof Error?error.message:'Sign in to continue.'};}
   if(generationAtStart!==generation)return{ready:false,reason:'Your member session changed.'};
   if(!identity){
    const candidates=discoveries.get(courseKey(course))?.candidates;
    return{ready:false,reason:candidates?.length?'Choose the matching course from the provider results.':'STRACKA did not return a verified course match.',candidates};
   }
   if(acquisition&&acquisition.publicId!==identity.publicId)return{ready:false,reason:'Another course request is still finishing. Please wait a moment.'};
   if(!acquisition){const promise=load(course,identity.publicId,newCourseRequestId());const entry={publicId:identity.publicId,promise};acquisition=entry;void promise.finally(()=>{if(acquisition===entry)acquisition=null;}).catch(()=>{});}
   const pending=acquisition;
   if(!pending)return{ready:false,reason:'Course details are temporarily unavailable.'};
   let result:{frame:NativeCacheView;cacheHit:boolean};
   try{result=await pending.promise;}catch(error){if(error instanceof CandidateSelectionRequired)return{ready:false,reason:error.message,candidates:error.candidates};return{ready:false,reason:error instanceof Error?error.message:'Course details are temporarily unavailable.'};}
   if(generationAtStart!==generation||!current()||result.frame.publicId!==identity.publicId||result.frame.memberScope!==host.memberId)return{ready:false,reason:'Your member session changed.'};
   const ticket=`member-v2:${result.frame.handle}:${generation}`;tickets.set(ticket,{course,frame:result.frame});
   return{ready:true,ticket,reason:result.cacheHit?'Saved course details are ready.':'Course details are ready.'};
  },
  selectCandidate(course,publicId){const response=discoveries.get(courseKey(course));if(!response||response.expiresAt<=(host.now??Date.now)()||!response.candidates.some(candidate=>candidate.publicId===publicId))return false;const candidate=response.candidates.find(value=>value.publicId===publicId)!;chosen.set(courseKey(course),{publicId,receipt:response.discoveryReceipt,expiresAt:response.expiresAt,candidate});return true;},
  async receive(course,ticket){const item=tickets.get(ticket);if(!item||item.course!==course||!current())throw Error('Course access is unavailable.');tickets.delete(ticket);const prepared=await preferences.read(item.frame).catch(()=>null);const frame=prepared?{...item.frame,roundSelection:prepared}:item.frame;const restored=bind(frame,item.course);selected=frame;map?.value.dispose();map=restored;hidden=false;return restored.value;},
  async visibility(state){
   const revision=++visibilityRevision;
   if(state==='inactive'){hidden=true;return true;}
   const original=selected,currentMap=map;
   if(!original||!currentMap)return true;
   const isLatest=()=>revision===visibilityRevision&&selected===original&&map===currentMap&&current();
   try{
    await verify();
    if(!isLatest())return false;
    const opened=await bridge.memberCourseV2Open({
     developmentProjectRef:project,memberId:host.memberId,publicId:original.publicId,
    });
    if(!isLatest())return false;
    if(opened.status!=='hit')throw Error();
    const refreshed=frameFromOpen(opened);
    if(refreshed.memberScope!==original.memberScope||refreshed.installationScope!==original.installationScope||
       refreshed.originalFetchedAt!==original.originalFetchedAt||refreshed.cacheExpiresAt!==original.cacheExpiresAt||
       !currentMap.renew(refreshed))throw Error();
    selected=refreshed;hidden=false;return true;
   }catch{
    if(isLatest()){hidden=true;currentMap.value.complete?.clear('CACHE_READ_SUSPENDED');}
    return false;
   }
  },
  clear(){generation++;tickets.clear();discoveries.clear();chosen.clear();hidden=true;map?.value.dispose();map=null;selected=null;},
  dispose(){disposed=true;generation++;tickets.clear();discoveries.clear();chosen.clear();inflightDiscovery.clear();hidden=true;map?.value.dispose();map=null;selected=null;},
 };
}
