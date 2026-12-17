import {completeLocalFieldRound,fieldRoundHoleCount,fieldRoundIsFullyScored,fieldRoundNextHole,fieldRoundTeeForHole,mergeRoundEvents,newFieldRound,replaceFieldHole,upsertFieldRound,validateFieldRound,type FieldRound} from './fieldRound';
import {isPhoneRoundServerReady,makePhoneRoundEvent,queuePhoneRoundEvent,reconcileAcceptedPhoneEvents,reconcileAcceptedPhoneEventIds,type RoundSyncResult} from './roundSync';

export type PhoneFieldRoundStorage = Readonly<{
  conditionalWrites?: true;
  readPhoneFieldRounds?: (config:{memberScope:string})=>Promise<{schemaVersion:string;memberScope:string;rounds:FieldRound[]}>;
  writePhoneFieldRounds?: (config:{memberScope:string;rounds:FieldRound[];expectedRounds?:readonly FieldRound[];isCurrent?:()=>boolean})=>Promise<{saved:boolean;memberScope:string;roundCount:number}>;
  readManualWatchScorecards?: (config:{memberScope:string;roundIds:string[]})=>Promise<ManualWatchScorecard[]>;
  readPhoneRoundEvents?: (config:{memberScope:string;roundId:string})=>Promise<{roundId:string;events:import('./roundSync').PhoneRoundEvent[]}>;
  appendPhoneRoundEvent?: (config:{memberScope:string;event:import('./roundSync').PhoneRoundEvent})=>Promise<{saved:boolean;memberScope:string;roundId:string;events:import('./roundSync').PhoneRoundEvent[]}>;
}>;

export type IndividualHoleScoreInput=Readonly<{
  memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;
  selection:{publicId:string;courseId:string|number;teeId:string|number;backTeeId?:string|number;holeTeeId?:string|number;hole:number};
  strokes:number;putts:number;fairway?:FieldRound['holes'][number]['fairway'];penalties?:number;bunkerShots?:number;teeClubId?:string;sync?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;
}>;

/** Read the existing member-scoped encrypted round set for Rounds and phone scorecard restoration. */
export async function readMemberPhoneRounds(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean}):Promise<FieldRound[]>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  if(!current())throw Error('Your signed-in account changed. Reopen SoulGolf to restore saved rounds.');
  if(!storage?.readPhoneFieldRounds)throw Error('Secure score storage is unavailable.');
  const value=await storage.readPhoneFieldRounds({memberScope:input.memberId});
  if(value.schemaVersion!=='soulanova.phone-field-rounds.v1'||value.memberScope!==input.memberId||!Array.isArray(value.rounds)||value.rounds.some(round=>round.memberId!==input.memberId)||!current())throw Error('Encrypted scorecards could not be verified.');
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
  return rounds.sort((a,b)=>Number(b.isActive===true)-Number(a.isActive===true)||Date.parse(b.startedAt)-Date.parse(a.startedAt)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
}

export function phoneRoundPersistenceLabel(round:FieldRound,device='iPhone'){
  if(!round.publicId)return `Manual · saved on this ${device}`;
  return round.sync==='saved'&&!round.deletion&&!(round.pendingEvents?.length)&&typeof round.serverRevision==='number'&&Number.isSafeInteger(round.serverRevision)?'Saved to your Soulanova account.':`Saved on this ${device}. Account sync is pending.`;
}

export type PhoneCourseRoundSelection=Readonly<{
  publicId:string;courseId:string|number;courseName:string;countryCode?:string;teeId:string|number;backTeeId?:string|number;teeName:string;pars:readonly (number|null)[];
}>;

/** Pick one authoritative member-local round. For legacy records without an active marker,
 * the most recently started round wins; test edits to older rounds cannot steal Resume. */
export function currentMemberPhoneRound(rounds:readonly FieldRound[],preferredRoundId?:string|null):FieldRound|null{
  const playable=rounds.filter(round=>!round.deletion&&!round.completedAt);
  const marked=playable.filter(round=>round.isActive===true).sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  if(marked.length)return marked[0];
  const preferred=preferredRoundId?playable.find(round=>round.id===preferredRoundId&&round.isActive!==false):undefined;
  if(preferred)return preferred;
  return playable.filter(round=>round.isActive===undefined).sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]??null;
}

export function fieldRoundCurrentHole(round:FieldRound):number{
  const count=fieldRoundHoleCount(round);
  if(Number.isInteger(round.currentHole)&&round.currentHole!>=1&&round.currentHole!<=count)return round.currentHole!;
  const first=round.holes.slice(0,count).findIndex(hole=>hole.strokes===null);
  return first<0?count:first+1;
}

/** Atomically queue a score with its resume position before the UI changes holes. */
export function queuePhoneRoundScore(round:FieldRound,holeIndex:number,occurredAt:number):FieldRound{
  const hole=round.holes[holeIndex];
  if(!hole||hole.strokes===null||!Number.isSafeInteger(occurredAt)||occurredAt<1)throw Error('A valid saved hole score is required.');
  const seed={...round,nextSequence:round.nextSequence??2};
  const event=makePhoneRoundEvent(seed,hole.number,'score',occurredAt,seed.nextSequence);
  if(!event)throw Error('This hole does not contain a valid score to save.');
  const queued=queuePhoneRoundEvent(seed,event);
  return{...queued,isActive:true,currentHole:fieldRoundIsFullyScored(queued)?hole.number:fieldRoundNextHole(queued,hole.number),updatedAt:new Date(occurredAt).toISOString()};
}

/** Keep exactly one in-progress round active. Scores, completion history, and events are unchanged. */
export function activatePhoneRoundAtHole(rounds:readonly FieldRound[],roundId:string,hole:number):FieldRound[]{
  const target=rounds.find(round=>round.id===roundId);
  if(!target||target.completedAt||target.deletion||!Number.isInteger(hole)||hole<1||hole>fieldRoundHoleCount(target))throw Error('The active round position is invalid.');
  return rounds.map(round=>{
    if(round.id===roundId)return{...round,isActive:true,currentHole:hole};
    if(!round.completedAt&&!round.deletion&&round.isActive===true)return{...round,isActive:false};
    return round;
  });
}

/** Persist a round edit without allowing stale active markers to redirect Resume.
 * Finishing/deleting the current round clears every in-progress marker; normal
 * edits atomically make the edited round the sole active round. */
export function phoneRoundSetAfterWrite(rounds:readonly FieldRound[],round:FieldRound,memberId:string):FieldRound[]{
  const rows=upsertFieldRound(rounds,round,memberId);
  if(round.completedAt)return rows.map(value=>value.isActive===false?value:{...value,isActive:false});
  if(round.deletion)return rows.map(value=>value.id===round.id?{...value,isActive:false}:value);
  return activatePhoneRoundAtHole(rows,round.id,fieldRoundCurrentHole(round));
}

/** Start or resume only a verified course/tee round. Manual rounds remain separate and untouched. */
export async function startOrResumePhoneCourseRound(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;selection:PhoneCourseRoundSelection;currentHole?:number;now?:string;randomSuffix?:string}):Promise<{round:FieldRound;resumed:boolean}>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  if(!current())throw Error('Your signed-in account changed. Reopen SoulGolf to start this round.');
  const selection=input.selection;
  if(!/^[A-Za-z0-9_-]{1,150}$/.test(selection.publicId)||!selection.courseName.trim()||!selection.teeName.trim()||selection.pars.length!==18||selection.pars.some(par=>par!==null&&(!Number.isInteger(par)||par<3||par>6)))throw Error('The selected course and tee could not be verified. No round was started.');
  const rounds=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
  const active=currentMemberPhoneRound(rounds),existing=active&&active.publicId===selection.publicId&&String(active.courseId)===String(selection.courseId)&&String(active.teeId)===String(selection.teeId)&&(!active.backTeeId||!selection.backTeeId||String(active.backTeeId)===String(selection.backTeeId))?active:null;
  if(existing){const hole=input.currentHole??fieldRoundCurrentHole(existing),updated=selection.backTeeId&&!existing.backTeeId?{...existing,backTeeId:selection.backTeeId}:existing,base=rounds.map(round=>round.id===existing.id?updated:round),activated=activatePhoneRoundAtHole(base,existing.id,hole),selected=activated.find(round=>round.id===existing.id)!;if(JSON.stringify(activated)!==JSON.stringify(rounds)){const verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,activated,current,rounds);return{round:verified.find(round=>round.id===existing.id)!,resumed:true};}return{round:selected,resumed:true};}
  const now=input.now??new Date().toISOString(),suffix=input.randomSuffix??Math.random().toString(36).slice(2,10);
  const round=newFieldRound({id:`round-${selection.publicId}-${Date.parse(now)}-${suffix}`,memberId:input.memberId,publicId:selection.publicId,courseId:selection.courseId,courseName:selection.courseName,countryCode:selection.countryCode,teeId:selection.teeId,backTeeId:selection.backTeeId,teeName:selection.teeName,pars:selection.pars,holesToPlay:18,currentHole:input.currentHole??1},now);
  const rows=activatePhoneRoundAtHole(upsertFieldRound(rounds,round,input.memberId),round.id,input.currentHole??1);
  const verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,rows,current,rounds);
  const saved=verified.find(value=>value.id===round.id);
  if(!saved)throw Error('The new course round was not present in encrypted readback. No score entry was enabled.');
  return{round:saved,resumed:false};
}

/** Complete an explicitly finished course round exactly once, preserving its encrypted scores and sync queue. */
export async function completePhoneCourseRound(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;roundId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;selection:Pick<PhoneCourseRoundSelection,'publicId'|'courseId'|'teeId'>;sync?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;now?:string}):Promise<{round:FieldRound;synced:boolean}>{
 const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
 if(!current())throw Error('Your signed-in account changed. Reopen SoulGolf and retry.');
 const rows=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
 let round=rows.find(value=>value.id===input.roundId)??null;
 if(!round||round.memberId!==input.memberId||round.publicId!==input.selection.publicId||String(round.courseId)!==String(input.selection.courseId)||String(round.teeId)!==String(input.selection.teeId))throw Error('The active course round changed. Your saved scores remain unchanged.');
 const roundId=round.id;
 if(round.completedAt)return{round,synced:round.sync==='saved'&&!(round.pendingEvents?.length)};
 if(currentMemberPhoneRound(rows)?.id!==roundId)throw Error('The active course round changed. Your saved scores remain unchanged.');
 const count=fieldRoundHoleCount(round);
 if(round.holes.slice(0,count).some(hole=>hole.strokes===null))throw Error(`Save a score for all ${count} holes before finishing this round.`);
 const now=input.now??new Date().toISOString(),occurredAt=Date.parse(now),sequence=round.nextSequence??2;
 if(!Number.isSafeInteger(occurredAt)||occurredAt<1)throw Error('Round completion time is invalid.');
 const event=makePhoneRoundEvent(round,count,'endRound',occurredAt,sequence);
 if(!event)throw Error('Round completion could not be prepared. Your scores remain unchanged.');
 round={...queuePhoneRoundEvent(round,event),completedAt:now,currentHole:count,isActive:false,updatedAt:now};
 let verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,phoneRoundSetAfterWrite(rows,round,input.memberId),current,rows);
 round=verified.find(value=>value.id===roundId)!;
 if(storage?.appendPhoneRoundEvent){try{const appended=await storage.appendPhoneRoundEvent({memberScope:input.memberId,event});if(appended.saved&&appended.memberScope===input.memberId&&appended.roundId===roundId&&current()){const merged=mergeRoundEvents(round,appended.events);verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,phoneRoundSetAfterWrite(verified,merged,input.memberId),current,verified);round=verified.find(value=>value.id===roundId)!;}}catch{/* The readback-verified encrypted round still contains the completion event. */}}
 let synced=false;
 if(input.sync&&round.pendingEvents?.length&&current())try{const submitted=round.pendingEvents.map(value=>value.id),result=await input.sync(round,count);if(result.ok&&current()){round=result.acceptedEventIds?reconcileAcceptedPhoneEventIds(round,result.acceptedEventIds,result.revision??round.serverRevision??0,submitted):reconcileAcceptedPhoneEvents(round,result.acceptedEvents??0,result.revision??round.serverRevision??0,submitted);round={...round,sync:round.pendingEvents?.length?'pending':'saved'};verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,phoneRoundSetAfterWrite(verified,round,input.memberId),current,verified);round=verified.find(value=>value.id===roundId)!;synced=round.sync==='saved'&&!(round.pendingEvents?.length);}}catch{/* Completed history stays durable locally; pending account sync can recover later. */}
 return{round,synced};
}

/** Persist a golfer's selected hole immediately through the existing encrypted phone-round vault. */
export async function persistPhoneRoundPosition(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;roundId:string;currentHole:number;currentMember:()=>string|null;sessionCurrent:()=>boolean}):Promise<FieldRound|null>{
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  const rounds=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
  const round=rounds.find(value=>value.id===input.roundId&&!value.completedAt&&!value.deletion);
  if(!round)return null;
  const rows=activatePhoneRoundAtHole(rounds,round.id,input.currentHole);
  const verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,rows,current,rounds);
  return verified.find(value=>value.id===round.id)??null;
}

/** Move the existing active round only when the selected GPS course and tee match it. */
export async function persistCurrentMemberPhoneRoundPosition(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;publicId:PhoneCourseRoundSelection['publicId'];courseId:string|number;teeId:string|number;backTeeId?:string|number;currentHole:number;expectedRoundId?:string;currentMember:()=>string|null;sessionCurrent:()=>boolean}):Promise<FieldRound|null>{
  const rounds=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
  const active=currentMemberPhoneRound(rounds);
  if(!active||(input.expectedRoundId!==undefined&&(active.id!==input.expectedRoundId||input.currentHole>fieldRoundHoleCount(active)))||active.publicId!==input.publicId||String(active.courseId)!==String(input.courseId)||String(active.teeId)!==String(input.teeId)||
    ('backTeeId' in input&&String(active.backTeeId??'')!==String(input.backTeeId??'')))return null;
  const current=()=>input.currentMember()===input.memberId&&input.sessionCurrent();
  const rows=activatePhoneRoundAtHole(rounds,active.id,input.currentHole);
  const verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,rows,current,rounds);
  return verified.find(round=>round.id===active.id)??null;
}

/** Read the existing in-progress round for this course regardless of tee. This is
 * used only to warn before an explicit start would switch the active round to a
 * different tee; browsing course details never calls a round writer. */
export async function readActivePhoneCourseRound(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;selection:Pick<PhoneCourseRoundSelection,'publicId'|'courseId'>}):Promise<FieldRound|null>{
  const rounds=await readMemberPhoneRounds(storage,input);
  const active=currentMemberPhoneRound(rounds);
  return active&&active.publicId===input.selection.publicId&&String(active.courseId)===String(input.selection.courseId)?active:null;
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
    const verified=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,upsertFieldRound(rounds,updated,input.memberId),current,rounds);
    const saved=verified.find(value=>value.id===updated.id);
    if(!saved)return{round:latest,ready:false,attempted:true,reason:'storage-unavailable'};
    return{round:saved,ready:isPhoneRoundServerReady(saved),attempted:true};
  }catch{return{round:input.round,ready:false,attempted:true,reason:'storage-unavailable'};}
}

/** Fixed-vocabulary equality only. The selected record and source IDs never leave memory. */
export type ResumeScoreIdentity=Pick<FieldRound,'id'|'memberId'|'publicId'|'courseId'|'teeId'|'backTeeId'>;
export type ScoreOptionSource='pair'|'full'|'source';
export function resumeScoreBindingDecision(saved:ResumeScoreIdentity,active:FieldRound|null,selection:IndividualHoleScoreInput['selection'],source:ScoreOptionSource):string{
  const equal=(left:string|number|undefined,right:string|number|undefined)=>left===undefined||right===undefined?'u':left===right?'e':String(left)===String(right)?'c':'x';
  return `bind_${source}_r${equal(saved.id,active?.id)}_m${equal(saved.memberId,active?.memberId)}_p${equal(saved.publicId,active?.publicId)}_c${equal(saved.courseId,active?.courseId)}_f${equal(saved.teeId,active?.teeId)}_b${equal(saved.backTeeId,active?.backTeeId)}_mf${equal(saved.teeId,selection.teeId)}_mb${equal(saved.backTeeId,selection.backTeeId)}_af${equal(active?.teeId,selection.teeId)}_ab${equal(active?.backTeeId,selection.backTeeId)}_h${equal(fieldRoundTeeForHole(saved,selection.hole),selection.holeTeeId)}`;
}

export async function readIndividualHoleScore(storage:PhoneFieldRoundStorage|undefined,input:Pick<IndividualHoleScoreInput,'memberId'|'currentMember'|'sessionCurrent'|'selection'>&{onCheck?:(code:string)=>void;expectedRoundId?:string;resumeBinding?:{saved:ResumeScoreIdentity;source:ScoreOptionSource;report:(code:string)=>void}}):Promise<{round:FieldRound|null;strokes:number|null;putts:number|null;fairway:FieldRound['holes'][number]['fairway'];penalties:number;bunkerShots:number;teeClubId:string}>{
  if(input.currentMember()!==input.memberId||!input.sessionCurrent()){input.onCheck?.('score_member_context_mismatch');throw Error('Your signed-in account changed. Reopen SoulGolf to restore this score.');}
  if(!storage?.readPhoneFieldRounds){input.onCheck?.('score_storage_bridge_missing');throw Error('Secure score storage is unavailable.');}
  const value=await storage.readPhoneFieldRounds({memberScope:input.memberId}).catch(error=>{input.onCheck?.('score_round_store_read_failed');throw error;});
  if(value.schemaVersion!=='soulanova.phone-field-rounds.v1'||value.memberScope!==input.memberId||!Array.isArray(value.rounds)||value.rounds.some(round=>round.memberId!==input.memberId)){input.onCheck?.(value.memberScope!==input.memberId?'score_store_member_mismatch':'score_round_store_invalid');throw Error('Encrypted scorecards could not be verified.');}
  value.rounds.forEach(round=>validateFieldRound(round,input.memberId));
  const active=currentMemberPhoneRound(value.rounds),selection=input.selection;
  if(input.resumeBinding){const {saved,source,report}=input.resumeBinding;report(resumeScoreBindingDecision(saved,active,selection,source));}
  const expectedHoleTee=selection.holeTeeId??selection.teeId;
  const legacyBackTee=selection.hole>=10&&selection.backTeeId!==undefined&&active?.backTeeId===undefined&&String(selection.backTeeId)===String(expectedHoleTee);
  const expected=input.expectedRoundId?value.rounds.find(candidate=>candidate.id===input.expectedRoundId):undefined;
  const missingRound=expected?.completedAt?'score_expected_round_completed':expected?.deletion?'score_expected_round_deleted':
    expected?.isActive===false?'score_expected_round_inactive':input.expectedRoundId&&!expected?'score_expected_round_missing':'score_active_round_missing';
  const rejection=!active?missingRound:
    active.publicId!==selection.publicId?'score_public_course_id_mismatch':
    String(active.courseId)!==String(selection.courseId)?'score_course_id_mismatch':
    String(active.teeId)!==String(selection.teeId)?'score_front_tee_id_mismatch':
    selection.backTeeId&&active.backTeeId&&String(active.backTeeId)!==String(selection.backTeeId)?'score_back_tee_id_mismatch':
    String(fieldRoundTeeForHole(active,selection.hole))!==String(expectedHoleTee)&&!legacyBackTee?'score_effective_tee_id_mismatch':
    selection.hole>fieldRoundHoleCount(active)?'score_hole_out_of_range':null;
  const round=active&&!rejection?active.backTeeId===undefined&&selection.backTeeId!==undefined?{...active,backTeeId:selection.backTeeId}:active:null;
  if(rejection)input.onCheck?.(rejection);
  const reportReady=()=>input.onCheck?.(input.expectedRoundId&&round?.id!==input.expectedRoundId?'score_selected_round_id_mismatch':'score_active_round_verified');
  if(!round)return{round:null,strokes:null,putts:null,fairway:'na',penalties:0,bunkerShots:0,teeClubId:''};
  if(!storage.readPhoneRoundEvents){reportReady();const hole=round.holes[input.selection.hole-1];return{round,strokes:hole.strokes,putts:hole.putts,fairway:hole.fairway,penalties:hole.penalties,bunkerShots:hole.bunkerShots,teeClubId:hole.teeClubId};}
  const journal=await storage.readPhoneRoundEvents({memberScope:input.memberId,roundId:round.id}).catch(error=>{input.onCheck?.('score_journal_read_failed');throw error;});
  if(journal.roundId!==round.id||input.currentMember()!==input.memberId||!input.sessionCurrent()){input.onCheck?.(journal.roundId!==round.id?'score_journal_round_id_mismatch':'score_journal_member_mismatch');throw Error('Encrypted score journal account binding changed.');}
  reportReady();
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
  if(read.schemaVersion!=='soulanova.phone-field-rounds.v1'||read.memberScope!==input.memberId||!Array.isArray(read.rounds)||read.rounds.some(round=>round.memberId!==input.memberId))throw Error('Encrypted scorecards could not be verified. No score was saved.');
  read.rounds.forEach(round=>validateFieldRound(round,input.memberId));
  const active=currentMemberPhoneRound(read.rounds),expectedHoleTee=input.selection.holeTeeId??input.selection.teeId,found=active&&active.publicId===input.selection.publicId&&String(active.courseId)===String(input.selection.courseId)&&String(active.teeId)===String(input.selection.teeId)&&(!input.selection.backTeeId||!active.backTeeId||String(active.backTeeId)===String(input.selection.backTeeId))&&(String(fieldRoundTeeForHole(active,input.selection.hole))===String(expectedHoleTee)||(input.selection.hole>=10&&input.selection.backTeeId!==undefined&&active.backTeeId===undefined&&String(input.selection.backTeeId)===String(expectedHoleTee)))?active:undefined;
  if(!found)throw Error('Start or resume a phone round for this course and tee before scoring this hole.');
  if(input.selection.hole>fieldRoundHoleCount(found))throw Error('This hole is outside the active 9-hole round.');
  let verifiedRows=read.rounds;
  let round=found.backTeeId===undefined&&input.selection.backTeeId!==undefined?{...found,backTeeId:input.selection.backTeeId}:found,journalEvents:import('./roundSync').PhoneRoundEvent[]=[];
  if(storage.readPhoneRoundEvents){const journal=await storage.readPhoneRoundEvents({memberScope:input.memberId,roundId:round.id});if(journal.roundId!==round.id||!current())throw Error('Encrypted score journal account binding changed. No score was saved.');journalEvents=journal.events;round=mergeRoundEvents(round,journal.events);}
  const index=input.selection.hole-1,prior=round.holes[index];
  const sameScore=prior.strokes===input.strokes&&prior.putts===input.putts&&prior.fairway===fairway&&prior.penalties===penalties&&prior.bunkerShots===bunkerShots&&prior.teeClubId===teeClubId;
  const matchesInput=(event:FieldRound['pendingEvents'] extends (infer E)[]|undefined?E:never)=>event.kind==='score'&&event.hole===input.selection.hole&&event.strokes===input.strokes&&event.putts===input.putts&&event.fairway===fairway&&event.penalties===penalties&&event.bunkerShots===bunkerShots&&event.teeClubId===teeClubId;
  const matchingEvents=[...(round.pendingEvents??[]),...journalEvents].filter(matchesInput),hasMatchingEvent=matchingEvents.length>0;
  if(sameScore&&hasMatchingEvent){
    const nextCurrentHole=fieldRoundIsFullyScored(round)?input.selection.hole:fieldRoundNextHole(round,input.selection.hole);
    if(round.currentHole!==nextCurrentHole||round.isActive!==true){
      const positionedRows=activatePhoneRoundAtHole(upsertFieldRound(read.rounds,{...round,isActive:true,currentHole:nextCurrentHole},input.memberId),round.id,nextCurrentHole);
      verifiedRows=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,positionedRows,current,verifiedRows);
      round=verifiedRows.find(value=>value.id===round.id)??round;
    }
    if(round.pendingEvents?.length&&input.sync){const submitted=round.pendingEvents.map(event=>event.id),result=await input.sync(round,input.selection.hole);if(result.ok&&current()){round=result.acceptedEventIds?reconcileAcceptedPhoneEventIds(round,result.acceptedEventIds,result.revision??round.serverRevision??0,submitted):reconcileAcceptedPhoneEvents(round,result.acceptedEvents??0,result.revision??round.serverRevision??0,submitted);round={...round,sync:round.pendingEvents?.length?'pending':'saved'};const rows=upsertFieldRound(verifiedRows,round,input.memberId);await writeAndVerifyPhoneFieldRounds(storage,input.memberId,rows,current,verifiedRows);}}
    const pendingIds=new Set((round.pendingEvents??[]).map(event=>event.id)),matchingAlreadySynced=matchingEvents.some(event=>round.syncedEventIds?.includes(event.id)&&!pendingIds.has(event.id));
    return{round,sync:round.sync==='saved'||matchingAlreadySynced?'saved':'pending'};
  }
  if(!sameScore)round=replaceFieldHole(round,index,{strokes:input.strokes,putts:input.putts,fairway,penalties,bunkerShots,teeClubId});
  const nextCurrentHole=fieldRoundIsFullyScored(round)?input.selection.hole:fieldRoundNextHole(round,input.selection.hole),positioned={...round,isActive:true,currentHole:nextCurrentHole};
  const positionedRows=activatePhoneRoundAtHole(upsertFieldRound(read.rounds,positioned,input.memberId),positioned.id,nextCurrentHole);
  if(!storage.conditionalWrites)verifiedRows=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,positionedRows,current,verifiedRows);
  round=positioned;
  const event=makePhoneRoundEvent(round,input.selection.hole,'score',Date.now(),round.nextSequence??2);
  if(!event)throw Error('The score could not be added to the round journal. The hole did not advance.');
  round=queuePhoneRoundEvent(round,event);
  let rows=activatePhoneRoundAtHole(upsertFieldRound(read.rounds,round,input.memberId),round.id,nextCurrentHole);
  rows=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,rows,current,verifiedRows);
  // The encrypted round set already contains the idempotent event. The separate native journal
  // is also updated when available; a failure leaves the encrypted local queue recoverable.
  if(storage.appendPhoneRoundEvent){try{const appended=await storage.appendPhoneRoundEvent({memberScope:input.memberId,event});if(appended.saved&&appended.memberScope===input.memberId&&appended.roundId===round.id&&current()){const latest=mergeRoundEvents(round,appended.events);if(JSON.stringify(latest.pendingEvents)!==JSON.stringify(round.pendingEvents)){round=latest;rows=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,upsertFieldRound(rows,round,input.memberId),current,rows);}}}catch{/* Keep the verified encrypted round queue for later recovery. */}}
  let sync:'saved'|'pending'='pending';
  if(input.sync&&current()){try{const result=await input.sync(round,input.selection.hole);if(result.ok&&current()){const ids=round.pendingEvents??[];round=result.acceptedEventIds?reconcileAcceptedPhoneEventIds(round,result.acceptedEventIds,result.revision??round.serverRevision??0,ids.map(value=>value.id)):reconcileAcceptedPhoneEvents(round,result.acceptedEvents??0,result.revision??round.serverRevision??0,ids.map(value=>value.id));sync=round.pendingEvents?.length?'pending':'saved';round={...round,sync};await writeAndVerifyPhoneFieldRounds(storage,input.memberId,upsertFieldRound(rows,round,input.memberId),current,rows);}}catch{/* Leave the encrypted pending event intact when offline or conflicted. */}}
  return{round,sync};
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
export async function writeAndVerifyPhoneFieldRounds(storage:PhoneFieldRoundStorage|undefined,memberId:string,rounds:FieldRound[],isCurrent:()=>boolean,expectedRounds?:readonly FieldRound[]):Promise<FieldRound[]> {
  if(!isCurrent())throw Error('Account changed; score was not saved. Sign in to the same account and retry.');
  if(!storage?.writePhoneFieldRounds||!storage.readPhoneFieldRounds)throw Error('Secure score storage is unavailable. Keep this screen open; no hole was advanced.');
  rounds.forEach(round=>validateFieldRound(round,memberId));
  const written=await storage.writePhoneFieldRounds({memberScope:memberId,rounds,...(storage.conditionalWrites?{expectedRounds,isCurrent}:{})});
  if(!written.saved||written.memberScope!==memberId||written.roundCount!==rounds.length||!isCurrent())throw Error('Encrypted on-device save could not be verified. The hole did not advance; keep this screen open and retry.');
  const readback=await storage.readPhoneFieldRounds({memberScope:memberId});
  if(!phoneFieldRoundsReadbackMatches(readback,rounds,memberId)||!isCurrent())throw Error('Encrypted on-device readback could not be verified. The hole did not advance; keep this screen open and retry.');
  return readback.rounds;
}

/** Manual scores do not need course/par/yardage/Watch data; navigation follows verified encrypted readback only. */
export function applyManualWatchScore(round:FieldRound,score:{hole:number;strokes:number;putts:number;penalties:number}):FieldRound|null{
  const {hole,strokes,putts,penalties}=score;
  if(round.publicId||round.deletion||round.completedAt||!round.isActive||hole!==fieldRoundCurrentHole(round)||
     !Number.isInteger(strokes)||strokes<1||strokes>30||
     !Number.isInteger(putts)||putts<0||putts>Math.min(10,strokes)||
     !Number.isInteger(penalties)||penalties<0||penalties>Math.min(10,strokes))return null;
   const scored=replaceFieldHole(round,hole-1,{strokes,putts,penalties});
  if(fieldRoundIsFullyScored(scored))return completeLocalFieldRound(scored);
  const count=fieldRoundHoleCount(scored);
  const unscored=scored.holes.slice(0,count).filter(value=>value.strokes===null);
  return {...scored,currentHole:(unscored.find(value=>value.number>hole)??unscored[0]).number};
}

export type ManualWatchScorecard = Readonly<{
  roundId: string;
  holeCount: number;
  scores: readonly Readonly<{hole:number;strokes:number;putts:number;penalties:number;editedAt:number}>[];
}>;

export async function readPairedManualWatchScorecards(storage:PhoneFieldRoundStorage|undefined,memberScope:string,rounds:readonly FieldRound[]) {
  if (!storage?.readManualWatchScorecards) return [];
  const roundIds = rounds.filter(round => !round.publicId && !round.deletion && round.id.startsWith('phone:'))
    .sort((left, right) => Number(right.isActive === true) - Number(left.isActive === true) ||
      Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
    .slice(0, 12).map(round => round.id);
  return roundIds.length ? storage.readManualWatchScorecards({memberScope,roundIds}) : [];
}

/** Merge the Watch's durable scores by hole. Repeated pulls and late edits never replace newer scores. */
export function mergeManualWatchScorecards(rounds: FieldRound[], cards: readonly ManualWatchScorecard[]): FieldRound[] {
  const byRound = new Map(cards.map(card => [card.roundId, card]));
  const merged = rounds.map(round => {
    const count = fieldRoundHoleCount(round);
    const card = byRound.get(round.id);
    if (!card || round.publicId || round.deletion || count !== card.holeCount) return round;
    let next = round;
    let latestScore: ManualWatchScorecard['scores'][number] | undefined;
    for (const score of card.scores) {
      const {hole, strokes, putts, penalties, editedAt} = score;
      if (!Number.isInteger(hole) || hole < 1 || hole > count || !Number.isInteger(strokes) || strokes < 1 || strokes > 30 ||
          !Number.isInteger(putts) || putts < 0 || putts > Math.min(10, strokes) ||
          !Number.isInteger(penalties) || penalties < 0 || penalties > Math.min(10, strokes) ||
          !Number.isSafeInteger(editedAt) || editedAt <= (next.holes[hole - 1].editedAt ?? 0) ||
          editedAt < Date.parse(round.startedAt) - 300_000 || editedAt > Date.now() + 300_000) continue;
      next = replaceFieldHole(next, hole - 1, {strokes, putts, penalties}, new Date(editedAt).toISOString());
      if (!latestScore || editedAt > latestScore.editedAt) latestScore = score;
    }
    if (!latestScore) return round;
    const updatedAt = new Date(Math.max(Date.parse(round.updatedAt), latestScore.editedAt)).toISOString();
    next = {...next, updatedAt};
    if (!next.completedAt && fieldRoundIsFullyScored(next)) return completeLocalFieldRound(next, updatedAt);
    if (next.completedAt) return next;
    const unscored = next.holes.slice(0, count).filter(hole => hole.strokes === null);
    const lastHole = latestScore.hole;
    return {...next, currentHole: (unscored.find(hole => hole.number > lastHole) ?? unscored[0]).number};
  });
  return merged.some((round, index) => round !== rounds[index]) ? merged : rounds;
}

/** A history refresh can recover Watch scores even when the round itself is closed. */
export async function reconcileManualWatchHistory(
 storage:PhoneFieldRoundStorage|undefined,
 identity:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean},
 rounds:FieldRound[],
):Promise<FieldRound[]> {
 if (!storage?.readManualWatchScorecards || !storage.writePhoneFieldRounds) return rounds;
 const isCurrent = () => identity.currentMember() === identity.memberId && identity.sessionCurrent();
 if (!isCurrent()) return rounds;
 const cards = await readPairedManualWatchScorecards(storage, identity.memberId, rounds);
 if (!cards.length || !isCurrent()) return rounds;
 if (!storage.readPhoneFieldRounds) return rounds;
 const snapshot = await storage.readPhoneFieldRounds({memberScope:identity.memberId});
 if (!isCurrent() || snapshot.schemaVersion !== 'soulanova.phone-field-rounds.v1' ||
     snapshot.memberScope !== identity.memberId || !Array.isArray(snapshot.rounds)) return rounds;
 const latest = snapshot.rounds;
 const merged = mergeManualWatchScorecards(latest, cards);
 if (merged === latest || !isCurrent()) return rounds;
 // Rebasing and comparing the encrypted set avoids overwriting a score
 // entered on iPhone while the Watch was replying.
 const conditionalStorage:PhoneFieldRoundStorage = {conditionalWrites:true,
  readPhoneFieldRounds:config=>storage.readPhoneFieldRounds!(config),
  writePhoneFieldRounds:({isCurrent:current,...input})=>{
   if (current && !current()) throw Error('Round history changed.');
   return storage.writePhoneFieldRounds!(input);
  },
 };
 return writeAndVerifyPhoneFieldRounds(conditionalStorage,identity.memberId,merged,isCurrent,latest);
}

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
