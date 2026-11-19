import type {DiscoveryCourse,TeeCourseDiscoveryProvider,TeeFilters} from '../canonical/src/domain/teeTimes/types';
import {initialFilters} from '../canonical/src/domain/teeTimes/types';
import type {CompleteCourseSession} from '../completeCourse/session';
import type {OutlineSession} from '../outlinesV1/session';
export type CourseEvent={stage:'receive-start'|'received'|'accepted'|'attached'|'display'|'render-ready'|'render-layout'|'render-failed'|'hole-selected'|'inactive'|'resumed'|'clear';reason:'none'|'course-change'|'background'|'logout'|'host-exit'|'end-round'|'expiry'|'status-expired'|'status-unavailable'|'host-changed'|'clock'|'source-rejected'|'disposed'|'hole-camera-unavailable'|'native-background'|'native-clear'};
export type CourseMapSession={recordEvent?:(event:CourseEvent)=>void;session:OutlineSession;complete?:CompleteCourseSession&{readHole?:(n:number)=>import('../completeCourse/session').CompleteHoleView|null};readFix?:(signal?:AbortSignal)=>Promise<import('../canonical/src/domain/types').Fix>;holes:()=>number[];selectHole:(hole:number)=>boolean;clear:()=>void;dispose:()=>void;classification:'STRACKA_INTERNAL'|'LOCAL_TEST_FIXTURE';courseName:string;coverage?:readonly {holeNumber:number;sourceChainCount:number}[]};
export type GeometryReadiness=Readonly<{ready:boolean;reason:string;ticket?:string;requestUsed?:boolean}>;
export interface CourseGeometryGateway{customerReceive?:boolean;readiness(course:DiscoveryCourse):Promise<GeometryReadiness>;receive(course:DiscoveryCourse,ticket:string):Promise<CourseMapSession>;clear():void;dispose():void;visibility?(state:'active'|'inactive'):Promise<boolean>;}
export type CourseFlowSnapshot=Readonly<{view:'results'|'map'|'satellite';hidden:boolean;radiusAvailable:boolean;filters:TeeFilters;results:readonly DiscoveryCourse[];busy:boolean;searched:boolean;message:string;searchError:string;selected:DiscoveryCourse|null;map:CourseMapSession|null;courseOutcomes:Readonly<Record<string,string>>}>;
// UI owns no course IDs, provider credentials or grants. Native must bind discovery -> protected policy.
export function createMemberCourseFlow(options:{member:string;currentMember:()=>string|null;verify:()=>Promise<unknown>;foreground:()=>boolean;provider:TeeCourseDiscoveryProvider;nearby:(signal?:AbortSignal)=>Promise<{latitude:number;longitude:number}>;geometry:CourseGeometryGateway;nearbyPermitted?:()=>Promise<boolean>}){
 let selectedIdentity:string|null=null;
 const identity=(course:DiscoveryCourse)=>JSON.stringify([options.member,course.source,course.key,typeof course.course?.id,course.course?.id??null]);
 let automaticNearbyPending=false;
 let locationPending:Promise<{latitude:number;longitude:number}>|null=null;
 const nearbyOrigin=async(signal:AbortSignal)=>{const preceding=locationPending;if(preceding)try{await preceding;}catch{/* prior request releases its lease in finally */}if(signal.aborted||!current())throw Error('Nearby search cancelled.');const pending=options.nearby(signal);locationPending=pending;try{return await pending;}finally{if(locationPending===pending)locationPending=null;}};
 let disposed=false,generation=0,request:AbortController|null=null;const used=new Set<string>(),listeners=new Set<()=>void>();
 let state:CourseFlowSnapshot=Object.freeze({view:'results',hidden:false,radiusAvailable:options.provider.id!=='STRACKA-free-discovery',filters:initialFilters(),results:[],busy:false,searched:false,message:'',searchError:'',selected:null,map:null,courseOutcomes:{}});
 const current=()=>!disposed&&options.currentMember()===options.member;
 const update=(patch:Partial<CourseFlowSnapshot>)=>{state=Object.freeze({...state,...patch});for(const fn of listeners)fn();};
 const clearMap=(reason:CourseEvent['reason']='course-change')=>{state.map?.recordEvent?.({stage:'clear',reason});state.map?.dispose();options.geometry.clear();};
 const verify=async()=>{if(!current()||!options.foreground())throw Error('Sign in and return to SoulGolf.');await options.verify();if(!current()||!options.foreground())throw Error('Member or app state changed.');};
 const search=async(nearby:boolean,replace=false)=>{
  if((state.busy&&!replace)||!current())return false;const revision=++generation;request?.abort();const controller=new AbortController();request=controller;update({busy:true,message:'',searchError:''});
  try{await verify();const filters={...state.filters};const result=nearby?await(async()=>{if(!options.provider.searchNearby)throw Error('Nearby discovery unavailable. Use city or ZIP.');const origin=await nearbyOrigin(controller.signal);await verify();if(controller.signal.aborted||revision!==generation)throw Error('Search cancelled.');return options.provider.searchNearby(filters,origin,controller.signal);})():await options.provider.search(filters,controller.signal);
   await verify();if(revision!==generation||controller.signal.aborted)return false;update({results:result.courses,view:'results',searched:true,message:result.note});return true;
  }catch(e){if(current()&&revision===generation&&!controller.signal.aborted)update({searched:true,message:'',searchError:e instanceof Error?e.message:'Course search unavailable.'});return false;}finally{if(current()&&revision===generation)update({busy:false});}
 };
 const locked:CourseFlowSnapshot=Object.freeze({view:'results',hidden:false,radiusAvailable:options.provider.id!=='STRACKA-free-discovery',filters:initialFilters(),results:[],busy:false,searched:false,message:'Sign in to continue.',searchError:'',selected:null,map:null,courseOutcomes:{}});
 return {getSnapshot:()=>!disposed&&options.currentMember()===options.member?state:locked,subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
  edit(patch:Partial<Pick<TeeFilters,'location'|'courseName'|'radiusMiles'>>){if(state.busy)return;update({filters:{...state.filters,...patch}});},browseVerifiedDirectory(){if(!current()||state.busy)return;const result=options.provider.directory();update({results:result.courses,view:'results',searched:true,searchError:'',message:result.note});},async searchNearbyIfPermitted(){if(automaticNearbyPending||state.busy||!current()||!options.foreground()||!options.nearbyPermitted)return false;automaticNearbyPending=true;try{if(!await options.nearbyPermitted()||!current()||!options.foreground()||state.busy)return false;update({filters:{...state.filters,courseName:'',location:''}});return await search(true);}catch{return false;}finally{automaticNearbyPending=false;}},
  refreshNearby(radiusMiles?:5|10|25|50){if(!current()||!options.foreground())return Promise.resolve(false);update({filters:{...state.filters,courseName:'',location:'',...(radiusMiles?{radiusMiles}:{})}});return search(true,true);},searchNearby:()=>search(true),searchPlace:()=>search(false),
  async preview(course:DiscoveryCourse){
   if(state.busy||!current()||!state.results.includes(course))return false;
   const revision=++generation;try{await verify();if(revision!==generation)return false;
    const courseIdentity=identity(course),same=selectedIdentity===courseIdentity;let reusable=same?state.map:null;
    if(!same)clearMap();selectedIdentity=courseIdentity;
    // A course selection always starts Hole 1, even if a valid RAM session previously showed another hole.
    if(reusable){if(reusable.holes().includes(1))reusable.selectHole(1);else if(!(reusable.complete?reusable.complete.read():reusable.session.read())){clearMap();reusable=null;}}
    update({view:'satellite',selected:course,map:reusable,hidden:false,message:''});
    if(!reusable&&options.geometry.customerReceive){
     update({busy:true});let receivedCandidate:CourseMapSession|null=null;try{const ready=await options.geometry.readiness(course);await verify();if(revision!==generation)return false;
      if(ready.ready&&ready.ticket&&!used.has(ready.ticket)){used.add(ready.ticket);update({courseOutcomes:{...state.courseOutcomes,[course.key]:'Course request started. No automatic repeat is permitted.'}});const received=await options.geometry.receive(course,ready.ticket);receivedCandidate=received;await verify();if(revision!==generation){received.dispose();return false;}received.recordEvent?.({stage:'attached',reason:'none'});update({map:received,message:'',courseOutcomes:{...state.courseOutcomes,[course.key]:'Course received. Reopen only while the original in-memory session remains available.'}});receivedCandidate=null;}
      else update({message:ready.ready?'This authorization was already attempted. Satellite viewing remains available.':ready.reason,...(ready.requestUsed?{courseOutcomes:{...state.courseOutcomes,[course.key]:ready.reason}}:{})});
     }catch(error){receivedCandidate?.dispose();if(current()&&revision===generation)update({message:error instanceof Error?error.message:'Course references unavailable. No automatic retry.'});}finally{if(current()&&revision===generation)update({busy:false});}
    }return true;
   }catch{return false;}
  },
  async open(course:DiscoveryCourse){
   if(state.busy||!current()||!state.results.includes(course))return false;
   const revision=++generation;update({busy:true});
   try{await verify();if(revision!==generation)return false;}catch{if(current()&&revision===generation)update({busy:false});return false;}
   if(selectedIdentity===identity(course)&&state.map&&(state.map.complete?state.map.complete.read():state.map.session.read())){state.map.holes().includes(1)&&state.map.selectHole(1);update({selected:course,view:'map',busy:false});return true;}
   clearMap();selectedIdentity=identity(course);update({busy:true,map:null,selected:course,message:''});
   let candidate:CourseMapSession|null=null;try{await verify();const readiness=await options.geometry.readiness(course);await verify();if(revision!==generation)return false;if(!readiness.ready||!readiness.ticket){const message=readiness.reason||'Course maps are not available for this course.';update({message,...(readiness.requestUsed?{courseOutcomes:{...state.courseOutcomes,[course.key]:message}}:{})});return false;}
    if(used.has(readiness.ticket)){update({message:'This course request has already been used. No automatic download was made.'});return false;}
    used.add(readiness.ticket);update({courseOutcomes:{...state.courseOutcomes,[course.key]:'Course request started. No automatic repeat is permitted.'}});const map=await options.geometry.receive(course,readiness.ticket);candidate=map;await verify();if(revision!==generation){map.dispose();return false;}if(!map.complete&&map.holes().length!==18){map.dispose();throw Error('Complete eighteen-hole source geometry was not received. No automatic retry.');}map.recordEvent?.({stage:'attached',reason:'none'});update({view:'map',hidden:false,map,message:'',courseOutcomes:{...state.courseOutcomes,[course.key]:'Course received. Reopen only while the original in-memory session remains available.'}});candidate=null;return true;
   }catch(e){candidate?.dispose();if(current()&&revision===generation){const message=e instanceof Error?e.message:'Course delivery unavailable. No automatic retry.';update({message,courseOutcomes:{...state.courseOutcomes,...(Object.hasOwn(state.courseOutcomes,course.key)?{[course.key]:'Course request attempted; display failed: '+message+' No repeat download will be made.'}:{})}});}return false;}finally{if(current()&&revision===generation)update({busy:false});}
  },
  back(){if(!current())return;generation++;request?.abort();update({view:'results',busy:false});},
  async visibility(next:'active'|'inactive'){if(next==='inactive'){update({hidden:true});return options.geometry.visibility?.(next)??true;}const ok=await(options.geometry.visibility?.(next)??Promise.resolve(true));if(current())update({hidden:!ok,message:ok?state.message: 'Course authorization is unavailable. Return to nearby results.'});return ok;},
  leave(){generation++;request?.abort();clearMap('host-exit');update({view:'results',hidden:false,map:null,busy:false,message:'Course session ended. Nearby results are retained.'});},
  background(){generation++;request?.abort();clearMap('background');update({hidden:false,map:null,busy:false,message:'Course session cleared when the app entered the background.'});},
  invalidate(){generation++;request?.abort();clearMap('logout');selectedIdentity=null;update({map:null,results:[],selected:null,busy:false,courseOutcomes:{},searchError:'',message:'Member session changed. Sign in to continue.'});},
  dispose(){if(disposed)return;disposed=true;generation++;request?.abort();clearMap('host-exit');options.geometry.dispose();listeners.clear();state=Object.freeze({...state,map:null,results:[],selected:null,busy:false,courseOutcomes:{}});},
 };
}
