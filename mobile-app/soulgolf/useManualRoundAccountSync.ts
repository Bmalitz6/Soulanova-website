import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import type {FieldRound} from './fieldRound';
import {manualRoundAccountPayload} from './manualRoundAccount';
import {saveManualRoundToAccount} from './manualRoundAccountClient';

export function useManualRoundAccountSync(memberId:string|null|undefined,rounds:readonly FieldRound[],isCurrent:()=>boolean){
  const [confirmed,setConfirmed]=useState<Readonly<Record<string,string>>>({});
  const confirmedRef=useRef(confirmed);
  const queue=useRef(Promise.resolve());
  useEffect(()=>{
    const save=saveManualRoundToAccount;
    if(!memberId||!save)return;
    let live=true;
    let scheduled=false;
    const active=()=>live&&isCurrent()&&AppState.currentState==='active';
    const schedule=()=>{
      if(scheduled||!active())return;
      scheduled=true;
      queue.current=queue.current.then(async()=>{
        for(const round of rounds){
          if(!active())break;
          const payload=round.memberId===memberId?manualRoundAccountPayload(round):null;
          if(!payload)continue;
          const version=JSON.stringify(payload);
          if(confirmedRef.current[round.id]===version)continue;
          if(await save(round,active).catch(()=>false)&&active()){
            confirmedRef.current={...confirmedRef.current,[round.id]:version};
            setConfirmed(confirmedRef.current);
          }
        }
      }).catch(()=>{}).finally(()=>{scheduled=false;});
    };
    schedule();
    const subscription=AppState.addEventListener('change',schedule);
    const timer=setInterval(schedule,30000);
    return()=>{live=false;subscription.remove();clearInterval(timer);};
  },[memberId,rounds,isCurrent]);

  return (round:FieldRound)=>{
    if(!saveManualRoundToAccount||round.memberId!==memberId)return null;
    const payload=manualRoundAccountPayload(round);
    if(!payload)return null;
    return confirmed[round.id]===JSON.stringify(payload);
  };
}
