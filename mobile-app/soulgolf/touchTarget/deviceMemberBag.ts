import type {Club} from '../canonical/src/domain/types';
import {validateMemberBagSnapshot,validateMemberClubs,type MemberBagSnapshot,type MemberBagSource} from './memberBagCloud';

export type DeviceGolfBagStorage = {
  readGolfBagSnapshot(memberScope:string):Promise<string|null>;
  replaceGolfBagSnapshot(memberScope:string,expected:string|null,next:string):Promise<boolean>;
};

export function createDeviceMemberBag(
  memberId:string,
  currentMember:()=>string|null,
  storage:Partial<DeviceGolfBagStorage>|undefined,
):MemberBagSource|null{
  const read=storage?.readGolfBagSnapshot?.bind(storage);
  const replace=storage?.replaceGolfBagSnapshot?.bind(storage);
  if(!read||!replace)return null;

  let disposed=false;
  const checkMember=()=>{
    if(disposed||currentMember()!==memberId)throw Error('Account changed. Reopen Golf Bag.');
  };
  const readCurrent=async()=>{
    checkMember();
    const raw=await read(memberId);
    checkMember();
    if(raw===null){
      const snapshot:MemberBagSnapshot={schemaVersion:1,memberId,revision:0,clubs:[]};
      return {raw,snapshot};
    }
    try{return {raw,snapshot:validateMemberBagSnapshot(JSON.parse(raw),memberId)};}
    catch{throw Error('Your saved bag could not be verified.');}
  };
  const changed=()=>Error('Your bag changed. Reload it before saving.');
  return {
    async read(){return (await readCurrent()).snapshot;},
    async save(clubs:Club[],expectedRevision:number){
      const nextClubs=validateMemberClubs(clubs);
      const {raw,snapshot}=await readCurrent();
      if(snapshot.revision!==expectedRevision||snapshot.revision>=Number.MAX_SAFE_INTEGER)throw changed();
      const next=JSON.stringify({...snapshot,revision:snapshot.revision+1,clubs:nextClubs});
      checkMember();
      if(!await replace(memberId,raw,next))throw changed();
      const saved=await readCurrent();
      if(saved.raw!==next)throw changed();
      return saved.snapshot;
    },
    dispose(){disposed=true;},
  };
}
