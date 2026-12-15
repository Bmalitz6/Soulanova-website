import {Platform} from 'react-native';
import {productionGolfEnabled} from './internalTestFlightPolicy';
import {supabase,supabaseProjectUrl} from '../supabase';
import {manualRoundAccountPayload,type ManualRoundAccountWriter} from './manualRoundAccount';

const development='https://rhkaerduobytsmezllpe.supabase.co';
const accountSyncEnabled=productionGolfEnabled||(Platform.OS==='android'&&supabaseProjectUrl===development);
export const saveManualRoundToAccount:ManualRoundAccountWriter|undefined=accountSyncEnabled?async(round,isCurrent)=>{
  const payload=manualRoundAccountPayload(round);
  if(!payload||!supabase||!isCurrent())return false;
  const {data,error}=await supabase.auth.getSession();
  if(error||data.session?.user.id!==round.memberId||data.session.user.is_anonymous||!isCurrent())return false;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{
    const result=await supabase.rpc('soulgolf_save_manual_round',payload).abortSignal(controller.signal);
    return !result.error&&result.data===true&&isCurrent();
  }finally{clearTimeout(timeout);}
}:undefined;
