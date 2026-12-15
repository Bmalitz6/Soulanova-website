import {validateFieldRound,type FieldRound} from './fieldRound';
import {readMemberPhoneRounds,writeAndVerifyPhoneFieldRounds,type PhoneFieldRoundStorage} from './phoneRoundStorage';
import {roundScorecardFacts} from './roundHistoryModel';

const currentFor=(memberId:string,currentMember:()=>string|null,sessionCurrent:()=>boolean)=>currentMember()===memberId&&sessionCurrent();

export function roundDeletionConfirmation(round:FieldRound){
 const facts=roundScorecardFacts(round);
 return Object.freeze({title:'Delete this round?',message:`${round.courseName}\n${new Date(round.completedAt??round.startedAt).toLocaleDateString()}\n${facts.totals.played?`${facts.totals.strokes} strokes`:'No saved strokes'} · ${facts.puttsTotal===null?'putts unavailable':`${facts.puttsTotal} putts`}\n\nThis removes only this round from your history. Its encrypted record is retained until the account deletion is acknowledged.`});
}

/** Soft-delete exactly one current-member round in the encrypted store; score/event bytes remain recoverable. */
export async function markMemberRoundDeleted(storage:PhoneFieldRoundStorage|undefined,input:{memberId:string;roundId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;now?:string}):Promise<FieldRound>{
 const current=()=>currentFor(input.memberId,input.currentMember,input.sessionCurrent);
 if(!current())throw Error('Your signed-in account changed. No round was deleted.');
 const rounds=await readMemberPhoneRounds(storage,{memberId:input.memberId,currentMember:input.currentMember,sessionCurrent:input.sessionCurrent});
 if(!current())throw Error('Your signed-in account changed. No round was deleted.');
 const round=rounds.find(value=>value.id===input.roundId);
 if(!round||round.memberId!==input.memberId)throw Error('This round is not available in the current account. No other round was changed.');
 if(round.deletion)return round;
 const now=input.now??new Date().toISOString();
 if(!Number.isFinite(Date.parse(now)))throw Error('Deletion time could not be verified. No round was deleted.');
 const deleted={...round,deletion:{requestedAt:now,status:'pending' as const},updatedAt:now};
 const result=await writeAndVerifyPhoneFieldRounds(storage,input.memberId,rounds.map(value=>value.id===round.id?deleted:value),current,rounds);
 const verified=result.find(value=>value.id===round.id);
 if(!verified?.deletion||verified.deletion.status!=='pending')throw Error('The encrypted deletion marker could not be verified. The round remains visible.');
 return verified;
}

export function visibleMemberRounds(rounds:readonly FieldRound[],memberId:string){
 return rounds.filter(round=>round.memberId===memberId&&!round.deletion).map(round=>validateFieldRound(round,memberId));
}

/** Keep an account's pending local tombstones authoritative over a later server history refresh. */
export function visibleCloudRounds<T extends {round:{roundId:string}}>(remote:readonly T[],local:readonly FieldRound[],memberId:string){
 const hidden=new Set(local.filter(round=>round.memberId===memberId&&round.deletion).map(round=>round.id));
 return remote.filter(item=>!hidden.has(item.round.roundId));
}
