import {fieldRoundHoleCount,replaceFieldHole,validateFieldRound,type FieldRound} from './fieldRound';

export type PhoneFieldRoundStorage = Readonly<{
  readPhoneFieldRounds?: (config:{memberScope:string})=>Promise<{schemaVersion:string;memberScope:string;rounds:FieldRound[]}>;
  writePhoneFieldRounds?: (config:{memberScope:string;rounds:FieldRound[]})=>Promise<{saved:boolean;memberScope:string;roundCount:number}>;
}>;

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
