import {isPhoneRoundServerReady} from './roundSync';
import {readMemberPhoneRounds,type PhoneFieldRoundStorage} from './phoneRoundStorage';
import type {FieldRound} from './fieldRound';

/** Read-only recovery for the current READY member round when the host was recreated.
 * It never registers/syncs a round and never opens a provider or Watch route. */
export async function readReadyMemberRoundForWatch(
  storage:PhoneFieldRoundStorage|undefined,
  input:{memberId:string;currentMember:()=>string|null;sessionCurrent:()=>boolean;roundId?:string|null},
):Promise<FieldRound|null>{
  const rounds=await readMemberPhoneRounds(storage,input);
  if(input.currentMember()!==input.memberId||!input.sessionCurrent())return null;
  return rounds.find(round=>round.memberId===input.memberId&&!round.deletion&&!round.completedAt&&
    typeof round.publicId==='string'&&/^[-A-Za-z0-9_:]{1,150}$/.test(round.publicId)&&(!input.roundId||round.id===input.roundId)&&isPhoneRoundServerReady(round))??null;
}

/** Backward-compatible symbol alias; selection is course-neutral. */
export const readReadyStonyFordRoundForWatch = readReadyMemberRoundForWatch;

export function firstUnplayedWatchHole(round:FieldRound):number{
  const count=round.holesToPlay===9?9:18;
  const index=round.holes.slice(0,count).findIndex(hole=>hole.strokes===null);
  return index<0?count:index+1;
}
