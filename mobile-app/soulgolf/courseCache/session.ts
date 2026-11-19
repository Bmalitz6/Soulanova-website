import {nineSide,fullTee,providerNines,describeNines,validNinePair,type NineSelection} from './nines';
import {projectCacheHole,type NativeCacheView} from './view';
import type {CompleteCourseSession,CompleteHoleView,SourceId} from '../completeCourse/session';
/** New cache read authority. Never constructs or extends a transient CompleteAuthority. */
export function createCacheViewSession(initial:NativeCacheView,binding:()=>{member:string;installation:string}|null,now=Date.now,onSelection?:(value:{courseId?:SourceId;teeId?:SourceId;holeNumber:number;frontTeeId?:SourceId;backTeeId?:SourceId;fullTeeSelected?:boolean})=>void):CompleteCourseSession&{renew:(next:NativeCacheView)=>boolean;teeCoverage:()=>import('../presentation/teeCards').TeeCoverage[];readHole:(n:number)=>CompleteHoleView|null}{
 let frame:NativeCacheView|null=initial,view:CompleteHoleView|null=null,course:SourceId|undefined,tee:SourceId|undefined,hole=1,issue:string|null=null,disposed=false,last=now(),timer:ReturnType<typeof setTimeout>|undefined;
 let nines:NineSelection={},provenance:'provider-explicit-ids'|'member-choice'='member-choice';
 const listeners=new Set<()=>void>(),notify=()=>{for(const fn of listeners)fn();};
 const clear=(reason:string)=>{clearTimeout(timer);frame=null;view=null;issue=reason;notify();};
 const current=()=>{const time=now(),b=binding();if(time<last){clear('CLOCK');return false;}last=time;if(disposed||!frame)return false;if(!b||b.member!==frame.memberScope||b.installation!==frame.installationScope){clear('MEMBER_OR_DEVICE_CHANGED');return false;}if(time>=Math.min(frame.cacheExpiresAt,frame.accessValidUntil)){clear('CACHE_READ_SUSPENDED');return false;}return true;};
 const projection=(n:number)=>{if(!frame)return null;const sides=describeNines(frame.normalized,course,nines,provenance),card=frame.normalized.teeCards.find(t=>t.courseId===course&&t.teeId===tee),whole=!!card&&fullTee(card),activeTee=sides&&!whole?(n<=9?nines.frontTeeId:nines.backTeeId):tee;
  const value=projectCacheHole(frame,frame.memberScope,frame.installationScope,n,{courseId:course,teeId:activeTee},now());return value&&sides?Object.freeze({...value,roundNines:{...sides,fullTeeId:whole?tee:undefined}}):value;};
 const publish=()=>{if(!current()||!frame)return false;view=projection(hole);notify();if(view)onSelection?.({courseId:course,teeId:view.teeId??undefined,holeNumber:hole,...nines,fullTeeSelected:!!frame.normalized.teeCards.find(t=>t.courseId===course&&t.teeId===tee&&fullTee(t))});return!!view;};
 if(initial.selection){course=initial.selection.courseId;tee=initial.selection.teeId;hole=initial.selection.holeNumber;}
 const courses=[...new Set(initial.normalized.teeCards.map(t=>t.courseId))];if(!initial.selection&&courses.length===1){course=courses[0];const cards=initial.normalized.teeCards.filter(t=>t.courseId===course);if(cards.length===1)tee=cards[0].teeId;}
 if(course!==undefined){const pair=providerNines(initial.normalized,course);if(pair){nines=pair;provenance='provider-explicit-ids';}else{const card=initial.normalized.teeCards.find(t=>t.courseId===course&&t.teeId===tee);if(card){const side=nineSide(card);if(side==='front')nines.frontTeeId=card.teeId;else if(side==='back')nines.backTeeId=card.teeId;}}}
 if(initial.roundSelection&&validNinePair(initial.normalized,initial.roundSelection.courseId,initial.roundSelection)){course=initial.roundSelection.courseId;nines={frontTeeId:initial.roundSelection.frontTeeId,backTeeId:initial.roundSelection.backTeeId};provenance='member-choice';}
 const arm=()=>{if(!frame)return;timer=setTimeout(()=>{if(current())arm();},Math.max(0,Math.min(2147000000,Math.min(frame.cacheExpiresAt,frame.accessValidUntil)-now())));};
 publish();arm();
 return{
  renew(next){if(disposed||next.memberScope!==initial.memberScope||next.installationScope!==initial.installationScope||next.publicId!==initial.publicId||next.originalFetchedAt!==initial.originalFetchedAt||next.cacheExpiresAt!==initial.cacheExpiresAt)return false;clearTimeout(timer);frame=next;issue=null;const ok=publish();arm();return ok;},
  readHole(n){return current()?projection(n):null;},
  teeCoverage(){if(!current()||!frame)return[];return frame.normalized.teeCards.filter(t=>t.courseId===course).map(t=>({id:t.teeId,side:nineSide(t)==='front'?'Front 9':nineSide(t)==='back'?'Back 9':t.holes.length===18?'18 holes':'Partial card',associated:t.holes.filter(h=>h.canonicalHoleNumber!==null).length}));},
  read:()=>current()?view:null,subscribe(fn){listeners.add(fn);return()=>{listeners.delete(fn);};},accept(){return false;},
  selectHole(n){if(!current()||!frame?.normalized.holes.some(h=>h.holeNumber===n))return false;hole=n;return publish();},
  selectCourse(id){if(!current()||!frame?.normalized.teeCards.some(t=>t.courseId===id))return false;course=id;tee=undefined;hole=1;nines=providerNines(frame.normalized,id)??{};provenance=Object.keys(nines).length?'provider-explicit-ids':'member-choice';const cards=frame.normalized.teeCards.filter(t=>t.courseId===id);if(cards.length===1)tee=cards[0].teeId;return publish();},
  selectTee(id){if(!current()||!frame?.normalized.teeCards.some(t=>t.courseId===course&&t.teeId===id))return false;const card=frame.normalized.teeCards.find(t=>t.courseId===course&&t.teeId===id)!,side=nineSide(card);if(side){nines={...nines,...(side==='front'?{frontTeeId:id}:{backTeeId:id})};provenance='member-choice';}else{nines={};}tee=id;return publish();},
  diagnostic(){current();const c=frame?.normalized.coverage;return{parseSnapshot:null,sourceRetained:!!frame,courseCards:frame?new Set(frame.normalized.teeCards.map(c=>c.courseId)).size:0,teeCards:frame?.normalized.teeCards.length??0,associatedHoles:c?.rootIdentities??0,numberedHoles:c?.numberedHoles??0,holesWithOutlines:c?.holesWithGeometry??0,sourceChains:c?Object.values(c.featureChainCounts).reduce((a,b)=>a+b,0):0,geometryCounts:{...c?.featureChainCounts},markerPoints:c?Object.values(c.markerCounts).reduce((a,b)=>a+b,0):0,gpsRecords:c?.sourceGPSRecords??0,quarantined:frame?.normalized.issues.length??0,issue};},
  clear,dispose(){disposed=true;clear('DISPOSED');listeners.clear();},
 };
}
