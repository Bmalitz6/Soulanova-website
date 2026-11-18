import {verifyCourseEnvelope,type CourseProof} from './courseEnvelope';
import type {HoleOutlinesV1} from './contract';
import {freezeDeep,normalizeDecodedOutlines,reviewValid,type HostReview} from './adapter';
import {verifyEnvelope} from './envelope';
import {LIMITS,decodeGPSBytes} from './decode';
import type {ClearReason} from './session';
// This authority must be minted by a separately reviewed native/course-wide host contract.
// A Hole1 grant, response rows, or UI selection alone can NEVER create this authority.
export type CourseOutlineAuthorization=Readonly<{
 scope:'soulgolf.course-outline-ram.v1';courseReviewEvidence:string;courseProof?:CourseProof;
 acquisition:HostReview;permittedHoles:readonly HostReview[];
}>;
function stable(v:unknown):string{if(Array.isArray(v))return '['+v.map(stable).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable((v as Record<string,unknown>)[k])).join(',')+'}';return JSON.stringify(v);}
function valid(a:CourseOutlineAuthorization,time:number):boolean{
 try{
  if(a.scope!=='soulgolf.course-outline-ram.v1'||typeof a.courseReviewEvidence!=='string'||!a.courseReviewEvidence.trim()||a.courseReviewEvidence.length>256||!reviewValid(a.acquisition,time)||a.permittedHoles.length!==18)return false;
  const ids=new Set<number>(),numbers=new Set<number>(),original=a.acquisition;
  for(const h of a.permittedHoles){
   if(!reviewValid(h,time)||ids.has(h.selection.holeId)||numbers.has(h.selection.holeNumber)||h.selection.holeNumber>18)return false;
   const omitSelection=(v:HostReview)=>({sourceClass:v.sourceClass,publicId:v.publicId,binding:v.binding,fetchedAt:v.fetchedAt,displayUntil:v.displayUntil,licenseUntil:v.licenseUntil,grantUntil:v.grantUntil,hostUntil:v.hostUntil,revision:v.revision,attribution:v.attribution,sourceLayoutIndex:v.selection.sourceLayoutIndex,sourceLayoutId:v.selection.sourceLayoutId});
   if(stable(omitSelection(h))!==stable(omitSelection(original)))return false;
   ids.add(h.selection.holeId);numbers.add(h.selection.holeNumber);
  }
  return a.permittedHoles.some(h=>stable(h.selection)===stable(original.selection));
 }catch{return false;}
}
export function createCourseOutlineSession(readVerifiedCourse:()=>CourseOutlineAuthorization|null,now=Date.now){
 let source:Readonly<ReturnType<typeof decodeGPSBytes>>|null=null,decodeCount=0,view:HoleOutlinesV1|null=null,authKey='',sealed=false,disposed=false,last=now(),timer:ReturnType<typeof setTimeout>|undefined;
 let reason:ClearReason|null=null,issue:string|null=null,deadline=0;
 const listeners=new Set<()=>void>();const notify=()=>{for(const fn of listeners)fn();};
 const clear=(why:ClearReason,emit=true)=>{if(timer)clearTimeout(timer);timer=undefined;source=null;view=null;authKey='';deadline=0;reason=why;if(emit)notify();};
 const context=()=>{const time=now();if(!Number.isSafeInteger(time)||time<last){clear('clock',false);return null;}last=time;if(disposed)return null;let a:CourseOutlineAuthorization|null;try{a=readVerifiedCourse();}catch{a=null;}return a&&valid(a,time)?a:null;};
 const current=()=>{const a=context();if(source&&(!a||stable(a)!==authKey)){clear(deadline&&last>=deadline?'expiry':'host-change',false);return null;}return a;};
 const select=(number:number)=>{
  const a=current(),h=a?.permittedHoles.find(v=>v.selection.holeNumber===number);if(!source||!a||!h){view=null;issue='HOLE_NOT_AUTHORIZED';notify();return false;}
  try{const next=normalizeDecodedOutlines(source,h,last,!!a.courseProof);const after=current();if(!after||!source||stable(after)!==authKey){view=null;return false;}view=next;reason=null;issue=null;notify();return true;}
  catch(error){view=null;issue=error instanceof Error&&error.message==='NO_REVIEWED_SOURCE_CHAINS'?'HOLE_GEOMETRY_UNAVAILABLE':'INVALID_GEOMETRY';notify();return false;}
 };
 return{
  subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
  read(){current();return view;},
  accept(input:Uint8Array,envelope?:unknown){
   if(sealed||disposed||input.length>LIMITS.httpBytes)return false;const a=context();if(!a)return false;
   try{if(a.courseProof)verifyCourseEnvelope(envelope,a.acquisition,a.courseProof);else verifyEnvelope(envelope,a.acquisition,last);}catch{return false;}
   sealed=true;const snapshot=freezeDeep(JSON.parse(JSON.stringify(a)) as CourseOutlineAuthorization);authKey=stable(snapshot);deadline=snapshot.acquisition.displayUntil;
   try{source=Object.freeze(decodeGPSBytes(input));decodeCount++;}catch{clear('invalid-input');return false;}
   if(!select(snapshot.acquisition.selection.holeNumber)&&!(snapshot.courseProof&&issue==='HOLE_GEOMETRY_UNAVAILABLE')){clear('invalid-input');return false;}
   // Scheduled once. Hole changes never renew/replace the original acquisition deadline.
   timer=setTimeout(()=>clear('expiry'),Math.min(2147483647,Math.max(0,snapshot.acquisition.displayUntil-last)));return true;
  },
  selectHole:select,
  authorizedHoleNumbers(){const a=current();return source&&a?a.permittedHoles.map(h=>h.selection.holeNumber).sort((x,y)=>x-y):[];},
  diagnostic(){current();return{state:view?'available':'unavailable',reason,issue,decodeCount};},
  clear:(why:ClearReason='end-round')=>clear(why),
  dispose(){disposed=true;clear('disposed');listeners.clear();},
 };
}
