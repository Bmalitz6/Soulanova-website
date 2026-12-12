import {createCourseOutlineSession,type CourseOutlineAuthorization} from './courseSession';
import type {HostReview} from './adapter';
import {reviewValid} from './adapter';
import {verifyEnvelope} from './envelope';
import {createOutlineSession,type ClearReason} from './session';
import {fail,LIMITS} from './decode';
export interface GPSNativeBridge {
 gpsPrepare(config:{memberId:string;developmentProjectRef:string}):Promise<{ready:boolean;policy:HostReview;courseAuthorization?:CourseOutlineAuthorization;requiresStatus?:boolean}>;
 gpsReceive(config:{accessToken:string;memberId:string;requestId:string}):Promise<{body:string;envelope:unknown;review:HostReview;peerVerified:boolean;identityVerified:boolean}>;
 gpsStatus?(config:{memberId:string;accessToken:string}):Promise<{active:boolean;validUntil:number}>;
 gpsDiagnostics?():Promise<readonly {event:string;at:number}[]>;
 gpsClear():Promise<unknown>;
 gpsShareEnrollment?(config:{memberId:string;developmentProjectRef:string}):Promise<boolean>;
 gpsImportEnrollment?(config:{memberId:string;developmentProjectRef:string}):Promise<boolean>;
}
export interface GPSHost {
 visibility?:()=> 'active'|'inactive'|'background'|'unknown';
 memberId:string;currentMember:()=>string|null;ownerAllowed:()=>boolean;foreground:()=>boolean;
 verifyMember:()=>Promise<void>;accessToken:()=>Promise<string|null>;now?:()=>number;
}
export function utf8Bytes(text:string):Uint8Array{
 // Bound before allocating encoded bytes; strict surrogate handling, no Node globals.
 if(text.length>LIMITS.httpBytes)return fail('HTTP_INPUT_LIMIT');let size=0;
 for(let i=0;i<text.length;i++){const cp=text.codePointAt(i)!;if(cp>=0xd800&&cp<=0xdfff)return fail('INVALID_GEOMETRY_UTF8');size+=cp<128?1:cp<2048?2:cp<65536?3:4;if(cp>65535)i++;if(size>LIMITS.httpBytes)return fail('HTTP_INPUT_LIMIT');}
 const out=new Uint8Array(size);let at=0;
 for(const c of text){const p=c.codePointAt(0)!;if(p<128)out[at++]=p;else if(p<2048){out[at++]=192|(p>>6);out[at++]=128|(p&63);}else if(p<65536){out[at++]=224|(p>>12);out[at++]=128|((p>>6)&63);out[at++]=128|(p&63);}else{out[at++]=240|(p>>18);out[at++]=128|((p>>12)&63);out[at++]=128|((p>>6)&63);out[at++]=128|(p&63);}}
 return out;
}
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable((value as Record<string,unknown>)[k])).join(',')+'}';return JSON.stringify(value);}
export function createGPSNativeClient(bridge:GPSNativeBridge|null,host:GPSHost){
 const now=host.now??Date.now;let alive=true,generation=0,policy:HostReview|null=null,received:HostReview|null=null,busy=false,used=false,coursePolicy:CourseOutlineAuthorization|null=null,receivedCourse:CourseOutlineAuthorization|null=null,requiresStatus=false,statusUntil=0,statusTimer:ReturnType<typeof setTimeout>|undefined;
 let statusFlight:Promise<boolean>|null=null,statusRevision=0;let suspended=false,resumePending=false;let events:readonly {event:string;at:number}[]=Object.freeze([]);
 const record=(event:string)=>{events=Object.freeze([...events,{event,at:now()}].slice(-16));};
 const identityAllowed=()=>alive&&host.currentMember()===host.memberId&&host.ownerAllowed();
 const inactiveNow=()=>suspended||host.visibility?.()==='inactive';
 const allowed=()=>identityAllowed()&&host.foreground()&&!inactiveNow();
 const retainAllowed=()=>identityAllowed()&&(host.foreground()||(inactiveNow()&&requiresStatus&&(received??policy)?.sourceClass==='SCHEMA_FIXTURE'&&now()<statusUntil));
 const single=createOutlineSession(()=>retainAllowed()?received:null,now);
 let course=createCourseOutlineSession(()=>retainAllowed()?receivedCourse:null,now);
 const listeners=new Set<()=>void>(),notify=()=>{const d=coursePolicy?course.diagnostic():single.diagnostic();if(d.reason&&events.at(-1)?.event!=='source-'+d.reason)record('source-'+d.reason);for(const fn of listeners)fn();};single.subscribe(notify);let unsubscribeCourse=course.subscribe(notify);
 const leaseCurrent=()=>!requiresStatus||now()<statusUntil;
 const session={subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},read:()=>{const current=coursePolicy?course:single;if(!identityAllowed())return current.read();return !inactiveNow()&&!resumePending&&host.foreground()&&leaseCurrent()?current.read():null;},diagnostic:()=>coursePolicy?course.diagnostic():single.diagnostic(),clear:(reason:ClearReason='end-round')=>{single.clear(reason);course.clear(reason);},accept:(bytes:Uint8Array,envelope?:unknown)=>coursePolicy?course.accept(bytes,envelope):single.accept(bytes,envelope),dispose:()=>{single.dispose();course.dispose();}};
 const clear=(reason:ClearReason)=>{generation++;record('clear-'+reason);suspended=resumePending=false;if(statusTimer)clearTimeout(statusTimer);statusTimer=undefined;statusUntil=0;policy=received=null;receivedCourse=null;used=false;session.clear(reason);void bridge?.gpsClear().catch(()=>{});};
 const verify=async()=>{if(!allowed()||!bridge)return fail('GPS_OWNER_REQUIRED');await host.verifyMember();if(!allowed())return fail('GPS_MEMBER_CHANGED');};
 const enrollmentAction=async(kind:'share'|'import')=>{clear('host-change');await verify();const method=kind==='share'?bridge?.gpsShareEnrollment:bridge?.gpsImportEnrollment;if(!method)return fail('GPS_UPDATE_REQUIRED');const result=await method.call(bridge,{memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe'});return result===true;};
 const refreshStatus=():Promise<boolean>=>{
  if(!requiresStatus||busy||inactiveNow())return Promise.resolve(true);if(statusFlight)return statusFlight;statusFlight=(async()=>{const start=generation;
  try{await verify();const token=await host.accessToken();if(!token||!bridge?.gpsStatus||start!==generation)return fail('GPS_STATUS_REQUIRED');const result=await bridge.gpsStatus({memberId:host.memberId,accessToken:token});await verify();if(start!==generation||!result.active||!Number.isSafeInteger(result.validUntil)||result.validUntil<=now()||result.validUntil>now()+30000)return fail('GPS_STATUS_REQUIRED');statusUntil=result.validUntil;if(statusTimer)clearTimeout(statusTimer);statusTimer=setTimeout(()=>clear('status-expired'),Math.max(0,statusUntil-now()));statusRevision++;record('status-pass');notify();return true;}
  catch{if(start===generation&&inactiveNow()&&identityAllowed()&&leaseCurrent()){record('status-interrupted');return true;}if(start===generation)clear('status-unavailable');return false;}finally{statusFlight=null;}
 })();return statusFlight;
 };
 const visibility=async(state:'active'|'inactive'|'background'|'unknown')=>{
  record('app-'+state);
  if(state==='inactive'){suspended=true;resumePending=true;if(!retainAllowed()){clear('background');return false;}notify();return true;}
  if(state!=='active'){clear('background');return false;}
  suspended=false;if(!resumePending){notify();return true;}const start=generation;
  if((received??policy)&&((received??policy)!.displayUntil<=now())){clear('expiry');return false;}if(!policy||!leaseCurrent()){clear('status-expired');return false;}
  const before=statusRevision;let ok=await refreshStatus();if(ok&&before===statusRevision&&!inactiveNow()&&start===generation)ok=await refreshStatus();if(start!==generation||inactiveNow())return false;
  if(!ok||!allowed()){clear('status-unavailable');return false;}resumePending=false;record('resume-authorized');notify();return true;
 };
 return{session,refreshStatus,visibility,getDiagnostics:()=>events,async nativeDiagnostics(){const values=await bridge?.gpsDiagnostics?.();return (values??[]).filter(v=>Number.isSafeInteger(v.at)&&/^[a-z-]{1,48}$/.test(v.event)).slice(-16);},authorizedHoleNumbers:()=>allowed()&&!resumePending&&leaseCurrent()&&coursePolicy?course.authorizedHoleNumbers():[],selectHole:(number:number)=>allowed()&&!resumePending&&leaseCurrent()&&!!coursePolicy&&course.selectHole(number),shareEnrollment:()=>enrollmentAction('share'),importEnrollment:()=>enrollmentAction('import'),
  async prepare(){if(busy)return fail('GPS_BUSY');const revision=++generation;if(statusTimer)clearTimeout(statusTimer);statusTimer=undefined;statusUntil=0;policy=received=null;receivedCourse=null;session.clear('host-change');unsubscribeCourse();course.dispose();course=createCourseOutlineSession(()=>retainAllowed()?receivedCourse:null,now);unsubscribeCourse=course.subscribe(notify);coursePolicy=null;await verify();if(revision!==generation||!allowed())return fail('GPS_SCOPE_CHANGED');const result=await bridge!.gpsPrepare({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe'});if(revision!==generation||!allowed())return fail('GPS_SCOPE_CHANGED');if(!result.ready||!reviewValid(result.policy,now())||result.policy.binding.memberScope!==host.memberId||result.policy.sourceClass!=='SCHEMA_FIXTURE'||!result.policy.publicId.startsWith('SYNTHETIC-'))return fail('GPS_REVIEW_UNAVAILABLE');requiresStatus=result.requiresStatus===true;statusUntil=0;if(requiresStatus&&!bridge?.gpsStatus)return fail('GPS_NATIVE_UPDATE_REQUIRED');policy=result.policy;coursePolicy=result.courseAuthorization??null;if(coursePolicy&&stable(coursePolicy.acquisition)!==stable(policy))return fail('GPS_COURSE_SCOPE_MISMATCH');used=false;if(requiresStatus&&!await refreshStatus())return fail('GPS_STATUS_REQUIRED');return{displayUntil:policy!.displayUntil};},
  async receive(){if(busy||used||!leaseCurrent()||!policy||!reviewValid(policy,now()))return fail('GPS_PREPARE_REQUIRED');const start=generation,expected=policy;busy=true;let bytes:Uint8Array|undefined;try{
   await verify();if(start!==generation||!allowed())return fail('GPS_SCOPE_CHANGED');const accessToken=await host.accessToken();if(!accessToken||start!==generation||!allowed())return fail('GPS_MEMBER_CHANGED');
   used=true;record('receive-start');const result=await bridge!.gpsReceive({accessToken,memberId:host.memberId,requestId:'native-outline-fixture-once'});
   await verify();if(start!==generation||!allowed()||!leaseCurrent()||!result.peerVerified||!result.identityVerified)return fail('GPS_NATIVE_RECEIPT_REQUIRED');
   const h=result.review;
   // Native authenticates timestamps; JS independently constrains all remaining review/policy fields.
   const expectedPolicy={...expected,fetchedAt:h.fetchedAt,displayUntil:h.displayUntil};
   if(stable(h)!==stable(expectedPolicy)||h.fetchedAt<expected.fetchedAt||h.displayUntil>expected.displayUntil||!reviewValid(h,now()))return fail('GPS_RECEIPT_SCOPE_MISMATCH');
   verifyEnvelope(result.envelope,h,now());received=h;receivedCourse=coursePolicy?{...coursePolicy,acquisition:h,permittedHoles:coursePolicy.permittedHoles.map(review=>({...review,fetchedAt:h.fetchedAt,displayUntil:h.displayUntil}))}:null;bytes=utf8Bytes(result.body);
   if(!session.accept(bytes,result.envelope))return fail('GPS_GEOMETRY_REJECTED');record('receive-complete');notify();return true;
  }catch{received=null;session.clear('invalid-input');return false;}finally{bytes?.fill(0);busy=false;}},
  clear,courseChanged:()=>clear('host-change'),dispose(){alive=false;clear('disposed');session.dispose();},
 };
}
