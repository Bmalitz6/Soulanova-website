import {phoneFieldRoundsReadbackMatches,type PhoneFieldRoundStorage} from './phoneRoundStorage';
import type {FieldRound} from './fieldRound';

export interface AndroidRoundVault {
  readSnapshot(memberScope:string):Promise<string|null>;
  replaceSnapshot(memberScope:string,expected:string|null,next:string):Promise<boolean>;
}

const schemaVersion='soulanova.phone-field-rounds.v1';
const byId=(left:FieldRound,right:FieldRound)=>left.id.localeCompare(right.id);
const scoreConflict='This scorecard changed before it could be saved. Close and reopen the scorecard, then retry.';

export function createAndroidPhoneRoundStorage(vault:AndroidRoundVault):PhoneFieldRoundStorage {
  const snapshot=(raw:string|null,memberScope:string)=>{
    let value;
    try {value=raw===null?{schemaVersion,memberScope,rounds:[]}:JSON.parse(raw);}
    catch {throw Error('The saved scorecards could not be verified for this account.');}
    if(value?.schemaVersion!==schemaVersion||value.memberScope!==memberScope||!Array.isArray(value.rounds)){
      throw Error('The saved scorecards could not be verified for this account.');
    }
    return value as {schemaVersion:typeof schemaVersion;memberScope:string;rounds:FieldRound[]};
  };
  return {
    conditionalWrites:true,
    async readPhoneFieldRounds({memberScope}){
      return snapshot(await vault.readSnapshot(memberScope),memberScope);
    },
    async writePhoneFieldRounds({memberScope,rounds,expectedRounds,isCurrent}){
      if(!expectedRounds||!isCurrent?.())throw Error('Reopen the scorecard before saving this round.');
      const raw=await vault.readSnapshot(memberScope);
      const current=snapshot(raw,memberScope);
      const savedById=[...current.rounds].sort(byId);
      if(!phoneFieldRoundsReadbackMatches({...current,rounds:savedById},[...expectedRounds].sort(byId),memberScope)){
        throw Error(scoreConflict);
      }
      if(!isCurrent())throw Error('Your signed-in account changed. Reopen the scorecard and retry.');
      if(!await vault.replaceSnapshot(memberScope,raw,JSON.stringify({schemaVersion,memberScope,rounds}))){
        throw Error(scoreConflict);
      }
      return {saved:true,memberScope,roundCount:rounds.length};
    },
  };
}
