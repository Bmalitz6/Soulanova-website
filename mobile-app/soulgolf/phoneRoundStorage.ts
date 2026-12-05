import {fieldRoundHoleCount,mergeRoundEvents,newFieldRound,replaceFieldHole,upsertFieldRound,validateFieldRound,type FieldRound} from './fieldRound';
import {isPhoneRoundServerReady,makePhoneRoundEvent,queuePhoneRoundEvent,reconcileAcceptedPhoneEvents,reconcileAcceptedPhoneEventIds,type RoundSyncResult} from './roundSync';

export type PhoneFieldRoundStorage = Readonly<{
  readPhoneFieldRounds?: (config:{memberScope:string})=>Promise<{schemaVersion:string;memberScope:string;rounds:FieldRound[]}>;
  writePhoneFieldRounds?: (config:{memberScope:string;rounds:FieldRound[]})=>Promise<{saved:boolean;memberScope:string;roundCount:number}>;
  readPhoneRoundEvents?: (config:{memberScope:string;roundId:string})=>Promise<{roundId:string;events:import('./roundSync').PhoneRoundEvent[]}>;
  appendPhoneRoundEvent?: (config:{memberScope:string;event:import('./roundSync').PhoneRoundEvent})=>Promise<{saved:boolean;memberScope:string;roundId:string;events:import('./roundSync').PhoneRoundEvent[]}>;
}>;

export type IndividualHoleScoreInput=Readonly<{
  memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;
  selection:{publicId:'2XS4FGGP'|'2FYFPX7Z';courseId:string|number;teeId:string|number;hole:number};
  strokes:number;putts:number;fairway?:FieldRound['holes'][number]['fairway'];penalties?:number;bunkerShots?:number;teeClubId?:string;sync?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;
}>;

/** Read the existing member-scoped encrypted round set for Rounds and phone scorecard restoration. */
export async function readMemberPhoneRounds(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean}):Promise<FieldRound[]>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  if(!current())throw Error('Your signed-in account changed. Reopen SoulGolf to restore saved rounds.');
  if(!storage?.readPhoneFieldRounds)throw Error('Secure score storage is unavailable.');
  const value=await storage.readPhoneFieldRounds({memberScope:input.memberId});
  if(value.schemaVersion!=='soulanova.phone-field-rounds.v1'||value.memberScope!==input.memberId||!Array.isArray(value.rounds)||value.rounds.length>100||value.rounds.some(round=>round.memberId!==input.memberId)||!current())throw Error('Encrypted scorecards could not be verified.');
  value.rounds.forEach(round=>validateFieldRound(round,input.memberId));
  const rounds=[...value.rounds];
  if(storage.readPhoneRoundEvents){
    for(let i=0;i<rounds.length;i++){
      const round=rounds[i];
      if(!round.publicId)continue;
      const journal=await storage.readPhoneRoundEvents({memberScope:input.memberId,roundId:round.id});
      if(journal.roundId!==round.id||!current())throw Error('Encrypted score journal account binding changed.');
      rounds[i]=mergeRoundEvents(round,journal.events);
    }
  }
  if(!current())throw Error('Your signed-in account changed while reading saved rounds.');
  return rounds.sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
}

export function phoneRoundPersistenceLabel(round:FieldRound):'Manual · saved on this iPhone'|'Saved to your Soulanova account.'|'Saved on this iPhone. Account sync is pending.'{
  if(!round.publicId)return'Manual · saved on this iPhone';
  return round.sync==='saved'&&!round.deletion&&!(round.pendingEvents?.length)&&typeof round.serverRevision==='number'&&Number.isSafeInteger(round.serverRevision)?'Saved to your Soulanova account.':'Saved on this iPhone. Account sync is pending.';
}

export type PhoneCourseRoundSelection=Readonly<{
  publicId:'2XS4FGGP'|'2FYFPX7Z';courseId:string|number;courseName:string;teeId:string|number;teeName:string;pars:readonly (number|null)[];
}>;

/** Start or resume only a verified course/tee round. Manual rounds remain separate and untouched. */
export async function startOrResumePhoneCourseRound(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;selection:PhoneCourseRoundSelection;now?:string;randomSuffix?:string}):Promise<{round:FieldRound;resumed:boolean}>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  if(!current())throw Error('Your signed-in account changed. Reopen SoulGolf to start this round.');
  const selection=input.selection;
  if(!['2XS4FGGP','2FYFPX7Z'].includes(selection.publicId)||!selection.courseName.trim()||!selection.teeName.trim()||selection.pars.length!==18||selection.pars.some(par=>par!==null&&(!Number.isInteger(par)||par<3||par>6)))throw Error('The selected course and tee could not be verified. No round was started.');
  const rounds=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
  const existing=[...rounds].reverse().find(round=>!round.deletion&&!round.completedAt&&round.publicId===selection.publicId&&String(round.courseId)===String(selection.courseId)&&String(round.teeId)===String(selection.teeId));
  if(existing)return{round:existing,resumed:true};
  const now=input.now??new Date().toISOString(),suffix=input.randomSuffix??Math.random().toString(36).slice(2,10);
  const round=newFieldRound({id:`round-${selection.publicId}-${Date.parse(now)}-${suffix}`,memberId:input.memberId,publicId:selection.publicId,courseId:selection.courseId,courseName:selection.courseName,teeId:selection.teeId,teeName:selection.teeName,pars:selection.pars,holesToPlay:18},now);
  const verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,upsertFieldRound(rounds,round,input.memberId),current);
  const saved=verified.find(value=>value.id===round.id);
  if(!saved)throw Error('The new course round was not present in encrypted readback. No score entry was enabled.');
  return{round:saved,resumed:false};
}

/** Read the existing in-progress round for this course regardless of tee. This is
 * used only to warn before an explicit start would switch the active round to a
 * different tee; browsing course details never calls a round writer. */
export async function readActivePhoneCourseRound(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;selection:Pick<PhoneCourseRoundSelection,'publicId'|'courseId'>}):Promise<FieldRound|null>{
  const rounds=await readMemberPhoneRounds(storage,input);
  return rounds.find(round=>!round.deletion&&!round.completedAt&&round.publicId===input.selection.publicId&&String(round.courseId)===String(input.selection.courseId))??null;
}

/** Register a selected course round through the existing authenticated sync contract before marking it Watch-ready. */
export async function registerPhoneCourseRoundForWatch(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;round:FieldRound;currentHole:number;startRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>}):Promise<{round:FieldRound;ready:boolean;attempted:boolean;reason?:RoundSyncResult['reason']|'storage-unavailable'}>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  if(!current()||input.round.memberId!==input.memberId)throw Error('Your signed-in account changed. Reopen SoulGolf to continue.');
  if(isPhoneRoundServerReady(input.round))return{round:input.round,ready:true,attempted:false};
  if(!input.round.publicId||input.round.completedAt||input.round.deletion||!input.startRound)return{round:input.round,ready:false,attempted:false,reason:'not-configured'};
  let result:RoundSyncResult;
  try{result=await input.startRound(input.round,input.currentHole);}catch{return{round:input.round,ready:false,attempted:true,reason:'unavailable'};}
  if(!result.ok||!Number.isSafeInteger(result.revision)||Number(result.revision)<(input.round.serverRevision??0))return{round:input.round,ready:false,attempted:true,reason:result.reason??'invalid-response'};
  if(!current())return{round:input.round,ready:false,attempted:true,reason:'account-changed'};
  if(!storage?.readPhoneFieldRounds||!storage.writePhoneFieldRounds)return{round:input.round,ready:false,attempted:true,reason:'storage-unavailable'};
  try{
    const rounds=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
    const latest=rounds.find(value=>value.id===input.round.id);
    if(!latest||latest.publicId!==input.round.publicId||String(latest.courseId)!==String(input.round.courseId)||String(latest.teeId)!==String(input.round.teeId)||latest.completedAt||latest.deletion||!current())return{round:input.round,ready:false,attempted:true,reason:'conflict'};
    if((latest.serverRevision??-1)>Number(result.revision))return{round:latest,ready:isPhoneRoundServerReady(latest),attempted:true,reason:'conflict'};
    const updated={...latest,serverRevision:Number(result.revision),sync:latest.pendingEvents?.length?'pending' as const:'saved' as const};
    const verified=await persistRoundSet(storage,input.memberId,upsertFieldRound(rounds,updated,input.memberId),current);
    const saved=verified.find(value=>value.id===updated.id);
    if(!saved)return{round:latest,ready:false,attempted:true,reason:'storage-unavailable'};
    return{round:saved,ready:isPhoneRoundServerReady(saved),attempted:true};
  }catch{return{round:input.round,ready:false,attempted:true,reason:'storage-unavailable'};}
}

export async function readIndividualHoleScore(storage:PhoneFieldRoundStorage|undefined,input:Pick<IndividualHoleScoreInput,'memberId'|'currentMember'|'sessionCurrent'|'selection'>):Promise<{round:FieldRound|null;strokes:number|null;putts:number|null;fairway:FieldRound['holes'][number]['fairway'];penalties:number;bunkerShots:number;teeClubId:string}>{
  if(input.currentMember()!==input.memberId||!input.sessionCurrent())throw Error('Your signed-in account changed. Reopen SoulGolf to restore this score.');
  if(!storage?.readPhoneFieldRounds)throw Error('Secure score storage is unavailable.');
  const value=await storage.readPhoneFieldRounds({memberScope:input.memberId});
  if(value.schemaVersion!=='soulanova.phone-field-rounds.v1'||value.memberScope!==input.memberId||!Array.isArray(value.rounds)||value.rounds.length>100||value.rounds.some(round=>round.memberId!==input.memberId))throw Error('Encrypted scorecards could not be verified.');
  value.rounds.forEach(round=>validateFieldRound(round,input.memberId));
  const round=[...value.rounds].reverse().find(candidate=>!candidate.deletion&&!candidate.completedAt&&candidate.publicId===input.selection.publicId&&String(candidate.courseId)===String(input.selection.courseId)&&String(candidate.teeId)===String(input.selection.teeId)&&input.selection.hole<=fieldRoundHoleCount(candidate))??null;
  if(!round)return{round:null,strokes:null,putts:null,fairway:'na',penalties:0,bunkerShots:0,teeClubId:''};
  if(!storage.readPhoneRoundEvents){const hole=round.holes[input.selection.hole-1];return{round,strokes:hole.strokes,putts:hole.putts,fairway:hole.fairway,penalties:hole.penalties,bunkerShots:hole.bunkerShots,teeClubId:hole.teeClubId};}
  const journal=await storage.readPhoneRoundEvents({memberScope:input.memberId,roundId:round.id});
  if(journal.roundId!==round.id||input.currentMember()!==input.memberId||!input.sessionCurrent())throw Error('Encrypted score journal account binding changed.');
  const merged=mergeRoundEvents(round,journal.events),hole=merged.holes[input.selection.hole-1];
  return{round:merged,strokes:hole.strokes,putts:hole.putts,fairway:hole.fairway,penalties:hole.penalties,bunkerShots:hole.bunkerShots,teeClubId:hole.teeClubId};
}

/** Save an individual map-hole score through the same encrypted round set and event journal as Phone Scorecard. */
export async function saveIndividualHoleScore(storage:PhoneFieldRoundStorage|undefined,input:IndividualHoleScoreInput):Promise<{round:FieldRound;sync:'saved'|'pending'}>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  if(!current())throw Error('Your signed-in account changed. Reopen SoulGolf and retry.');
  if(!Number.isInteger(input.strokes)||input.strokes<1||input.strokes>30)throw Error('Enter strokes from 1 to 30.');
  if(!Number.isInteger(input.putts)||input.putts<0||input.putts>10||input.putts>input.strokes)throw Error('Enter putts from 0 to 10, no greater than strokes.');
  const fairway=input.fairway??'na',penalties=input.penalties??0,bunkerShots=input.bunkerShots??0,teeClubId=input.teeClubId??'';
  if(!['hit','left','right','na'].includes(fairway)||!Number.isInteger(penalties)||penalties<0||penalties>10||penalties>input.strokes||!Number.isInteger(bunkerShots)||bunkerShots<0||bunkerShots>10||bunkerShots>input.strokes||typeof teeClubId!=='string'||teeClubId.length>100)throw Error('Check the fairway, club, penalty and sand-shot details.');
  if(!Number.isInteger(input.selection.hole)||input.selection.hole<1||input.selection.hole>18)throw Error('The selected hole is invalid.');
  if(!storage?.readPhoneFieldRounds||!storage.writePhoneFieldRounds)throw Error('Secure score storage is unavailable. The hole was not advanced.');
  const read=await storage.readPhoneFieldRounds({memberScope:input.memberId});
  if(read.schemaVersion!=='soulanova.phone-field-rounds.v1'||read.memberScope!==input.memberId||!Array.isArray(read.rounds)||read.rounds.length>100||read.rounds.some(round=>round.memberId!==input.memberId))throw Error('Encrypted scorecards could not be verified. No score was saved.');
  read.rounds.forEach(round=>validateFieldRound(round,input.memberId));
  const found=[...read.rounds].reverse().find(round=>!round.deletion&&!round.completedAt&&round.publicId===input.selection.publicId&&String(round.courseId)===String(input.selection.courseId)&&String(round.teeId)===String(input.selection.teeId));
  if(!found)throw Error('Start or resume a phone round for this course and tee before scoring this hole.');
  if(input.selection.hole>fieldRoundHoleCount(found))throw Error('This hole is outside the active 9-hole round.');
  let round=found,journalEvents:import('./roundSync').PhoneRoundEvent[]=[];
  if(storage.readPhoneRoundEvents){const journal=await storage.readPhoneRoundEvents({memberScope:input.memberId,roundId:round.id});if(journal.roundId!==round.id||!current())throw Error('Encrypted score journal account binding changed. No score was saved.');journalEvents=journal.events;round=mergeRoundEvents(round,journal.events);}
  const index=input.selection.hole-1,prior=round.holes[index];
  const sameScore=prior.strokes===input.strokes&&prior.putts===input.putts&&prior.fairway===fairway&&prior.penalties===penalties&&prior.bunkerShots===bunkerShots&&prior.teeClubId===teeClubId;
  const matchesInput=(event:FieldRound['pendingEvents'] extends (infer E)[]|undefined?E:never)=>event.kind==='score'&&event.hole===input.selection.hole&&event.strokes===input.strokes&&event.putts===input.putts&&event.fairway===fairway&&event.penalties===penalties&&event.bunkerShots===bunkerShots&&event.teeClubId===teeClubId;
  const matchingEvents=[...(round.pendingEvents??[]),...journalEvents].filter(matchesInput),hasMatchingEvent=matchingEvents.length>0;
  if(sameScore&&hasMatchingEvent){
    if(round.pendingEvents?.length&&input.sync){const submitted=round.pendingEvents.map(event=>event.id),result=await input.sync(round,input.selection.hole);if(result.ok&&current()){round=result.acceptedEventIds?reconcileAcceptedPhoneEventIds(round,result.acceptedEventIds,result.revision??round.serverRevision??0,submitted):reconcileAcceptedPhoneEvents(round,result.acceptedEvents??0,result.revision??round.serverRevision??0,submitted);round={...round,sync:round.pendingEvents?.length?'pending':'saved'};const rows=upsertFieldRound(read.rounds,round,input.memberId);await persistRoundSet(storage,input.memberId,rows,current);}}
    const pendingIds=new Set((round.pendingEvents??[]).map(event=>event.id)),matchingAlreadySynced=matchingEvents.some(event=>round.syncedEventIds?.includes(event.id)&&!pendingIds.has(event.id));
    return{round,sync:round.sync==='saved'||matchingAlreadySynced?'saved':'pending'};
  }
  if(!sameScore)round=replaceFieldHole(round,index,{strokes:input.strokes,putts:input.putts,fairway,penalties,bunkerShots,teeClubId});
  if(!(await persistRoundSet(storage,input.memberId,upsertFieldRound(read.rounds,round,input.memberId),current)))throw Error('Encrypted score readback failed. The hole did not advance; keep the screen open and retry.');
  const event=makePhoneRoundEvent(round,input.selection.hole,'score',Date.now(),round.nextSequence??2);
  if(!event)throw Error('The score could not be added to the round journal. The hole did not advance.');
  round=queuePhoneRoundEvent(round,event);
  let rows=upsertFieldRound(read.rounds,round,input.memberId);
  rows=await persistRoundSet(storage,input.memberId,rows,current);
  // The encrypted round set already contains the idempotent event. The separate native journal
  // is also updated when available; a failure leaves the encrypted local queue recoverable.
  if(storage.appendPhoneRoundEvent){try{const appended=await storage.appendPhoneRoundEvent({memberScope:input.memberId,event});if(appended.saved&&appended.memberScope===input.memberId&&appended.roundId===round.id&&current()){const latest=mergeRoundEvents(round,appended.events);if(JSON.stringify(latest.pendingEvents)!==JSON.stringify(round.pendingEvents)){round=latest;await persistRoundSet(storage,input.memberId,upsertFieldRound(rows,round,input.memberId),current);}}}catch{/* Keep the verified encrypted round queue for later recovery. */}}
  let sync:'saved'|'pending'='pending';
  if(input.sync&&current()){try{const result=await input.sync(round,input.selection.hole);if(result.ok&&current()){const ids=round.pendingEvents??[];round=result.acceptedEventIds?reconcileAcceptedPhoneEventIds(round,result.acceptedEventIds,result.revision??round.serverRevision??0,ids.map(value=>value.id)):reconcileAcceptedPhoneEvents(round,result.acceptedEvents??0,result.revision??round.serverRevision??0,ids.map(value=>value.id));sync=round.pendingEvents?.length?'pending':'saved';round={...round,sync};rows=await persistRoundSet(storage,input.memberId,upsertFieldRound(rows,round,input.memberId),current);}}catch{/* Leave the encrypted pending event intact when offline or conflicted. */}}
  return{round,sync};
}

async function persistRoundSet(storage:PhoneFieldRoundStorage,memberId:string,rounds:FieldRound[],isCurrent:()=>boolean):Promise<FieldRound[]>{
  return writeAndVerifyPhoneFieldRounds(storage,memberId,rounds,isCurrent);
}

function normalizedJSON(value:unknown):string {
  const normalize=(item:unknown):unknown=>{
    if(Array.isArray(item))return item.map(value=>value===undefined?null:normalize(value));
    if(item&&typeof item==='object'){
      const source=item as Record<string,unknown>,target:Record<string,unknown>={};
      for(const key of Object.keys(source).sort())if(source[key]!==undefined)target[key]=normalize(source[key]);
      return target;
    }
    return item;
  };
  return JSON.stringify(normalize(value));
}

/** NSDictionary/JSONSerialization does not promise JS object key order. Verify persisted round values structurally. */
export function phoneFieldRoundsReadbackMatches(value:unknown,expected:readonly FieldRound[],memberId:string):value is {schemaVersion:'soulanova.phone-field-rounds.v1';memberScope:string;rounds:FieldRound[]} {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const result=value as Record<string,unknown>;
  if(result.schemaVersion!=='soulanova.phone-field-rounds.v1'||result.memberScope!==memberId||!Array.isArray(result.rounds)||result.rounds.length!==expected.length)return false;
  try{for(const round of result.rounds)validateFieldRound(round as FieldRound,memberId);}catch{return false;}
  return normalizedJSON(result.rounds)===normalizedJSON(expected);
}

/** Write and verify the encrypted on-device round set before callers advance the current hole. */
export async function writeAndVerifyPhoneFieldRounds(storage:PhoneFieldRoundStorage|undefined,memberId:string,rounds:FieldRound[],isCurrent:()=>boolean):Promise<FieldRound[]> {
  if(!isCurrent())throw Error('Account changed; score was not saved. Sign in to the same account and retry.');
  if(!storage?.writePhoneFieldRounds||!storage.readPhoneFieldRounds)throw Error('Secure score storage is unavailable. Keep this screen open; no hole was advanced.');
  rounds.forEach(round=>validateFieldRound(round,memberId));
  const written=await storage.writePhoneFieldRounds({memberScope:memberId,rounds});
  if(!written.saved||written.memberScope!==memberId||written.roundCount!==rounds.length||!isCurrent())throw Error('Encrypted on-device save could not be verified. The hole did not advance; keep this screen open and retry.');
  const readback=await storage.readPhoneFieldRounds({memberScope:memberId});
  if(!phoneFieldRoundsReadbackMatches(readback,rounds,memberId)||!isCurrent())throw Error('Encrypted on-device readback could not be verified. The hole did not advance; keep this screen open and retry.');
  return readback.rounds;
}

/** Manual scores do not need course/par/yardage/Watch data; navigation follows verified encrypted readback only. */
export async function saveManualHoleBeforeAdvance(round:FieldRound,index:number,puttFeet:readonly number[],persist:(round:FieldRound)=>Promise<boolean>):Promise<{round:FieldRound;nextIndex:number;completed:boolean}> {
  if(round.publicId)throw Error('This helper is for manual rounds only.');
  const current=round.holes[index];
  if(!current||current.strokes===null)throw Error('Enter this hole’s strokes before advancing.');
  if(puttFeet.length>10||puttFeet.some(value=>!Number.isFinite(value)||value<0||value>300))throw Error('Enter up to 10 valid putt distances.');
  const updated=replaceFieldHole(round,index,{puttFeet:[...puttFeet]});
  if(!(await persist(updated)))throw Error('Encrypted score could not be verified. The hole did not advance; keep this screen open and retry.');
  const last=index===fieldRoundHoleCount(round)-1;
  return {round:updated,nextIndex:last?index:index+1,completed:last};
}
