import type {NationalCourseReference} from './satellite/nationalCoursePack';
import {validGolfCoreSourceURL} from './golfCoreCredit';
export type FieldHole={number:number;par:number|null;yards?:number;strokeIndex?:number;strokes:number|null;putts:number|null;puttFeet:number[];teeClubId:string;fairway:'hit'|'left'|'right'|'na';penalties:number;bunkerShots:number;editedAt?:number};
export type FieldRoundEvent={schemaVersion:1;id:string;roundId:string;publicId:string;sequence:number;kind:'score'|'endRound';hole:number|null;strokes:number|null;putts:number|null;puttFeet:number[];teeClubId:string;fairway:'hit'|'left'|'right'|'na'|null;bunkerShots:number;penalties:number;occurredAt:number};
export type FieldRoundDeletion={requestedAt:string;status:'pending'};
export type LocalRoundMaps = Readonly<{
 golfbertCourseId?: string;
 routes?: readonly Readonly<{id:number;label:string;teeOffset:number;holeOrder?:readonly number[]}>[];
 reviewedScorecard?: Readonly<{provider:string;id:string}>;
 nationalCourse?: NationalCourseReference;
}>;
export type FieldRound={id:string;memberId:string;publicId?:string;courseId:string|number;courseName:string;countryCode?:string;teeId:string|number;/** Optional verified back-nine tee card for one continuous 18-hole round. */backTeeId?:string|number;teeName:string;golfCoreSourceURL?:string;pars:(number|null)[];holes:FieldHole[];holesToPlay?:9|18;/** Explicit member-local active round; absent on legacy records. */isActive?:boolean;/** Last selected play hole, persisted independently of score completion. */currentHole?:number;startedAt:string;updatedAt:string;completedAt:string|null;sync:'offline'|'pending'|'saved';pendingEvents?:FieldRoundEvent[];syncedEventIds?:string[];nextSequence?:number;serverRevision?:number;deletion?:FieldRoundDeletion;localMaps?:LocalRoundMaps};
export function fieldRoundHoleCount(r:Pick<FieldRound,'holesToPlay'>){return r.holesToPlay===9?9:18;}
/** Return the tee card supplying this hole without changing the round's stable front tee identity. */
export function fieldRoundTeeForHole(r:Pick<FieldRound,'teeId'|'backTeeId'>,hole:number){return hole>=10&&r.backTeeId!==undefined?r.backTeeId:r.teeId;}
/** Golfers can start on any tee; after 18, the playing order wraps to Hole 1. */
export function fieldRoundNextHole(r:Pick<FieldRound,'holesToPlay'>,currentHole:number){const count=fieldRoundHoleCount(r);if(!Number.isInteger(currentHole)||currentHole<1||currentHole>count)throw Error('Invalid hole.');return currentHole===count?1:currentHole+1;}
export function fieldRoundIsFullyScored(r:Pick<FieldRound,'holesToPlay'|'holes'>){const count=fieldRoundHoleCount(r as Pick<FieldRound,'holesToPlay'>);return r.holes.slice(0,count).every(hole=>hole.strokes!==null);}
export function newFieldRound(input:{id:string;memberId:string;publicId?:string;courseId:string|number;courseName:string;countryCode?:string;teeId:string|number;backTeeId?:string|number;teeName:string;pars:readonly (number|null)[];holesToPlay?:9|18;currentHole?:number},now=new Date().toISOString()):FieldRound{
 if(!input.memberId||!input.courseName||input.pars.length!==18||input.pars.some(p=>p!==null&&(!Number.isInteger(p)||p<3||p>6)))throw Error('Verified 18-hole tee data is required.');
 if(input.holesToPlay!==undefined&&input.holesToPlay!==9&&input.holesToPlay!==18)throw Error('A round must contain 9 or 18 holes.');
 const holesToPlay=input.holesToPlay??18,currentHole=input.currentHole??1;if(!Number.isInteger(currentHole)||currentHole<1||currentHole>holesToPlay)throw Error('The starting hole is invalid.');
 if(input.countryCode!==undefined&&!/^[A-Z]{2}$/.test(input.countryCode))throw Error('Course country identity is invalid.');
 return{id:input.id,memberId:input.memberId,...(input.publicId?{publicId:input.publicId}:{}),courseId:input.courseId,courseName:input.courseName,...(input.countryCode?{countryCode:input.countryCode}:{}),teeId:input.teeId,...(input.backTeeId!==undefined&&String(input.backTeeId)!==String(input.teeId)?{backTeeId:input.backTeeId}:{}),teeName:input.teeName,pars:[...input.pars],holes:Array.from({length:18},(_,i)=>({number:i+1,par:input.pars[i],strokes:null,putts:null,puttFeet:[],teeClubId:'',fairway:'na',penalties:0,bunkerShots:0})),holesToPlay,isActive:true,currentHole,startedAt:now,updatedAt:now,completedAt:null,sync:'offline',pendingEvents:[],nextSequence:2,serverRevision:0};
}
/** A local-only round when no verified course card is available. Unknown facts remain null. */
export function newManualFieldRound(memberId:string,holesToPlay:9|18,now=new Date().toISOString(),suffix=Math.random().toString(36).slice(2,10)){
 const timestamp=Date.parse(now);
 if(!memberId||!Number.isSafeInteger(timestamp)||timestamp<1||! /^[a-z0-9]{1,12}$/.test(suffix))throw Error('Manual round identity is invalid.');
 return newFieldRound({id:`phone:${timestamp}:${suffix}`,memberId,courseId:'manual-entry',courseName:'Manual round · course unverified',teeId:'not-selected',teeName:'Tee unverified',pars:Array(18).fill(null),holesToPlay},now);
}
export function newUnmappedCourseRound(memberId:string,holesToPlay:9|18,courseName:string,mappedCourseKey?:string):FieldRound {
 const round=newManualFieldRound(memberId,holesToPlay);
 const name=courseName.trim();
 if(name.length>160)throw Error('Use a course name of 160 characters or fewer.');
 return name?{...round,courseName:name,courseId:mappedCourseKey??round.courseId}:round;
}
export type LocalCourseCard = {
 courseId: string;
 courseName: string;
 teeName: string;
 provider?: 'OpenGolfAPI'|'ClubScorecard'|'GolfCore';
 golfCoreSourceURL?: string;
 holes: readonly { number: number; par: number; yards?: number; strokeIndex?: number | null; handicap?: number | null }[];
};
export function localHoleStrokeIndex(hole?: LocalCourseCard["holes"][number]): number | undefined {
 return [hole?.strokeIndex, hole?.handicap].find(value => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 18) ?? undefined;
}
export function newLocalCourseRound(memberId:string, card:LocalCourseCard, holesToPlay:9|18, currentHole=1):FieldRound {
 if ((card.holes.length !== 9 && card.holes.length !== 18) || holesToPlay > card.holes.length ||
     card.holes.some((hole,index)=>hole.number!==index+1 || !Number.isInteger(hole.par) || hole.par<3 ||
      hole.par>6 || (hole.yards===undefined?card.provider!=='OpenGolfAPI':
        !Number.isInteger(hole.yards)||hole.yards<1||hole.yards>1500))) {
  throw Error('This tee does not have a complete scorecard for the selected round.');
 }
 const golfCoreSourceURL=card.provider==='GolfCore'?card.golfCoreSourceURL:undefined;
 if(card.provider==='GolfCore'&&!validGolfCoreSourceURL(golfCoreSourceURL))throw Error('The GolfCore scorecard source is unavailable.');
 const manual = newManualFieldRound(memberId,holesToPlay);
 const round = newFieldRound({
  id:manual.id,memberId,courseId:card.courseId,courseName:card.courseName,
  teeId:card.provider==='OpenGolfAPI'?'opengolfapi':card.provider==='ClubScorecard'?'club-scorecard':card.provider==='GolfCore'?'golfcore':'golfcourseapi',teeName:card.teeName,holesToPlay,currentHole,
  pars:Array.from({length:18},(_,index)=>card.holes[index]?.par??null),
 },manual.startedAt);
 return {...round,...(golfCoreSourceURL?{golfCoreSourceURL}:{}),holes:round.holes.map((hole,index)=>card.holes[index]
  ? {...hole,yards:card.holes[index].yards,strokeIndex:localHoleStrokeIndex(card.holes[index])} : hole)};
}
export function completeLocalFieldRound(r:FieldRound,now=new Date().toISOString()):FieldRound{
 if(r.publicId)throw Error('Verified course rounds use the authenticated round journal.');
 validateFieldRound(r,r.memberId);
 if(r.holes.slice(0,fieldRoundHoleCount(r)).some(hole=>hole.strokes===null))throw Error('All selected holes must have a score before the round is completed.');
 const time=Date.parse(now);if(!Number.isSafeInteger(time)||time<1)throw Error('Invalid round completion time.');
 return{...r,completedAt:now,updatedAt:now,isActive:false,sync:'offline'};
}
export function validateFieldRound(r:FieldRound,memberId:string){if(r?.golfCoreSourceURL!==undefined&&!validGolfCoreSourceURL(r.golfCoreSourceURL))throw Error('Invalid GolfCore scorecard source.');if(r?.countryCode!==undefined&&!/^[A-Z]{2}$/.test(r.countryCode))throw Error('Invalid saved course country.');const validId=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=150||typeof v==='number'&&Number.isSafeInteger(v),validPublicId=(v:unknown)=>typeof v==='string'&&/^[-A-Za-z0-9_:]{1,150}$/.test(v),holeCount=fieldRoundHoleCount(r),deletion=r?.deletion,deletionValid=deletion===undefined||!!deletion&&typeof deletion==='object'&&deletion.status==='pending'&&Number.isFinite(Date.parse(deletion.requestedAt)),roundIdValid=typeof r?.id==='string'&&(/^round-[-A-Za-z0-9_:]{1,150}-[0-9]{10,}-[a-z0-9]{1,12}$/.test(r.id)||/^round-[0-9]{10,}-[a-z0-9]{1,12}$/.test(r.id)||/^phone:[0-9]{10,}:[a-z0-9]{1,12}$/.test(r.id));if(!r||!deletionValid||r.isActive!==undefined&&typeof r.isActive!=='boolean'||r.currentHole!==undefined&&(!Number.isInteger(r.currentHole)||r.currentHole<1||r.currentHole>holeCount)||r.memberId!==memberId||!roundIdValid||r.holesToPlay!==undefined&&r.holesToPlay!==9&&r.holesToPlay!==18||!validId(r.courseId)||!validId(r.teeId)||r.backTeeId!==undefined&&(!validId(r.backTeeId)||String(r.backTeeId)===String(r.teeId))||r.publicId!==undefined&&!validPublicId(r.publicId)||r.pendingEvents!==undefined&&(!Array.isArray(r.pendingEvents)||r.pendingEvents.length>4096||r.pendingEvents.some((e,i)=>!e||e.schemaVersion!==1||e.roundId!==r.id||e.publicId!==r.publicId||!validPublicId(e.publicId)||!/^([a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.test(e.id)||!Number.isSafeInteger(e.sequence)||e.sequence<1||i>0&&r.pendingEvents![i-1].sequence>=e.sequence||!Number.isSafeInteger(e.occurredAt)||e.occurredAt<1||!['score','endRound'].includes(e.kind)||!Array.isArray(e.puttFeet)||e.puttFeet.length>10||e.puttFeet.some(n=>!Number.isFinite(n)||n<0||n>300)||typeof e.teeClubId!=='string'||e.teeClubId.length>100||!['hit','left','right','na',null].includes(e.fairway)||![e.bunkerShots,e.penalties].every(n=>Number.isInteger(n)&&n>=0&&n<=30)))||r.syncedEventIds!==undefined&&(!Array.isArray(r.syncedEventIds)||r.syncedEventIds.length>4096||r.syncedEventIds.some(id=>typeof id!=='string'||id.length>64))||r.nextSequence!==undefined&&(!Number.isSafeInteger(r.nextSequence)||r.nextSequence<2||r.nextSequence%2!==0)||r.serverRevision!==undefined&&(!Number.isSafeInteger(r.serverRevision)||r.serverRevision<0)||typeof r.courseName!=='string'||!r.courseName.trim()||r.courseName.length>160||typeof r.teeName!=='string'||!r.teeName.trim()||r.teeName.length>160||!Number.isFinite(Date.parse(r.startedAt))||!Number.isFinite(Date.parse(r.updatedAt))||r.completedAt!==null&&!Number.isFinite(Date.parse(r.completedAt))||!Array.isArray(r.holes)||r.holes.length!==18||!Array.isArray(r.pars)||r.pars.length!==18||r.pars.some(p=>p!==null&&(!Number.isInteger(p)||p<3||p>6))||r.holes.some((h,i)=>!h||h.number!==i+1||h.par!==r.pars[i]||h.yards!==undefined&&(!Number.isInteger(h.yards)||h.yards<1||h.yards>1500)||h.editedAt!==undefined&&(!Number.isSafeInteger(h.editedAt)||h.editedAt<0)||h.strokes!==null&&(!Number.isInteger(h.strokes)||h.strokes<1||h.strokes>30)||h.putts!==null&&(!Number.isInteger(h.putts)||h.putts<0||h.putts>10)||h.puttFeet!==undefined&&(!Array.isArray(h.puttFeet)||h.puttFeet.length>10||h.puttFeet.some(n=>!Number.isFinite(n)||n<0||n>300))||typeof h.teeClubId!=='string'||h.teeClubId.length>100||!['hit','left','right','na'].includes(h.fairway)||![h.penalties,h.bunkerShots].every(n=>Number.isInteger(n)&&n>=0&&n<=10))||r.holes.slice(holeCount).some(h=>h.strokes!==null)||r.completedAt!==null&&r.holes.slice(0,holeCount).some(h=>h.strokes===null))throw Error('Invalid saved round.');return r;}
export function fieldRoundTotals(r:FieldRound){const played=r.holes.slice(0,fieldRoundHoleCount(r)).filter(h=>h.strokes!==null),strokes=played.reduce((n,h)=>n+(h.strokes??0),0),parsKnown=played.every(h=>h.par!==null),par=parsKnown?played.reduce((n,h)=>n+(h.par??0),0):null,puttsKnown=played.length>0&&played.every(h=>h.putts!==null),putts=puttsKnown?played.reduce((n,h)=>n+(h.putts??0),0):null;return{played:played.length,strokes,putts,relativeToPar:par===null?null:strokes-par};}
export function isGreenInRegulation(h:FieldHole){return h.strokes!==null&&h.putts!==null&&h.par!==null&&h.strokes-h.putts<=h.par-2;}
export function replaceFieldHole(r:FieldRound,index:number,patch:Partial<FieldHole>,now=new Date().toISOString()):FieldRound{if(!Number.isInteger(index)||index<0||index>=fieldRoundHoleCount(r))throw Error('Invalid hole.');const editedAt=Date.parse(now);if(!Number.isSafeInteger(editedAt)||editedAt<0)throw Error('Invalid edit time.');const holes=r.holes.map((h,i)=>i===index?{...h,...patch,number:i+1,par:r.pars[i],editedAt}:h);return{...r,holes,updatedAt:now,sync:'offline'};}
export function upsertFieldRound(rows:readonly FieldRound[],round:FieldRound,memberId:string){validateFieldRound(round,memberId);const i=rows.findIndex(x=>x.id===round.id);if(i<0)return[...rows,round];if(rows[i].memberId!==memberId)throw Error('Account mismatch.');return rows.map((x,j)=>j===i?round:x);}
export function mergeRoundEvents(round:FieldRound,events:readonly FieldRoundEvent[]):FieldRound{
 const acknowledged=new Set(round.syncedEventIds??[]),byId=new Map<string,FieldRoundEvent>(),bySequence=new Map<number,FieldRoundEvent>(),pendingById=new Map<string,FieldRoundEvent>(),all=[...(round.pendingEvents??[]),...events],latestByHole=new Map<number,FieldRoundEvent>(),completionEvents:FieldRoundEvent[]=[];
 for(const event of all){
  if(!event||event.schemaVersion!==1||typeof event.id!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.test(event.id)||event.roundId!==round.id||event.publicId!==round.publicId)throw Error('Round event binding changed.');
  if(!Number.isSafeInteger(event.sequence)||event.sequence<1||event.sequence>Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(event.occurredAt)||event.occurredAt<1||event.occurredAt>Number.MAX_SAFE_INTEGER||!Array.isArray(event.puttFeet)||event.puttFeet.length>10||event.puttFeet.some(value=>!Number.isFinite(value)||value<0||value>300))throw Error('Round event metadata is invalid.');
  const prior=byId.get(event.id);if(prior&&!sameFieldRoundEvent(prior,event))throw Error('Conflicting duplicate round event.');
  const sequenceOwner=bySequence.get(event.sequence);if(sequenceOwner&&sequenceOwner.id!==event.id)throw Error('Round event sequence conflict.');
  byId.set(event.id,event);bySequence.set(event.sequence,event);if(!acknowledged.has(event.id))pendingById.set(event.id,event);
  if(event.kind==='score'){
   if(!Number.isInteger(event.hole)||event.hole===null||event.hole<1||event.hole>fieldRoundHoleCount(round)||!Number.isInteger(event.strokes)||event.strokes===null||event.strokes<1||event.strokes>30||event.putts!==null&&(!Number.isInteger(event.putts)||event.putts<0||event.putts>event.strokes)||typeof event.teeClubId!=='string'||!['hit','left','right','na',null].includes(event.fairway)||![event.bunkerShots,event.penalties].every(value=>Number.isInteger(value)&&value>=0&&value<=30))throw Error('Round event is outside the selected round.');
   const priorScore=latestByHole.get(event.hole);if(!priorScore||event.sequence>priorScore.sequence)latestByHole.set(event.hole,event);
  }else{
   if(event.kind!=='endRound'||event.hole!==null||event.strokes!==null||event.putts!==null||event.puttFeet.length!==0||event.teeClubId!==''||event.fairway!==null||event.bunkerShots!==0||event.penalties!==0)throw Error('Round completion event is malformed.');
   completionEvents.push(event);
  }
 }
 const values=[...pendingById.values()].sort((a,b)=>a.sequence-b.sequence);if(values.length>4096)throw Error('Round event sequence conflict.');
 // The snapshot and its score event are often written in the same millisecond.
 // Treat equal timestamps as the same edit so the durable event (including putts)
 // can restore a partially serialized/stale snapshot after relaunch. A strictly
 // newer snapshot still wins, preserving later user corrections.
 const holes=round.holes.map(hole=>{const event=latestByHole.get(hole.number);if(!event||event.occurredAt<(hole.editedAt??-1))return hole;return{...hole,strokes:event.strokes,putts:event.putts,puttFeet:[...event.puttFeet],teeClubId:event.teeClubId,fairway:event.fairway??'na',bunkerShots:event.bunkerShots,penalties:event.penalties,editedAt:event.occurredAt};});
 const holeCount=fieldRoundHoleCount(round),allHolesScored=holes.slice(0,holeCount).every(hole=>hole.strokes!==null),completion=completionEvents.sort((a,b)=>a.sequence-b.sequence).at(-1),completedAt=round.completedAt??(completion&&allHolesScored?new Date(completion.occurredAt).toISOString():null),updatedAt=completedAt&&Date.parse(completedAt)>Date.parse(round.updatedAt)?completedAt:round.updatedAt;
 const lastEven=all.filter(event=>event.sequence%2===0).reduce((n,event)=>Math.max(n,event.sequence),0);
 return{...round,holes,completedAt,updatedAt,pendingEvents:values,nextSequence:Math.max(round.nextSequence??2,lastEven+2),sync:values.length?'pending':round.sync};
}
/** Compare signed/journal facts, not JavaScript object-key order after native JSON bridging. */
export function sameFieldRoundEvent(a:FieldRoundEvent,b:FieldRoundEvent){
 return a.schemaVersion===b.schemaVersion&&a.id===b.id&&a.roundId===b.roundId&&a.publicId===b.publicId&&a.sequence===b.sequence&&a.kind===b.kind&&a.hole===b.hole&&a.strokes===b.strokes&&a.putts===b.putts&&a.puttFeet.length===b.puttFeet.length&&a.puttFeet.every((value,index)=>Object.is(value,b.puttFeet[index]))&&a.teeClubId===b.teeClubId&&a.fairway===b.fairway&&a.bunkerShots===b.bunkerShots&&a.penalties===b.penalties&&a.occurredAt===b.occurredAt;
}
