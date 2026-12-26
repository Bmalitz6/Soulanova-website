import {discoveryCourseForFavorite,type FavoriteCourse} from './favoriteCourses';
import type {DiscoveryCourse,DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters} from '../canonical/src/domain/teeTimes/types';
import {initialFilters} from '../canonical/src/domain/teeTimes/types';
import type {CompleteCourseSession} from '../completeCourse/session';
import type {OutlineSession} from '../outlinesV1/session';
import {courseMiles,coursesWithinRadius} from '../canonical/src/data/zip';
import type {CourseDiscoveryCandidate,DiscoveryGeometryBinding} from '../completeCourse/memberCourseDiscovery';
import {readNines} from '../courseCache/nines';
export type CourseEvent={stage:'receive-start'|'received'|'accepted'|'attached'|'display'|'render-ready'|'render-layout'|'render-failed'|'hole-selected'|'inactive'|'resumed'|'clear';reason:'none'|'course-change'|'background'|'logout'|'host-exit'|'end-round'|'expiry'|'status-expired'|'status-unavailable'|'host-changed'|'clock'|'source-rejected'|'disposed'|'hole-camera-unavailable'|'native-background'|'native-clear'};
function courseSearchCooldown(seconds:number):string{
 return `Course search is rate limited. Try again in ${seconds} second${seconds===1?'':'s'}.`;
}
function memberCourseRecoveryMessage(reason:unknown):string{
 const value=typeof reason==='string'?reason:reason instanceof Error?reason.message:'';
 const normalized=value.toLowerCase();
 if(normalized.includes('expired'))return 'Course access has expired. Connect to the internet to refresh it. Your round and saved scores are unchanged.';
 if(normalized.includes('network')||normalized.includes('connection')||normalized.includes('service')||normalized.includes('unavailable'))return 'Course details are temporarily unavailable. Check your connection and try again. Your round and scores are safe.';
 if(normalized.includes('permission')||normalized.includes('authorization')||normalized.includes('signed')||normalized.includes('binding')||normalized.includes('verify')||normalized.includes('source'))return 'Course details could not be verified. Your round and scores are unchanged. Try again later or contact support if this continues.';
 return 'We couldn’t open course details. Your round and saved scores are unchanged. Try again later.';
}
export type FieldRoundTeeOption={publicId?:string;courseId:string|number;courseName:string;countryCode?:string;teeId:string|number;backTeeId?:string|number;teeName:string;pars:(number|null)[]};
export function fieldRoundOptionForHole(options:readonly FieldRoundTeeOption[],courseId:string|number,sourceTeeId:string|number,view?:import('../completeCourse/session').CompleteHoleView):FieldRoundTeeOption|null{
 const candidates=options.filter(option=>String(option.courseId)===String(courseId));
 const nines=readNines(view);
 if(view&&nines?.complete&&nines.fullTeeId===undefined){
  const {frontTeeId,backTeeId}=nines.selected;
  const applicable=view.holeNumber>=10?backTeeId:frontTeeId;
  if(String(applicable)!==String(sourceTeeId))return null;
  return candidates.find(option=>String(option.teeId)===String(frontTeeId)&&String(option.backTeeId)===String(backTeeId))??null;
 }
 return candidates.find(option=>String(option.teeId)===String(sourceTeeId)||String(option.backTeeId??'')===String(sourceTeeId))??null;
}
export type ResumeCourseSelection=Readonly<{publicId:string;courseId:string|number;teeId:string|number;backTeeId?:string|number;hole:number;courseName?:string;city?:string;regionCode?:string;countryCode?:string;postalCode?:string}>;
/** Keep a legacy round's saved scorecard key when Resume has already verified
 * that it is the selected hole's exact source tee. A presentation pair must
 * not replace that key with the other nine's tee. */
export function verifiedResumeScoreTee(resume:ResumeCourseSelection|undefined,view:import('../completeCourse/session').CompleteHoleView):Pick<ResumeCourseSelection,'teeId'|'backTeeId'>|null{
 if(!resume||resume.publicId!==view.publicId||String(resume.courseId)!==String(view.courseId)||resume.hole!==view.holeNumber||view.teeId===null)return null;
 const applicable=resume.hole>=10?resume.backTeeId??resume.teeId:resume.teeId;
 return String(applicable)===String(view.teeId)?{teeId:resume.teeId,backTeeId:resume.backTeeId}:null;
}
export type CourseMapSession={recordEvent?:(event:CourseEvent)=>void;session:OutlineSession;complete?:CompleteCourseSession&{readHole?:(n:number)=>import('../completeCourse/session').CompleteHoleView|null};readFix?:(signal?:AbortSignal)=>Promise<import('../canonical/src/domain/types').Fix>;fieldRoundOptions?:()=>FieldRoundTeeOption[];holes:()=>number[];selectHole:(hole:number)=>boolean;clear:()=>void;dispose:()=>void;classification:'STRACKA_INTERNAL'|'LOCAL_TEST_FIXTURE';courseName:string;coverage?:readonly {holeNumber:number;sourceChainCount:number}[]};
export type GeometryReadiness=Readonly<{ready:boolean;reason:string;ticket?:string;requestUsed?:boolean;retryAfterSeconds?:number;candidates?:readonly CourseDiscoveryCandidate[]}>;
export interface CourseGeometryGateway{cachedPreview?:(publicId:string)=>Promise<{course:DiscoveryCourse;ticket:string}|null>;discoveryGeometryBinding?:(course:DiscoveryCourse)=>DiscoveryGeometryBinding|null;selectionIdentity?:(course:DiscoveryCourse)=>string|null;discoveryCandidate?:(course:DiscoveryCourse)=>CourseDiscoveryCandidate|null;customerReceive?:boolean;prepareForCourseSelection?:()=>Promise<boolean|void>;readiness(course:DiscoveryCourse):Promise<GeometryReadiness>;selectCandidate?:(course:DiscoveryCourse,publicId:string)=>boolean;restoreCourse?:(selection:ResumeCourseSelection)=>Promise<DiscoveryCourse|null>;receive(course:DiscoveryCourse,ticket:string):Promise<CourseMapSession>;clear():void;dispose():void;visibility?(state:'active'|'inactive'):Promise<boolean>;}
export type DiscoveryPerformance={requestNumber:number;startedAt:number;locationMs:number|null;positionMs:number|null;permissionMs:number|null;providerMs:number|null;publishMs:number|null;listCommitMs:number|null;fixAgeMs:number|null;lastKnownUsed:number|null;originCacheHit:boolean;resultsCacheHit:boolean;resultCount:number;outcome:'pending'|'success'|'fallback'|'error'|'cancelled'};
export type LocationTiming=(stage:'positionMs'|'permissionMs'|'fixAgeMs'|'lastKnownUsed',value:number)=>void;
export type CourseFlowSnapshot=Readonly<{view:'results'|'map'|'satellite';hidden:boolean;radiusAvailable:boolean;filters:TeeFilters;results:readonly DiscoveryCourse[];busy:boolean;searching?:boolean;discoveryFallback?:boolean;searched:boolean;message:string;searchError:string;selected:DiscoveryCourse|null;map:CourseMapSession|null;candidateSelection?:Readonly<{courseKey:string;candidates:readonly CourseDiscoveryCandidate[]}>|null;resultRevision?:number;resumedSelection?:ResumeCourseSelection|null;courseOutcomes:Readonly<Record<string,string>>}>;
// UI owns no course IDs, provider credentials or grants. Native must bind discovery -> protected policy.
export function createMemberCourseFlow(options:{member:string;currentMember:()=>string|null;verify:()=>Promise<unknown>;foreground:()=>boolean;provider:TeeCourseDiscoveryProvider;nearby:(signal?:AbortSignal,timing?:LocationTiming)=>Promise<{latitude:number;longitude:number}>;geometry:CourseGeometryGateway;cacheOnlyResume?:boolean;nearbyPermitted?:()=>Promise<boolean>;now?:()=>number;discoveryCacheMs?:number;onPerformance?:(timing:DiscoveryPerformance)=>void;onDiagnostic?:(stage:'course_selection_started'|'course_selection_completed',code:string)=>void}){
 const clock=options.now??Date.now;const cacheTTL=options.provider.id==='course-discovery-official-links'?Math.min(120000,Math.max(0,options.discoveryCacheMs??0)):0;
 const recentResults=new Map<string,{at:number;result:DiscoveryResult}>();let recentOrigin:{point:{latitude:number;longitude:number};at:number;until:number}|null=null,lastPerformance:DiscoveryPerformance|null=null,activeNearby:{radius:number;listingOnly:boolean;promise:Promise<boolean>}|null=null;
 const clearDiscovery=()=>{recentOrigin=null;recentResults.clear();};
 let selectedIdentity:string|null=null;
 const identity=(course:DiscoveryCourse)=>{const reviewed=options.geometry.selectionIdentity?.(course);return reviewed?JSON.stringify([options.member,reviewed]):JSON.stringify([options.member,course.source,course.key,typeof course.course?.id,course.course?.id??null]);};
 let automaticNearbyPending=false;
 let locationPending:Promise<{latitude:number;longitude:number}>|null=null;
 const nearbyOrigin=async(signal:AbortSignal,timing:LocationTiming)=>{const preceding=locationPending;if(preceding)try{await preceding;}catch{/* prior request releases its lease in finally */}if(signal.aborted||!current())throw Error('Nearby search cancelled.');const pending=options.nearby(signal,timing);locationPending=pending;try{return await pending;}finally{if(locationPending===pending)locationPending=null;}};
 let visibilityRevision=0;
 let disposed=false,generation=0,request:AbortController|null=null;const used=new Set<string>(),listeners=new Set<()=>void>();
 let selectedFavorite:DiscoveryCourse|undefined;
 const isSelectable=(course:DiscoveryCourse)=>state.results.includes(course)||course===selectedFavorite;
 let state:CourseFlowSnapshot=Object.freeze({view:'results',hidden:false,radiusAvailable:options.provider.id!=='STRACKA-free-discovery',filters:initialFilters(),results:options.provider.id==='course-discovery-official-links'?options.provider.directory().courses:[],busy:false,searching:false,discoveryFallback:options.provider.id==='course-discovery-official-links',searched:false,message:'',searchError:'',selected:null,map:null,courseOutcomes:{}});
 const current=()=>!disposed&&options.currentMember()===options.member;
 const update=(patch:Partial<CourseFlowSnapshot>)=>{state=Object.freeze({...state,...patch});for(const fn of listeners)fn();};
 const clearMap=(reason:CourseEvent['reason']='course-change')=>{state.map?.recordEvent?.({stage:'clear',reason});state.map?.dispose();options.geometry.clear();};
 const verify=async()=>{if(!current()||!options.foreground())throw Error('Sign in and return to SoulGolf.');await options.verify();if(!current()||!options.foreground())throw Error('Member or app state changed.');};
 const searchWork=async(nearby:boolean,replace=false,listingOnly=false)=>{
  if((state.busy&&!replace)||!current())return false;const revision=++generation;request?.abort();const controller=new AbortController();request=controller;
  const trace:DiscoveryPerformance={requestNumber:revision,startedAt:clock(),locationMs:null,positionMs:null,permissionMs:null,providerMs:null,publishMs:null,listCommitMs:null,fixAgeMs:null,lastKnownUsed:null,originCacheHit:false,resultsCacheHit:false,resultCount:0,outcome:'pending'};lastPerformance=trace;update({busy:true,searching:true,message:'',searchError:''});
  const check=()=>{if(controller.signal.aborted||revision!==generation||!current()||!options.foreground())throw Error('Search cancelled.');};
  try{await verify();check();const filters={...state.filters};let result:DiscoveryResult;let nearbyPoint:{latitude:number;longitude:number}|undefined;
   if(nearby){const provider=options.provider;
    const findNearby=listingOnly&&provider.listNearby?provider.listNearby.bind(provider):provider.searchNearby?.bind(provider);
    if(!findNearby)throw Error('Nearby discovery unavailable. Use city or ZIP.');const locationStart=clock();let origin:{latitude:number;longitude:number};
    if(cacheTTL&&recentOrigin&&clock()>=recentOrigin.at&&clock()<recentOrigin.until){origin=recentOrigin.point;trace.originCacheHit=true;trace.positionMs=0;trace.permissionMs=0;}
    else{origin=await nearbyOrigin(controller.signal,(stage,value)=>{if(Number.isFinite(value)&&value>=0)trace[stage]=value;});check();if(cacheTTL){const at=clock(),age=trace.fixAgeMs;recentOrigin=age!==null?{point:origin,at,until:at+Math.min(30000,Math.max(0,60000-age))}:null;}}
    nearbyPoint=origin;trace.locationMs=Math.max(0,clock()-locationStart);check();const key=JSON.stringify([origin.latitude,origin.longitude,filters.radiusMiles,filters.courseName,listingOnly]);
    const cached=cacheTTL?recentResults.get(key):null;
    if(cached&&clock()>=cached.at&&clock()-cached.at<cacheTTL){result=cached.result;trace.resultsCacheHit=true;trace.providerMs=0;}
    else{const providerStart=clock();try{result=await findNearby(filters,origin,controller.signal);}finally{trace.providerMs=Math.max(0,clock()-providerStart);}check();if(cacheTTL&&result.availability!=='fallback'){for(const[k,v]of recentResults)if(clock()-v.at>=cacheTTL||clock()<v.at)recentResults.delete(k);if(recentResults.size>=8)recentResults.delete(recentResults.keys().next().value!);recentResults.set(key,{at:clock(),result});}}
   }else{const providerStart=clock();try{result=await options.provider.search(filters,controller.signal);}finally{trace.providerMs=Math.max(0,clock()-providerStart);}}
   // This is public directory data, not member/course authorization. The
   // account was verified at dispatch; after each async boundary the current
   // member, foreground and request generation are checked synchronously.
   check();
   if(nearbyPoint){
    const known=result.courses.flatMap(row=>row.course?[row.course]:[]);
    const visible=new Set(coursesWithinRadius(known,nearbyPoint,filters.radiusMiles).map(course=>`${typeof course.id}:${course.id}`));
    result={...result,courses:result.courses.map(row=>{const miles=row.course?courseMiles(row.course,nearbyPoint):null;if(miles===null&&row.distanceMiles===undefined)return row;return{...row,distanceMiles:miles??undefined};})
      .filter(row=>!row.course||visible.has(`${typeof row.course.id}:${row.course.id}`))
      .sort((a,b)=>(a.distanceMiles??Infinity)-(b.distanceMiles??Infinity)||a.name.localeCompare(b.name))};
   }
   trace.resultCount=result.courses.length;trace.outcome=result.availability==='fallback'?'fallback':'success';trace.publishMs=Math.max(0,clock()-trace.startedAt);update({results:result.courses,view:'results',searched:true,message:result.note,searchError:result.failure??'',discoveryFallback:result.availability==='fallback',resultRevision:revision});return true;
  }catch(e){const cancelled=controller.signal.aborted||revision!==generation||!current()||!options.foreground();trace.outcome=cancelled?'cancelled':'error';if(!cancelled){const failure=e instanceof Error?e.message:'Course search unavailable.',fallback=options.provider.fallback?.(state.filters,undefined,failure);update({searched:true,message:fallback?.note??'',searchError:failure,...(fallback?{results:fallback.courses,discoveryFallback:true}:{})});options.onPerformance?.({...trace});}return false;}finally{if(current()&&revision===generation){if(request===controller)request=null;update({busy:false,searching:false});}}
 };
 const search=(nearby:boolean,replace=false,listingOnly=false)=>{const radius=state.filters.radiusMiles;if(nearby&&activeNearby?.radius===radius&&activeNearby.listingOnly===listingOnly&&state.busy)return activeNearby.promise;const promise=searchWork(nearby,replace,listingOnly);if(nearby){const active={radius,listingOnly,promise};activeNearby=active;void promise.finally(()=>{if(activeNearby===active)activeNearby=null;});}return promise;};
 const locked:CourseFlowSnapshot=Object.freeze({view:'results',hidden:false,radiusAvailable:options.provider.id!=='STRACKA-free-discovery',filters:initialFilters(),results:[],busy:false,searched:false,message:'Sign in to continue.',searchError:'',selected:null,map:null,courseOutcomes:{}});
 return {discoveryGeometryBinding(course:DiscoveryCourse){return current()?options.geometry.discoveryGeometryBinding?.(course)??null:null;},discoveryCandidate(course:DiscoveryCourse){return current()?options.geometry.discoveryCandidate?.(course)??null:null;},performance:()=>lastPerformance?{...lastPerformance}:null,resultsCommitted(revision:number){if(lastPerformance?.requestNumber!==revision||!['success','fallback'].includes(lastPerformance.outcome)||lastPerformance.listCommitMs!==null)return;lastPerformance.listCommitMs=Math.max(0,clock()-lastPerformance.startedAt);options.onPerformance?.({...lastPerformance});},getSnapshot:()=>!disposed&&options.currentMember()===options.member?state:locked,subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
  edit(patch:Partial<Pick<TeeFilters,'location'|'countryCode'|'courseName'|'radiusMiles'>>){if(state.busy)return;update({filters:{...state.filters,...patch}});},browseVerifiedDirectory(){if(!current()||(state.busy&&!state.searching))return;generation++;request?.abort();request=null;const result=options.provider.directory();update({results:result.courses,view:'results',busy:false,searching:false,discoveryFallback:true,searched:true,searchError:'',message:result.note});},async searchNearbyIfPermitted(){if(automaticNearbyPending||state.busy||!current()||!options.foreground()||!options.nearbyPermitted)return false;automaticNearbyPending=true;try{if(!await options.nearbyPermitted()||!current()||!options.foreground()||state.busy)return false;update({filters:{...state.filters,courseName:'',location:''}});return await search(true,false,true);}catch{return false;}finally{automaticNearbyPending=false;}},
  refreshNearby(radiusMiles?:5|10|25|50){if(!current()||!options.foreground())return Promise.resolve(false);update({filters:{...state.filters,courseName:'',location:'',...(radiusMiles?{radiusMiles}:{})}});return search(true,true);},searchNearby:()=>search(true),searchPlace:()=>search(false),
   async previewCachedCourse(publicId:string){
    if(!current()||!options.geometry.cachedPreview)return false;
    const revision=++generation;request?.abort();request=null;
    update({busy:true,searching:false,message:'',searchError:''});
    let opened:CourseMapSession|null=null;
    try{
     await verify();
     const cached=await options.geometry.cachedPreview(publicId);
     if(!cached||revision!==generation)return false;
     opened=await options.geometry.receive(cached.course,cached.ticket);
     await verify();
     if(revision!==generation)return false;
     state.map?.dispose();
     selectedIdentity=identity(cached.course);
     update({view:'map',selected:cached.course,map:opened,hidden:false,resumedSelection:null});
     opened=null;
     options.onDiagnostic?.('course_selection_completed','verified_cached_course_preview');
     return true;
    }catch{return false;}
    finally{opened?.dispose();if(current()&&revision===generation)update({busy:false});}
   },
   previewFavorite(favorite:FavoriteCourse){
    if(!current()||(state.busy&&!state.searching))return Promise.resolve(false);
    selectedFavorite=(!favorite.publicId&&state.results.find(course=>course.key===favorite.key))||
      discoveryCourseForFavorite(favorite);
    return this.preview(selectedFavorite);
   },
   async preview(course:DiscoveryCourse){
   if((state.busy&&!state.searching)||!current()||!isSelectable(course))return false;
   options.onDiagnostic?.('course_selection_started',options.geometry.selectionIdentity?.(course)?'reviewed_course_selected':'directory_course_selected');
   if(state.searching){request?.abort();request=null;update({busy:false,searching:false});}
   const revision=++generation;try{await verify();if(revision!==generation)return false;
    const courseIdentity=identity(course),same=selectedIdentity===courseIdentity;let reusable=same?state.map:null,openedMap=false;
    // A pending explicit candidate is already bound in the gateway; clearing an empty map would erase that choice.
    if(!same&&state.map)clearMap();selectedIdentity=identity(course);
    // A course selection always starts Hole 1, even if a valid RAM session previously showed another hole.
    if(reusable){const valid=reusable.complete?reusable.complete.read():reusable.session.read();if(!valid||(reusable.holes().includes(1)&&!reusable.selectHole(1))){clearMap();reusable=null;selectedIdentity=identity(course);}}
    openedMap=!!reusable;
    // Readiness is cache-first. The encrypted-cache gateway validates an
    // existing signed, unexpired cache before its acquisition fallback performs
    // enrollment/profile preparation. A renewal outage must not hide usable
    // member-authorized cached course facts.
    update({view:'satellite',selected:course,map:reusable,hidden:false,message:'',searchError:'',busy:false,resumedSelection:null});
    if(!reusable&&options.geometry.customerReceive){
     update({busy:true});let receivedCandidate:CourseMapSession|null=null;try{const ready=await options.geometry.readiness(course);await verify();if(revision!==generation)return false;
      if(ready.ready&&ready.ticket&&!used.has(ready.ticket)){used.add(ready.ticket);update({courseOutcomes:{...state.courseOutcomes,[course.key]:'Loading authorized course details…'}});const received=await options.geometry.receive(course,ready.ticket);receivedCandidate=received;await verify();if(revision!==generation){received.dispose();return false;}received.recordEvent?.({stage:'attached',reason:'none'});selectedIdentity=identity(course);update({map:received,message:'',courseOutcomes:{...state.courseOutcomes,[course.key]:'Course details are ready.'}});receivedCandidate=null;openedMap=true;}
      else if(ready.retryAfterSeconds){update({candidateSelection:null,message:courseSearchCooldown(ready.retryAfterSeconds)});}
      else if(ready.candidates?.length){update({view:'results',map:null,selected:null,candidateSelection:{courseKey:course.key,candidates:ready.candidates},message:'Choose the matching course to continue.',busy:false});}
      else update({candidateSelection:null,message:ready.ready?memberCourseRecoveryMessage('authorization already used'):memberCourseRecoveryMessage(ready.reason),...(ready.requestUsed?{courseOutcomes:{...state.courseOutcomes,[course.key]:memberCourseRecoveryMessage(ready.reason)}}:{})});
     }catch(error){receivedCandidate?.dispose();if(current()&&revision===generation)update({message:memberCourseRecoveryMessage(error)});}finally{if(current()&&revision===generation)update({busy:false});}
    }options.onDiagnostic?.('course_selection_completed',openedMap?'verified_course_map_opened':'course_selection_finished_without_map');return true;
   }catch{options.onDiagnostic?.('course_selection_completed','course_selection_rejected');return false;}
  },
  async open(course:DiscoveryCourse){
   if(state.busy||!current()||!isSelectable(course))return false;
   options.onDiagnostic?.('course_selection_started',options.geometry.selectionIdentity?.(course)?'reviewed_course_selected':'directory_course_selected');
   const revision=++generation;update({busy:true,resumedSelection:null});
   try{await verify();if(revision!==generation)return false;}catch{if(current()&&revision===generation)update({busy:false});options.onDiagnostic?.('course_selection_completed','course_open_failed');return false;}
   if(selectedIdentity===identity(course)&&state.map&&(state.map.complete?state.map.complete.read():state.map.session.read())){state.map.holes().includes(1)&&state.map.selectHole(1);update({selected:course,view:'map',busy:false});options.onDiagnostic?.('course_selection_completed','existing_verified_map_reused');return true;}
   // When the candidate prompt is active there is no attached map to clear.
   // Keep the gateway's pending signed choice for the readiness check.
   if(state.map)clearMap();
   selectedIdentity=identity(course);update({busy:true,map:null,selected:course,message:'',searchError:'',candidateSelection:null});
   let candidate:CourseMapSession|null=null;try{await verify();const readiness=await options.geometry.readiness(course);await verify();if(revision!==generation)return false;if(!readiness.ready||!readiness.ticket){if(readiness.retryAfterSeconds){update({view:'results',selected:null,candidateSelection:null,searchError:courseSearchCooldown(readiness.retryAfterSeconds)});return false;}if(readiness.candidates?.length){update({view:'results',selected:null,candidateSelection:{courseKey:course.key,candidates:readiness.candidates},message:'Choose the matching course to continue.'});options.onDiagnostic?.('course_selection_completed','course_identity_choice_required');return false;}const message=memberCourseRecoveryMessage(readiness.reason||'Course details are not available.');update({candidateSelection:null,message,...(readiness.requestUsed?{courseOutcomes:{...state.courseOutcomes,[course.key]:message}}:{})});options.onDiagnostic?.('course_selection_completed','course_readiness_not_ready');return false;}
    if(used.has(readiness.ticket)){update({message:memberCourseRecoveryMessage('Course access is temporarily unavailable.')});return false;}
    used.add(readiness.ticket);update({courseOutcomes:{...state.courseOutcomes,[course.key]:'Loading authorized course details…'}});const map=await options.geometry.receive(course,readiness.ticket);candidate=map;await verify();if(revision!==generation){map.dispose();return false;}if(!map.complete&&map.holes().length!==18){map.dispose();throw Error('Course detail validation failed.');}map.recordEvent?.({stage:'attached',reason:'none'});selectedIdentity=identity(course);update({view:'map',hidden:false,map,message:'',courseOutcomes:{...state.courseOutcomes,[course.key]:'Course details are ready.'}});candidate=null;options.onDiagnostic?.('course_selection_completed','verified_hole_map_opened');return true;
   }catch(e){candidate?.dispose();if(current()&&revision===generation){const message=memberCourseRecoveryMessage(e);update({message,courseOutcomes:{...state.courseOutcomes,...(Object.hasOwn(state.courseOutcomes,course.key)?{[course.key]:message}:{})}});}options.onDiagnostic?.('course_selection_completed','course_open_failed');return false;}finally{if(current()&&revision===generation)update({busy:false});}
  },
  async chooseCourseCandidate(course:DiscoveryCourse,publicId:string){
   if(state.busy||!current()||state.candidateSelection?.courseKey!==course.key)return false;
   const selected=isSelectable(course)?course:selectedFavorite?.key===course.key?selectedFavorite:undefined;
   if(!selected||!options.geometry.selectCandidate?.(selected,publicId))return false;
   return this.open(selected);
  },
  async resumeRound(selection:ResumeCourseSelection){
   if(!current()||!Number.isInteger(selection.hole)||selection.hole<1||selection.hole>18)return false;
   let opened=false;
   if(options.cacheOnlyResume){
    opened=await this.previewCachedCourse(selection.publicId);
    if(!opened)update({message:'Verified cached course details are unavailable. Your saved round remains on this iPhone.'});
   }else{
    const matchesSavedCourse=(course:DiscoveryCourse)=>{
     const identity=options.geometry.selectionIdentity?.(course);
     return identity===`member-course:${selection.publicId}`||identity===`reviewed-directory:${selection.publicId}`;
    };
    let course=state.results.find(matchesSavedCourse)??options.provider.directory().courses.find(matchesSavedCourse);
    if(!course&&options.geometry.restoreCourse){try{await verify();course=await options.geometry.restoreCourse(selection)??undefined;await verify();}catch{course=undefined;}}
    if(!course){update({message:'Course details for this saved round are unavailable. Your round and scores are unchanged.'});return false;}
    // Resume supersedes an unfinished directory search/selection. Reusing
    // preview() here used to leave the member on the results list whenever its
    // preview-only busy guard returned false. Manual selection uses open(), so
    // a saved round must use that same authorized map-opening path.
    if(state.busy){generation++;request?.abort();request=null;update({busy:false,searching:false});}
    if(!state.results.includes(course))update({results:[...state.results,course],searched:true,searching:false,busy:false,message:'',searchError:''});
    opened=await this.open(course);
   }
   if(!opened||!current())return false;
   const active=state.map,complete=active?.complete;
   if(!active||!complete||complete.read()?.publicId!==selection.publicId){update({message:'Verified hole details are unavailable. Your round and scores are unchanged.'});return false;}
   let facts=complete.read();
   const sameId=(left:string|number|null|undefined,right:string|number)=>left!==null&&left!==undefined&&String(left)===String(right);
   if(!sameId(facts?.courseId,selection.courseId)){
    if(!complete.selectCourse(selection.courseId)){update({message:'The saved course no longer matches verified course details. Your round and scores are unchanged.'});return false;}
    facts=complete.read();
   }
   const mismatch=()=>{update({message:'The saved course or tee no longer matches verified course details. Your round and scores are unchanged.'});return false;};
   if(!active.selectHole(1))return mismatch();
   facts=complete.read();
   if(facts?.publicId!==selection.publicId)return mismatch();
   if(!sameId(facts?.teeId,selection.teeId)){
    const teeId=facts.teeChoices?.find(value=>sameId(value.id,selection.teeId))?.id??selection.teeId;
    if(!complete.selectTee(teeId))return mismatch();
    facts=complete.read();
   }
   // A paired 18-hole round retains both verified cards, not merely the front tee.
   if(selection.backTeeId!==undefined){
    let nines=readNines(facts);
    if(!nines||nines.fullTeeId!==undefined||!sameId(nines.selected.frontTeeId,selection.teeId))return mismatch();
    if(!sameId(nines.selected.backTeeId,selection.backTeeId)){
     const savedBack=selection.backTeeId;
     const card=nines.back.find(value=>sameId(value.id,savedBack));
     if(!card||!complete.selectTee(card.id))return mismatch();
     facts=complete.read();nines=readNines(facts);
    }
    if(!nines?.complete||!sameId(nines.selected.frontTeeId,selection.teeId)||!sameId(nines.selected.backTeeId,selection.backTeeId))return mismatch();
   }
   if(!sameId(facts?.courseId,selection.courseId)||!facts?.holeNumbers.includes(selection.hole)||!active.selectHole(selection.hole))return mismatch();
   facts=complete.read();
   const expectedTee=selection.hole>=10?selection.backTeeId??selection.teeId:selection.teeId;
   if(facts?.publicId!==selection.publicId||!sameId(facts?.courseId,selection.courseId)||!sameId(facts?.teeId,expectedTee)||facts?.holeNumber!==selection.hole)return mismatch();
   update({view:'satellite',map:active,hidden:false,message:'',resumedSelection:selection});return true;
  },
  back(){if(!current())return;generation++;request?.abort();update({view:'results',busy:false,resumedSelection:null});},
  async visibility(next:'active'|'inactive'){
   const revision=++visibilityRevision;
   if(next==='inactive'){update({hidden:true});return options.geometry.visibility?.(next)??true;}
   const activeMap=state.map;
   const ok=await(options.geometry.visibility?.(next)??Promise.resolve(true));
   if(revision===visibilityRevision&&state.map===activeMap&&current())update({hidden:!ok,message:ok?state.message:'Course authorization is unavailable. Return to nearby results.'});
   return ok;
  },
  leave(){generation++;request?.abort();clearMap('host-exit');update({view:'results',hidden:false,map:null,busy:false,message:'Course session ended. Nearby results are retained.'});},
  background(){clearDiscovery();generation++;request?.abort();clearMap('background');update({hidden:false,map:null,busy:false,message:'Course session cleared when the app entered the background.'});},
  invalidate(){clearDiscovery();options.provider.clearRetained?.();generation++;request?.abort();clearMap('logout');selectedIdentity=null;update({map:null,results:[],selected:null,busy:false,courseOutcomes:{},searchError:'',message:'Member session changed. Sign in to continue.'});},
  dispose(){if(disposed)return;clearDiscovery();options.provider.clearRetained?.();disposed=true;generation++;request?.abort();clearMap('host-exit');options.geometry.dispose();listeners.clear();state=Object.freeze({...state,map:null,results:[],selected:null,busy:false,courseOutcomes:{}});},
 };
}
