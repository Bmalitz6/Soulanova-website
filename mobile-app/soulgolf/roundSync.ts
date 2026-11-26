import {fieldRoundHoleCount,sameFieldRoundEvent,type FieldRound} from './fieldRound';

export type PhoneRoundEvent=Readonly<{
 schemaVersion:1;id:string;roundId:string;publicId:'2XS4FGGP'|'2FYFPX7Z';sequence:number;
 kind:'score'|'endRound';hole:number|null;strokes:number|null;putts:number|null;puttFeet:number[];
 teeClubId:string;fairway:'hit'|'left'|'right'|'na'|null;bunkerShots:number;penalties:number;occurredAt:number;
}>;
export type RoundSyncResult=Readonly<{ok:boolean;revision?:number;acceptedEvents?:number;acceptedEventIds?:readonly string[];httpStatus?:number;reason?:'not-configured'|'account-changed'|'unauthorized'|'conflict'|'unavailable'|'invalid-response'}>;
export type CloudRoundResult=Readonly<{
 round:Readonly<{roundId:string;selection:Readonly<{publicId:string;courseId:string;teeId:string}>;startedAt:string;completedAt:string|null;currentHole:number;status:'in_progress'|'completed';revision:number}>;
 scores:readonly Readonly<{hole:number;strokes:number;putts:number|null;puttFeet:readonly number[];teeClubId:string;fairway:'hit'|'left'|'right'|'na'|null;bunkerShots:number;penalties:number}>[];
 statistics:Readonly<{holesScored:number;totalStrokes:number;totalPutts:number;penalties:number}>;
}>;
export type CloudRoundHistory=Readonly<{rounds:readonly CloudRoundResult[];statistics:Readonly<{roundCount:number;completedRounds:number;holesScored:number;totalStrokes:number;totalPutts:number;totalPenalties:number}>}>;
type RoundSyncResponse={round?:{roundId?:unknown;selection?:unknown;revision?:unknown;currentHole?:unknown;status?:unknown;completedAt?:unknown;deleted?:unknown};acceptedEvents?:unknown;eventReceipts?:unknown};
type FetchLike=(input:string|URL,init?:RequestInit)=>Promise<Response>;

const PUBLIC_IDS=new Set(['2XS4FGGP','2FYFPX7Z']);
/** A Watch authorization may use only a live account round with no local score events awaiting acknowledgement. */
export function isPhoneRoundServerReady(round:Pick<FieldRound,'sync'|'serverRevision'|'pendingEvents'|'deletion'|'completedAt'>):boolean{
 return !round.deletion&&!round.completedAt&&round.sync==='saved'&&!(round.pendingEvents?.length)&&Number.isSafeInteger(round.serverRevision)&&Number(round.serverRevision)>=0;
}
const uuid=()=>{const bytes=Array.from({length:16},()=>Math.floor(Math.random()*256));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=bytes.map(n=>n.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;};
export function makePhoneRoundEvent(round:FieldRound,holeNumber:number,kind:'score'|'endRound'='score',now=Date.now(),sequence=round.nextSequence??2):PhoneRoundEvent|null{
 if(!PUBLIC_IDS.has(String(round.publicId))||!Number.isSafeInteger(now)||now<1||!Number.isInteger(holeNumber)||holeNumber<1||holeNumber>fieldRoundHoleCount(round))return null;
 const hole=round.holes[holeNumber-1];
 if(!hole||!Number.isSafeInteger(sequence)||sequence<2||sequence%2!==0||sequence>Number.MAX_SAFE_INTEGER)return null;
 const common={schemaVersion:1 as const,id:uuid(),roundId:round.id,publicId:round.publicId as PhoneRoundEvent['publicId'],sequence,puttFeet:[] as number[],occurredAt:now};
 if(kind==='endRound')return Object.freeze({...common,kind,hole:null,strokes:null,putts:null,teeClubId:'',fairway:null,bunkerShots:0,penalties:0});
 if(hole.strokes===null||!Number.isInteger(hole.strokes)||hole.strokes<1||hole.strokes>30||hole.putts!==null&&(!Number.isInteger(hole.putts)||hole.putts<0||hole.putts>hole.strokes)||hole.bunkerShots>hole.strokes||hole.penalties>hole.strokes)return null;
 const puttFeet=hole.puttFeet??[];if(!Array.isArray(puttFeet)||puttFeet.length>10||puttFeet.some(n=>!Number.isFinite(n)||n<0||n>300))return null;
 return Object.freeze({...common,puttFeet:[...puttFeet],kind,hole:holeNumber,strokes:hole.strokes,putts:hole.putts,teeClubId:hole.teeClubId,fairway:hole.fairway,bunkerShots:hole.bunkerShots,penalties:hole.penalties});
}
export function queuePhoneRoundEvent(round:FieldRound,event:PhoneRoundEvent):FieldRound{
 if(event.roundId!==round.id||event.publicId!==round.publicId||event.sequence%2!==0)throw Error('Round event binding changed.');
 const byId=new Map((round.pendingEvents??[]).map(value=>[value.id,value]));const prior=byId.get(event.id);if(prior){if(!sameFieldRoundEvent(prior,event))throw Error('Conflicting duplicate round event.');return round;}byId.set(event.id,event);
 const pending=[...byId.values()].sort((a,b)=>a.sequence-b.sequence);if(pending.length>4096||new Set(pending.map(e=>e.sequence)).size!==pending.length)throw Error('Round sync queue is full or contains a sequence collision.');
 return{...round,pendingEvents:pending,nextSequence:Math.max(round.nextSequence??2,...pending.filter(e=>e.sequence%2===0).map(e=>e.sequence))+2,sync:'pending'};
}
export function reconcileAcceptedPhoneEvents(round:FieldRound,acceptedCount:number,revision:number,submittedEventIds?:readonly string[]):FieldRound{
 const pending=round.pendingEvents??[];
 if(!Number.isInteger(acceptedCount)||acceptedCount<0||acceptedCount>Math.min(64,submittedEventIds?.length??pending.length)||!Number.isSafeInteger(revision)||revision<(round.serverRevision??0))throw Error('Invalid server round acknowledgement.');
 return reconcileAcceptedPhoneEventIds(round,submittedEventIds?submittedEventIds.slice(0,acceptedCount):pending.slice(0,acceptedCount).map(e=>e.id),revision,submittedEventIds);
}
export function reconcileAcceptedPhoneEventIds(round:FieldRound,acceptedEventIds:readonly string[],revision:number,submittedEventIds?:readonly string[]):FieldRound{
 const pending=round.pendingEvents??[],allowed=new Set(submittedEventIds??pending.map(event=>event.id));
 if(!Array.isArray(acceptedEventIds)||acceptedEventIds.length>64||new Set(acceptedEventIds).size!==acceptedEventIds.length||acceptedEventIds.some(id=>typeof id!=='string'||!allowed.has(id)||!pending.some(event=>event.id===id))||!Number.isSafeInteger(revision)||revision<(round.serverRevision??0))throw Error('Invalid server round acknowledgement.');
 const accepted=new Set(acceptedEventIds),synced=[...(round.syncedEventIds??[]),...acceptedEventIds],remaining=pending.filter(event=>!accepted.has(event.id));
 return{...round,pendingEvents:remaining,syncedEventIds:[...new Set(synced)].slice(-4096),serverRevision:revision,sync:remaining.length?'pending':'saved'};
}

const ROUND_SYNC_ORIGIN='https://rhkaerduobytsmezllpe.supabase.co';
const ROUND_SYNC_PATH='/functions/v1/soulgolf-round-sync';
export function developmentRoundSyncAllowed(input:{development:boolean;ownerFieldTest:boolean;supabaseUrl:string|null|undefined}):boolean{
 if(!input.development&&!input.ownerFieldTest||!input.supabaseUrl)return false;
 try{const value=new URL(input.supabaseUrl);return value.protocol==='https:'&&value.origin===ROUND_SYNC_ORIGIN&&!value.username&&!value.password&&!value.search&&!value.hash;}catch{return false;}
}
function allowedOrigin(value:string){try{const u=new URL(value);return u.origin===ROUND_SYNC_ORIGIN&&u.pathname==='/'&&!u.username&&!u.password&&!u.search&&!u.hash?u.origin:null;}catch{return null;}}
function sameSelection(a:unknown,b:Readonly<{publicId:string;courseId:string;teeId:string}>):boolean{
 if(!a||typeof a!=='object'||Array.isArray(a))return false;
 const value=a as Record<string,unknown>;
 return Object.keys(value).length===3&&value.publicId===b.publicId&&String(value.courseId)===b.courseId&&String(value.teeId)===b.teeId;
}
function conflictRound(value:unknown,roundId:string,selection:Readonly<{publicId:string;courseId:string;teeId:string}>,minimumRevision:number):RoundSyncResponse['round']|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const remote=(value as RoundSyncResponse).round;
 if(!remote||remote.roundId!==roundId||!sameSelection(remote.selection,selection)||!Number.isSafeInteger(remote.revision)||Number(remote.revision)<minimumRevision||remote.deleted===true)return null;
 return remote;
}
function verifiedReceiptPrefix(value:unknown,submitted:readonly PhoneRoundEvent[]):readonly string[]|null{
 if(!Array.isArray(value)||value.length>submitted.length)return null;
 const expected=new Map(submitted.map(event=>[event.id,event])),received=new Set<string>();
 for(const raw of value){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const receipt=raw as Record<string,unknown>,event=receipt.event as Record<string,unknown>|null;
  if(typeof receipt.eventId!=='string'||received.has(receipt.eventId)||!event)return null;
  const local=expected.get(receipt.eventId);
  if(!local||receipt.sequence!==local.sequence||receipt.kind!==local.kind||
    event.schemaVersion!==local.schemaVersion||event.id!==local.id||event.roundId!==local.roundId||event.publicId!==local.publicId||event.sequence!==local.sequence||event.kind!==local.kind||event.hole!==local.hole||event.strokes!==local.strokes||event.putts!==local.putts||event.occurredAt!==local.occurredAt||event.teeClubId!==local.teeClubId||event.fairway!==local.fairway||event.bunkerShots!==local.bunkerShots||event.penalties!==local.penalties||
    !Array.isArray(event.puttFeet)||event.puttFeet.length!==local.puttFeet.length||event.puttFeet.some((item,index)=>item!==local.puttFeet[index]))return null;
  received.add(receipt.eventId);
 }
 const ids=submitted.filter(event=>received.has(event.id)).map(event=>event.id);
 if(ids.length!==received.size||ids.some((id,index)=>submitted[index]?.id!==id))return null;
 return ids;
}
function acceptedPrefix(countValue:unknown,submitted:readonly PhoneRoundEvent[]):readonly string[]|null{
 // The current authenticated RPC returns its canonical round projection, not an acceptedEvents count.
 // Its transaction is all-or-conflict: HTTP 200 means each submitted stable ID was inserted or an exact duplicate.
 const count=countValue===undefined?submitted.length:countValue;
 if(!Number.isSafeInteger(count)||Number(count)<0||Number(count)>submitted.length)return null;
 return submitted.slice(0,Number(count)).map(event=>event.id);
}
function parseRoundResult(value:unknown):CloudRoundResult|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>,r=v.round as Record<string,unknown>|null,s=v.statistics as Record<string,unknown>|null;
 if(!r||typeof r!=='object'||!s||typeof s!=='object'||typeof r.roundId!=='string'||r.roundId.length>150||
   !r.selection||typeof r.selection!=='object'||Array.isArray(r.selection)||
   !['2XS4FGGP','2FYFPX7Z'].includes(String((r.selection as Record<string,unknown>).publicId))||
   !/^[A-Za-z0-9_-]{1,150}$/.test(String((r.selection as Record<string,unknown>).courseId))||
   !/^[A-Za-z0-9_-]{1,150}$/.test(String((r.selection as Record<string,unknown>).teeId))||
   typeof r.startedAt!=='string'||!Number.isFinite(Date.parse(r.startedAt))||
   !(r.completedAt===null||typeof r.completedAt==='string'&&Number.isFinite(Date.parse(r.completedAt)))||
   !Number.isInteger(r.currentHole)||Number(r.currentHole)<1||Number(r.currentHole)>18||
   !['in_progress','completed'].includes(String(r.status))||!Number.isSafeInteger(r.revision)||Number(r.revision)<0||!Array.isArray(v.scores)||v.scores.length>18)return null;
 const seen=new Set<number>(),scores=[] as CloudRoundResult['scores'][number][];
 for(const raw of v.scores){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const x=raw as Record<string,unknown>;
  if(!Number.isInteger(x.hole)||Number(x.hole)<1||Number(x.hole)>18||seen.has(Number(x.hole))||
   !Number.isInteger(x.strokes)||Number(x.strokes)<1||Number(x.strokes)>30||
   !(x.putts===null||Number.isInteger(x.putts)&&Number(x.putts)>=0&&Number(x.putts)<=Number(x.strokes))||
   !Array.isArray(x.puttFeet)||x.puttFeet.length>10||x.puttFeet.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>300)||
   typeof x.teeClubId!=='string'||x.teeClubId.length>100||
   !(x.fairway===null||['hit','left','right','na'].includes(String(x.fairway)))||
   !Number.isInteger(x.bunkerShots)||Number(x.bunkerShots)<0||Number(x.bunkerShots)>30||
   !Number.isInteger(x.penalties)||Number(x.penalties)<0||Number(x.penalties)>30)return null;
  seen.add(Number(x.hole));scores.push(Object.freeze({hole:Number(x.hole),strokes:Number(x.strokes),putts:x.putts===null?null:Number(x.putts),puttFeet:Object.freeze([...(x.puttFeet as number[])]),teeClubId:x.teeClubId,fairway:x.fairway as CloudRoundResult['scores'][number]['fairway'],bunkerShots:Number(x.bunkerShots),penalties:Number(x.penalties)}));
 }
 const stats=['holesScored','totalStrokes','totalPutts','penalties'];
 if(stats.some(k=>!Number.isSafeInteger(s[k])||Number(s[k])<0)||Number(s.holesScored)!==scores.length)return null;
 const selection=r.selection as Record<string,unknown>;
 return Object.freeze({round:Object.freeze({roundId:r.roundId,selection:Object.freeze({publicId:String(selection.publicId),courseId:String(selection.courseId),teeId:String(selection.teeId)}),startedAt:r.startedAt,completedAt:r.completedAt as string|null,currentHole:Number(r.currentHole),status:r.status as 'in_progress'|'completed',revision:Number(r.revision)}),scores:Object.freeze(scores),statistics:Object.freeze({holesScored:Number(s.holesScored),totalStrokes:Number(s.totalStrokes),totalPutts:Number(s.totalPutts),penalties:Number(s.penalties)})});
}
export function createPhoneRoundSyncClient(options:{origin:string;enabled:boolean;memberId:string;currentMember:()=>string|null;publishableKey:string;accessToken:()=>Promise<{token:string;memberId:string;anonymous:boolean}|null>;fetcher?:FetchLike}){
 const origin=allowedOrigin(options.origin),fetcher=options.fetcher??fetch;
 const authenticatedFetch=async(path:string,init:RequestInit)=>{
  if(!options.enabled||!origin||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(options.publishableKey))return{ok:false as const,reason:'not-configured' as const};
  if(options.currentMember()!==options.memberId)return{ok:false as const,reason:'account-changed' as const};
  const session=await options.accessToken();
  if(!session||session.anonymous||session.memberId!==options.memberId||options.currentMember()!==options.memberId)return{ok:false as const,reason:'account-changed' as const};
  if(!/^[A-Za-z0-9._~+/-]+=*$/.test(session.token)||session.token.length>8192)return{ok:false as const,reason:'unauthorized' as const};
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{const response=await fetcher(new URL(ROUND_SYNC_PATH,origin),{...init,signal:controller.signal,cache:'no-store',redirect:'error',headers:{apikey:options.publishableKey,authorization:`Bearer ${session.token}`,accept:'application/json',...(init.headers??{})}});if(options.currentMember()!==options.memberId)return{ok:false as const,reason:'account-changed' as const};if(response.status===401||response.status===403)return{ok:false as const,reason:'unauthorized' as const,httpStatus:response.status};return{ok:true as const,response};}catch{return{ok:false as const,reason:'unavailable' as const};}finally{clearTimeout(timer);}
 };
 return{async history():Promise<{ok:true;value:CloudRoundHistory}|{ok:false;reason:RoundSyncResult['reason']}>{
  const result=await authenticatedFetch(ROUND_SYNC_PATH,{method:'GET'});if(!result.ok)return result;
  const {response}=result;if(!response.ok)return{ok:false,reason:'unavailable'};
  if(!response.headers.get('cache-control')?.toLowerCase().includes('no-store'))return{ok:false,reason:'invalid-response'};
  try{const raw=await response.json() as Record<string,unknown>;if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};const summary=raw?.statistics as Record<string,unknown>|null;if(!Array.isArray(raw?.rounds)||raw.rounds.length>50||!summary||typeof summary!=='object')return{ok:false,reason:'invalid-response'};
   const rounds:CloudRoundResult[]=[];for(const item of raw.rounds){const parsed=parseRoundResult(item);if(!parsed)return{ok:false,reason:'invalid-response'};rounds.push(parsed);}
   const keys=['roundCount','completedRounds','holesScored','totalStrokes','totalPutts','totalPenalties'];if(keys.some(k=>!Number.isSafeInteger(summary[k])||Number(summary[k])<0)||Number(summary.roundCount)<rounds.length||Number(summary.completedRounds)<rounds.filter(r=>r.round.status==='completed').length)return{ok:false,reason:'invalid-response'};
   return{ok:true,value:Object.freeze({rounds:Object.freeze(rounds),statistics:Object.freeze({roundCount:Number(summary.roundCount),completedRounds:Number(summary.completedRounds),holesScored:Number(summary.holesScored),totalStrokes:Number(summary.totalStrokes),totalPutts:Number(summary.totalPutts),totalPenalties:Number(summary.totalPenalties)})})};
  }catch{return{ok:false,reason:'invalid-response'};}
 },async sync(round:FieldRound,currentHole:number):Promise<RoundSyncResult>{
  if(!options.enabled||!origin)return{ok:false,reason:'not-configured'};
  if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};
  if(!round.publicId||!PUBLIC_IDS.has(round.publicId)||round.memberId!==options.memberId)return{ok:false,reason:'invalid-response'};
  const events=(round.pendingEvents??[]).slice(0,64);
  const selection={publicId:round.publicId,courseId:String(round.courseId),teeId:String(round.teeId)};
  if(!/^[A-Za-z0-9_-]{1,150}$/.test(selection.courseId)||!/^[A-Za-z0-9_-]{1,150}$/.test(selection.teeId))return{ok:false,reason:'invalid-response'};
  try{
   const initial=await authenticatedFetch(ROUND_SYNC_PATH,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roundId:round.id,selection,currentHole,expectedRevision:round.serverRevision??0,events})});if(!initial.ok)return{ok:false,reason:initial.reason,httpStatus:initial.httpStatus};let response=initial.response;
   if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};
   if(response.status===401||response.status===403)return{ok:false,reason:'unauthorized',httpStatus:response.status};
   let reconciledIds:readonly string[]=[];
   if(response.status===409){
    let conflict:{error?:string;requiresReadback?:boolean}|null=null;try{conflict=await response.json() as {error?:string;requiresReadback?:boolean};}catch{}
    if(conflict?.error!=='ROUND_REVISION_CONFLICT'||conflict.requiresReadback!==true)return{ok:false,reason:'conflict',httpStatus:409};
    const read=await authenticatedFetch(ROUND_SYNC_PATH,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'get',roundId:round.id,eventIds:events.map(event=>event.id)})});
    if(!read.ok)return{ok:false,reason:read.reason,httpStatus:read.httpStatus};if(!read.response.ok||!read.response.headers.get('cache-control')?.toLowerCase().includes('no-store'))return{ok:false,reason:read.response.status===400?'invalid-response':'conflict',httpStatus:read.response.status};
    let value:RoundSyncResponse;try{value=await read.response.json() as RoundSyncResponse;}catch{return{ok:false,reason:'invalid-response'};}
    const remote=conflictRound(value,round.id,selection,round.serverRevision??0);if(!remote||!Number.isSafeInteger(remote.revision))return{ok:false,reason:'conflict'};
    const receiptIds=verifiedReceiptPrefix(value.eventReceipts,events);if(!receiptIds)return{ok:false,reason:'invalid-response'};reconciledIds=receiptIds;
    const missing=events.slice(receiptIds.length);
    if(missing.length){
     const retry=await authenticatedFetch(ROUND_SYNC_PATH,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roundId:round.id,selection,currentHole,expectedRevision:Number(remote.revision),events:missing})});
     if(!retry.ok)return{ok:false,reason:retry.reason,httpStatus:retry.httpStatus};if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};
     if(retry.response.status===409)return{ok:false,reason:'conflict',httpStatus:409};if(!retry.response.ok||!retry.response.headers.get('cache-control')?.toLowerCase().includes('no-store'))return{ok:false,reason:'invalid-response',httpStatus:retry.response.status};
     let retryValue:RoundSyncResponse;try{retryValue=await retry.response.json() as RoundSyncResponse;}catch{return{ok:false,reason:'invalid-response'};}
     const retryRemote=conflictRound(retryValue,round.id,selection,Number(remote.revision));if(!retryRemote||!Number.isSafeInteger(retryRemote.revision))return{ok:false,reason:'invalid-response'};
     const retriedIds=acceptedPrefix(retryValue.acceptedEvents,missing);if(!retriedIds)return{ok:false,reason:'invalid-response'};
     reconciledIds=[...receiptIds,...retriedIds];
     return{ok:true,revision:Number(retryRemote.revision),acceptedEvents:reconciledIds.length,acceptedEventIds:reconciledIds};
    }
    return{ok:true,revision:Number(remote.revision),acceptedEvents:receiptIds.length,acceptedEventIds:receiptIds};
   }
   if(!response.ok)return{ok:false,reason:'unavailable',httpStatus:response.status};
   if(!response.headers.get('cache-control')?.toLowerCase().includes('no-store'))return{ok:false,reason:'invalid-response',httpStatus:response.status};
   const value=await response.json() as RoundSyncResponse,remote=value?.round,rev=remote?.revision;
   if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};
   if(remote?.roundId!==round.id||!Number.isSafeInteger(rev)||Number(rev)<(round.serverRevision??0)||!sameSelection(remote.selection,selection))return{ok:false,reason:'invalid-response'};
   const acceptedIds=acceptedPrefix(value.acceptedEvents,events);if(!acceptedIds)return{ok:false,reason:'invalid-response'};
   return{ok:true,revision:Number(rev),acceptedEvents:acceptedIds.length,acceptedEventIds:acceptedIds};
  }catch{return{ok:false,reason:'unavailable'};}
 },async start(round:FieldRound,currentHole:number):Promise<RoundSyncResult>{
  if(!options.enabled||!origin)return{ok:false,reason:'not-configured'};
  if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};
  if(!round.publicId||!PUBLIC_IDS.has(round.publicId)||round.memberId!==options.memberId||round.completedAt)return{ok:false,reason:'invalid-response'};
  const selection={publicId:round.publicId,courseId:String(round.courseId),teeId:String(round.teeId)};
  if(!/^[A-Za-z0-9_-]{1,150}$/.test(selection.courseId)||!/^[A-Za-z0-9_-]{1,150}$/.test(selection.teeId)||!Number.isInteger(currentHole)||currentHole<1||currentHole>18)return{ok:false,reason:'invalid-response'};
  try{
   const initial=await authenticatedFetch(ROUND_SYNC_PATH,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roundId:round.id,selection,currentHole,expectedRevision:round.serverRevision??0,events:[]})});
   if(!initial.ok)return{ok:false,reason:initial.reason,httpStatus:initial.httpStatus};if(initial.response.status===401||initial.response.status===403)return{ok:false,reason:'unauthorized',httpStatus:initial.response.status};
   if(initial.response.status===409){let conflict:{error?:string;requiresReadback?:boolean}|null=null;try{conflict=await initial.response.json() as {error?:string;requiresReadback?:boolean};}catch{}if(conflict?.error!=='ROUND_REVISION_CONFLICT'||conflict.requiresReadback!==true)return{ok:false,reason:'conflict',httpStatus:409};const read=await authenticatedFetch(ROUND_SYNC_PATH,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'get',roundId:round.id})});if(!read.ok)return{ok:false,reason:read.reason,httpStatus:read.httpStatus};if(!read.response.ok||!read.response.headers.get('cache-control')?.toLowerCase().includes('no-store'))return{ok:false,reason:read.response.status===404?'conflict':'invalid-response',httpStatus:read.response.status};let value:RoundSyncResponse;try{value=await read.response.json() as RoundSyncResponse;}catch{return{ok:false,reason:'invalid-response',httpStatus:read.response.status};}const remote=conflictRound(value,round.id,selection,round.serverRevision??0);if(!remote||remote.status!=='in_progress'||remote.completedAt!==null)return{ok:false,reason:'conflict'};return{ok:true,revision:Number(remote.revision),acceptedEvents:0,acceptedEventIds:[]};}
   if(!initial.response.ok||!initial.response.headers.get('cache-control')?.toLowerCase().includes('no-store'))return{ok:false,reason:'invalid-response',httpStatus:initial.response.status};
   const value=await initial.response.json() as RoundSyncResponse,remote=value?.round,revision=remote?.revision;
   if(options.currentMember()!==options.memberId)return{ok:false,reason:'account-changed'};
   if(remote?.roundId!==round.id||!Number.isSafeInteger(revision)||Number(revision)<0||!sameSelection(remote.selection,selection))return{ok:false,reason:'invalid-response'};
   return{ok:true,revision:Number(revision),acceptedEvents:0};
  }catch{return{ok:false,reason:'unavailable'};}
 }};
}
