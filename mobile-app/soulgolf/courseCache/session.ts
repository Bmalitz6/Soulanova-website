import {projectCacheHole,type NativeCacheView} from './view';
import type {CompleteCourseSession,CompleteHoleView,SourceId} from '../completeCourse/session';
/** New cache read authority. Never constructs or extends a transient CompleteAuthority. */
export function createCacheViewSession(initial:NativeCacheView,binding:()=>{member:string;installation:string}|null,now=Date.now,onSelection?:(value:{courseId?:SourceId;teeId?:SourceId;holeNumber:number})=>void):CompleteCourseSession&{renew:(next:NativeCacheView)=>boolean}{
 let frame:NativeCacheView|null=initial,view:CompleteHoleView|null=null,course:SourceId|undefined,tee:SourceId|undefined,hole=1,issue:string|null=null,disposed=false,last=now(),timer:ReturnType<typeof setTimeout>|undefined;
 const listeners=new Set<()=>void>(),notify=()=>{for(const fn of listeners)fn();};
 const clear=(reason:string)=>{clearTimeout(timer);frame=null;view=null;issue=reason;notify();};
 const current=()=>{const time=now(),b=binding();if(time<last){clear('CLOCK');return false;}last=time;if(disposed||!frame)return false;if(!b||b.member!==frame.memberScope||b.installation!==frame.installationScope){clear('MEMBER_OR_DEVICE_CHANGED');return false;}if(time>=Math.min(frame.cacheExpiresAt,frame.accessValidUntil)){clear('CACHE_READ_SUSPENDED');return false;}return true;};
 const publish=()=>{if(!current()||!frame)return false;view=projectCacheHole(frame,frame.memberScope,frame.installationScope,hole,{courseId:course,teeId:tee},now());notify();if(view)onSelection?.({courseId:course,teeId:tee,holeNumber:hole});return!!view;};
 if(initial.selection){course=initial.selection.courseId;tee=initial.selection.teeId;hole=initial.selection.holeNumber;}
 const courses=[...new Set(initial.normalized.teeCards.map(t=>t.courseId))];if(!initial.selection&&courses.length===1){course=courses[0];const cards=initial.normalized.teeCards.filter(t=>t.courseId===course);if(cards.length===1)tee=cards[0].teeId;}
 const arm=()=>{if(!frame)return;timer=setTimeout(()=>{if(current())arm();},Math.max(0,Math.min(2147000000,Math.min(frame.cacheExpiresAt,frame.accessValidUntil)-now())));};
 publish();arm();
 return{
  renew(next){if(disposed||next.memberScope!==initial.memberScope||next.installationScope!==initial.installationScope||next.publicId!==initial.publicId||next.originalFetchedAt!==initial.originalFetchedAt||next.cacheExpiresAt!==initial.cacheExpiresAt)return false;clearTimeout(timer);frame=next;issue=null;const ok=publish();arm();return ok;},
  read:()=>current()?view:null,subscribe(fn){listeners.add(fn);return()=>{listeners.delete(fn);};},accept(){return false;},
  selectHole(n){if(!current()||!frame?.normalized.holes.some(h=>h.holeNumber===n))return false;hole=n;return publish();},
  selectCourse(id){if(!current()||!frame?.normalized.teeCards.some(t=>t.courseId===id))return false;course=id;tee=undefined;hole=1;const cards=frame.normalized.teeCards.filter(t=>t.courseId===id);if(cards.length===1)tee=cards[0].teeId;return publish();},
  selectTee(id){if(!current()||!frame?.normalized.teeCards.some(t=>t.courseId===course&&t.teeId===id))return false;tee=id;return publish();},
  diagnostic(){current();const c=frame?.normalized.coverage;return{parseSnapshot:null,sourceRetained:!!frame,courseCards:frame?new Set(frame.normalized.teeCards.map(c=>c.courseId)).size:0,teeCards:frame?.normalized.teeCards.length??0,associatedHoles:c?.rootIdentities??0,numberedHoles:c?.numberedHoles??0,holesWithOutlines:c?.holesWithGeometry??0,sourceChains:c?Object.values(c.featureChainCounts).reduce((a,b)=>a+b,0):0,geometryCounts:{...c?.featureChainCounts},markerPoints:c?Object.values(c.markerCounts).reduce((a,b)=>a+b,0):0,gpsRecords:c?.sourceGPSRecords??0,quarantined:frame?.normalized.issues.length??0,issue};},
  clear,dispose(){disposed=true;clear('DISPOSED');listeners.clear();},
 };
}
