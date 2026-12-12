import type {DeliveredGroup} from './realCourseOutline';
import type {WatchDeliveryResult} from './watchDemo';
export type DeliveredSelection={courseId:string|number;teeId:string|number;hole:number};
export type DeliveredClearReason='expiry'|'auth-invalidated'|'account-change'|'host-exit'|'end-round'|'disposed';
export type DeliveredDiagnostic=Readonly<{stage:'none'|'published'|'view-mounted'|'map-laid-out'|'navigation-unavailable'|'cleared';reason:DeliveredClearReason|null;at:number|null}>;
export type DeliveredWatch=Readonly<{request:number;hole:number;phase:'verifying'|'pending'|'acknowledged'|'not-acknowledged';reason?:string;at:number}>;
export type DeliveredSnapshot=Readonly<{group:DeliveredGroup;selection:DeliveredSelection;watch?:DeliveredWatch|null}>;
// Per-member RAM only. Diagnostics contain enums/times, never coordinates, IDs, tokens or retained counts.
export function createDeliveredCourseState(memberId:string,currentMember:()=>string|null,now=Date.now){
 let value:DeliveredSnapshot|null=null,disposed=false,suspended=false,timer:ReturnType<typeof setTimeout>|undefined,sequence=0;
 let diagnostic:DeliveredDiagnostic=Object.freeze({stage:'none',reason:null,at:null});
 const listeners=new Set<()=>void>();const notify=()=>{for(const f of listeners)f();};
 const drop=(reason:DeliveredClearReason,emit=true)=>{if(timer)clearTimeout(timer);timer=undefined;if(value){value=null;sequence++;diagnostic=Object.freeze({stage:'cleared',reason,at:now()});if(emit)notify();}};
 const current=()=>{if(value&&(disposed||currentMember()!==memberId||value.group.expiresAt<=now()))drop(disposed?'disposed':currentMember()!==memberId?'account-change':'expiry',false);return value;};
 const equal=(a:DeliveredSelection,b:DeliveredSelection)=>a.courseId===b.courseId&&a.teeId===b.teeId&&a.hole===b.hole;
 return{
  subscribe(f:()=>void){listeners.add(f);return()=>{listeners.delete(f);};},
  // Keep an authorized receipt in memory through ordinary app switching, but
  // never expose it again until the host revalidates the member on foreground.
  getSnapshot:()=>suspended?null:current(),
  getDiagnosticsSnapshot:()=>{current();return diagnostic;},
  accept(group:DeliveredGroup,selection:DeliveredSelection){
   if(disposed||suspended||currentMember()!==memberId||group.sourceClass!=='STRACKA_INTERNAL'||!Number.isFinite(group.expiresAt)||group.expiresAt<=now()||group.expiresAt>now()+600000)return false;
   const course=group.courses.find(c=>c.id===selection.courseId),tee=course?.tees.find(t=>t.id===selection.teeId);if(!tee?.holes.some(h=>h.number===selection.hole))return false;
   const previous=current(),same=previous?.group===group&&equal(previous.selection,selection);
   if(timer)clearTimeout(timer);Object.freeze(group);value=Object.freeze({group,selection:Object.freeze({...selection}),watch:same?previous?.watch??null:null});
   if(previous?.group!==group)diagnostic=Object.freeze({stage:'published',reason:null,at:now()});
   timer=setTimeout(()=>drop('expiry'),Math.max(0,group.expiresAt-now()));notify();return true;
  },
  mark(stage:'view-mounted'|'map-laid-out'){if(!current())return;const rank={'none':0,published:1,'view-mounted':2,'map-laid-out':3,'navigation-unavailable':1,cleared:0};if(rank[stage]<=rank[diagnostic.stage])return;diagnostic=Object.freeze({stage,reason:null,at:now()});notify();},
  navigationFailed(){if(!current())return;diagnostic=Object.freeze({stage:'navigation-unavailable',reason:null,at:now()});notify();},
  watchStart(selection:DeliveredSelection){const v=suspended?null:current();if(!v||!equal(v.selection,selection))return null;const request=++sequence;value=Object.freeze({...v,watch:Object.freeze({request,hole:selection.hole,phase:'verifying',at:now()})});notify();return request;},
  watchSending(request:number){const v=current();if(!v||v.watch?.request!==request)return;value=Object.freeze({...v,watch:Object.freeze({...v.watch,phase:'pending',at:now()})});notify();},
  isWatchCurrent(request:number){return current()?.watch?.request===request;},
  watchComplete(request:number,result:WatchDeliveryResult){const v=current();if(!v||v.watch?.request!==request)return;value=Object.freeze({...v,watch:Object.freeze({request,hole:v.selection.hole,phase:result.accepted?'acknowledged':'not-acknowledged',reason:result.reason,at:now()})});notify();},
  clear:(reason:DeliveredClearReason='end-round')=>{suspended=false;drop(reason);},
  background:()=>{if(disposed||suspended)return;suspended=true;sequence++;if(value?.watch)value=Object.freeze({...value,watch:null});notify();},
  foreground:()=>{if(disposed||!suspended)return false;if(!current())return false;suspended=false;notify();return true;},
  dispose(){disposed=true;drop('disposed');listeners.clear();},
 };
}
export function deliveredClearMessage(d:DeliveredDiagnostic){return d.stage==='cleared'?({expiry:'Course data expired at its original deadline.','auth-invalidated':'Course data cleared at the authentication boundary.','account-change':'Course data cleared after the member account changed.','host-exit':'Course data cleared after leaving SoulGolf.','end-round':'Course data cleared by End Round.',disposed:'Course data cleared when this member view closed.'}[d.reason!]??'Course data cleared.'):'No received course in this session.';}
