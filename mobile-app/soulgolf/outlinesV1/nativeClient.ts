import {createCourseOutlineSession,type CourseOutlineAuthorization} from './courseSession';
import type {HostReview} from './adapter';
import {reviewValid} from './adapter';
import {verifyEnvelope} from './envelope';
import {createOutlineSession,type ClearReason} from './session';
import {fail,LIMITS} from './decode';
export interface GPSNativeBridge {
 gpsPrepare(config:{memberId:string;developmentProjectRef:string}):Promise<{ready:boolean;policy:HostReview;courseAuthorization?:CourseOutlineAuthorization}>;
 gpsReceive(config:{accessToken:string;memberId:string;requestId:string}):Promise<{body:string;envelope:unknown;review:HostReview;peerVerified:boolean;identityVerified:boolean}>;
 gpsClear():Promise<unknown>;
 gpsShareEnrollment?(config:{memberId:string;developmentProjectRef:string}):Promise<boolean>;
 gpsImportEnrollment?(config:{memberId:string;developmentProjectRef:string}):Promise<boolean>;
}
export interface GPSHost {
 memberId:string;currentMember:()=>string|null;ownerAllowed:()=>boolean;foreground:()=>boolean;
 verifyMember:()=>Promise<void>;accessToken:()=>Promise<string|null>;now?:()=>number;
}
function utf8Bytes(text:string):Uint8Array{
 // Bound before allocating encoded bytes; strict surrogate handling, no Node globals.
 if(text.length>LIMITS.httpBytes)return fail('HTTP_INPUT_LIMIT');let size=0;
 for(let i=0;i<text.length;i++){const cp=text.codePointAt(i)!;if(cp>=0xd800&&cp<=0xdfff)return fail('INVALID_GEOMETRY_UTF8');size+=cp<128?1:cp<2048?2:cp<65536?3:4;if(cp>65535)i++;if(size>LIMITS.httpBytes)return fail('HTTP_INPUT_LIMIT');}
 const out=new Uint8Array(size);let at=0;
 for(const c of text){const p=c.codePointAt(0)!;if(p<128)out[at++]=p;else if(p<2048){out[at++]=192|(p>>6);out[at++]=128|(p&63);}else if(p<65536){out[at++]=224|(p>>12);out[at++]=128|((p>>6)&63);out[at++]=128|(p&63);}else{out[at++]=240|(p>>18);out[at++]=128|((p>>12)&63);out[at++]=128|((p>>6)&63);out[at++]=128|(p&63);}}
 return out;
}
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable((value as Record<string,unknown>)[k])).join(',')+'}';return JSON.stringify(value);}
export function createGPSNativeClient(bridge:GPSNativeBridge|null,host:GPSHost){
 const now=host.now??Date.now;let alive=true,generation=0,policy:HostReview|null=null,received:HostReview|null=null,busy=false,used=false,coursePolicy:CourseOutlineAuthorization|null=null,receivedCourse:CourseOutlineAuthorization|null=null;
 const allowed=()=>alive&&host.currentMember()===host.memberId&&host.ownerAllowed()&&host.foreground();
 const single=createOutlineSession(()=>allowed()?received:null,now);
 let course=createCourseOutlineSession(()=>allowed()?receivedCourse:null,now);
 const listeners=new Set<()=>void>(),notify=()=>{for(const fn of listeners)fn();};single.subscribe(notify);let unsubscribeCourse=course.subscribe(notify);
 const session={subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},read:()=>coursePolicy?course.read():single.read(),diagnostic:()=>coursePolicy?course.diagnostic():single.diagnostic(),clear:(reason:ClearReason='end-round')=>{single.clear(reason);course.clear(reason);},accept:(bytes:Uint8Array,envelope?:unknown)=>coursePolicy?course.accept(bytes,envelope):single.accept(bytes,envelope),dispose:()=>{single.dispose();course.dispose();}};
 const clear=(reason:ClearReason)=>{generation++;policy=received=null;receivedCourse=null;used=false;session.clear(reason);void bridge?.gpsClear().catch(()=>{});};
 const verify=async()=>{if(!allowed()||!bridge)return fail('GPS_OWNER_REQUIRED');await host.verifyMember();if(!allowed())return fail('GPS_MEMBER_CHANGED');};
 const enrollmentAction=async(kind:'share'|'import')=>{await verify();const method=kind==='share'?bridge?.gpsShareEnrollment:bridge?.gpsImportEnrollment;if(!method)return fail('GPS_UPDATE_REQUIRED');const result=await method.call(bridge,{memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe'});return result===true;};
 return{session,authorizedHoleNumbers:()=>coursePolicy?course.authorizedHoleNumbers():[],selectHole:(number:number)=>!!coursePolicy&&course.selectHole(number),shareEnrollment:()=>enrollmentAction('share'),importEnrollment:()=>enrollmentAction('import'),
  async prepare(){if(busy)return fail('GPS_BUSY');const revision=++generation;policy=received=null;receivedCourse=null;session.clear('host-change');unsubscribeCourse();course.dispose();course=createCourseOutlineSession(()=>allowed()?receivedCourse:null,now);unsubscribeCourse=course.subscribe(notify);coursePolicy=null;await verify();if(revision!==generation||!allowed())return fail('GPS_SCOPE_CHANGED');const result=await bridge!.gpsPrepare({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe'});if(revision!==generation||!allowed())return fail('GPS_SCOPE_CHANGED');if(!result.ready||!reviewValid(result.policy,now())||result.policy.binding.memberScope!==host.memberId||result.policy.sourceClass!=='SCHEMA_FIXTURE'||!result.policy.publicId.startsWith('SYNTHETIC-'))return fail('GPS_REVIEW_UNAVAILABLE');policy=result.policy;coursePolicy=result.courseAuthorization??null;if(coursePolicy&&stable(coursePolicy.acquisition)!==stable(policy))return fail('GPS_COURSE_SCOPE_MISMATCH');used=false;return{displayUntil:policy.displayUntil};},
  async receive(){if(busy||used||!policy||!reviewValid(policy,now()))return fail('GPS_PREPARE_REQUIRED');const start=generation,expected=policy;busy=true;let bytes:Uint8Array|undefined;try{
   await verify();if(start!==generation||!allowed())return fail('GPS_SCOPE_CHANGED');const accessToken=await host.accessToken();if(!accessToken||start!==generation||!allowed())return fail('GPS_MEMBER_CHANGED');
   used=true;const result=await bridge!.gpsReceive({accessToken,memberId:host.memberId,requestId:'native-outline-fixture-once'});
   await verify();if(start!==generation||!allowed()||!result.peerVerified||!result.identityVerified)return fail('GPS_NATIVE_RECEIPT_REQUIRED');
   const h=result.review;
   // Native authenticates timestamps; JS independently constrains all remaining review/policy fields.
   const expectedPolicy={...expected,fetchedAt:h.fetchedAt,displayUntil:h.displayUntil};
   if(stable(h)!==stable(expectedPolicy)||h.fetchedAt<expected.fetchedAt||h.displayUntil>expected.displayUntil||!reviewValid(h,now()))return fail('GPS_RECEIPT_SCOPE_MISMATCH');
   verifyEnvelope(result.envelope,h,now());received=h;receivedCourse=coursePolicy?{...coursePolicy,acquisition:h,permittedHoles:coursePolicy.permittedHoles.map(review=>({...review,fetchedAt:h.fetchedAt,displayUntil:h.displayUntil}))}:null;bytes=utf8Bytes(result.body);
   if(!session.accept(bytes,result.envelope))return fail('GPS_GEOMETRY_REJECTED');return true;
  }catch{received=null;session.clear('invalid-input');return false;}finally{bytes?.fill(0);busy=false;}},
  clear,courseChanged:()=>clear('host-change'),dispose(){alive=false;clear('disposed');session.dispose();},
 };
}
