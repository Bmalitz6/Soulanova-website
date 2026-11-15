import type {DeliveredGroup} from './realCourseOutline';
export type DeliveredSelection={courseId:string|number;teeId:string|number;hole:number};
export type DeliveredSnapshot=Readonly<{group:DeliveredGroup;selection:DeliveredSelection}>;
// Per-member display state ONLY, not a cache. No storage/fetch/serialization. Original deadline is immutable.
export function createDeliveredCourseState(memberId:string,currentMember:()=>string|null,now=Date.now){
 let value:DeliveredSnapshot|null=null,disposed=false,timer:ReturnType<typeof setTimeout>|undefined;
 const listeners=new Set<()=>void>();const notify=()=>{for(const f of listeners)f();};
 const clear=()=>{if(timer)clearTimeout(timer);timer=undefined;value=null;notify();};
 const valid=()=>!disposed&&currentMember()===memberId&&!!value&&value.group.expiresAt>now();
 return{
  subscribe(f:()=>void){listeners.add(f);return()=>{listeners.delete(f);};},
  getSnapshot:()=>valid()?value:null,
  accept(group:DeliveredGroup,selection:DeliveredSelection){
   if(disposed||currentMember()!==memberId||group.sourceClass!=='STRACKA_INTERNAL'||!Number.isFinite(group.expiresAt)||group.expiresAt<=now()||group.expiresAt>now()+600000)return false;
   const course=group.courses.find(c=>c.id===selection.courseId),tee=course?.tees.find(t=>t.id===selection.teeId);if(!tee?.holes.some(h=>h.number===selection.hole))return false;
   if(timer)clearTimeout(timer);Object.freeze(group);value=Object.freeze({group,selection:Object.freeze({...selection})});timer=setTimeout(clear,Math.max(0,group.expiresAt-now()));notify();return true;
  },
  clear,background:clear,
  dispose(){disposed=true;clear();listeners.clear();},
 };
}
