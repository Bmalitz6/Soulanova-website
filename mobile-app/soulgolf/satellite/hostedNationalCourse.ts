import {supabase,supabaseProjectUrl} from '../../supabase';
import {productionV2Enabled} from '../../v2ReleasePolicy';
import {decodeNationalCoursePack,nationalCourseMaxBytes,type NationalCoursePack} from './nationalCoursePack';

const developmentOrigin='https://rhkaerduobytsmezllpe.supabase.co';
const productionOrigin='https://dscbavbnlubfmfhudqwy.supabase.co';
const courseId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const revision=/^[a-f0-9]{64}$/;
export type HostedCourseResult={kind:'available';pack:NationalCoursePack}|{kind:'missing'|'denied'|'unavailable'};

export function hostedNationalTestFlight(mode=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE,
 channel=process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL,origin=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN){
 return mode==='hosted-test'&&(channel==='v2-internal-testflight'||channel==='v2-external-testflight')&&origin===developmentOrigin;
}

/** Public V2 uses the isolated, production-member-authenticated content service. */
export function hostedNationalCourseEnabled(mode=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE,
 channel=process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL,origin=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN,
 release=process.env.EXPO_PUBLIC_SOULANOVA_V2_RELEASE){
 return hostedNationalTestFlight(mode,channel,origin)||
  (mode==='hosted-live'&&origin===developmentOrigin&&productionV2Enabled(channel,release));
}

/** A member credential can be sent only to the dedicated V2 delivery endpoint. */
export async function fetchHostedNationalPack(input:{origin:string;accessToken:string;id:string;revision?:string;signal?:AbortSignal},
 fetcher:typeof fetch=fetch):Promise<HostedCourseResult>{
 if(input.origin!==developmentOrigin||!courseId.test(input.id)||!input.accessToken||
   (input.revision!==undefined&&!revision.test(input.revision)))return {kind:'denied'};
 if(input.signal?.aborted)return {kind:'unavailable'};
 try{
  const response=await fetcher(input.origin+'/functions/v1/soulgolf-national-v2',{method:'POST',headers:{
   Authorization:'Bearer '+input.accessToken,Accept:'application/json','Content-Type':'application/json'},
   body:JSON.stringify({action:'course',publicCourseId:input.id,...(input.revision?{revision:input.revision}:{})}),redirect:'error',signal:input.signal});
  if(response.status===401||response.status===403)return {kind:'denied'};
  if(response.status===404)return {kind:'missing'};
  if(!response.ok||input.signal?.aborted)return {kind:'unavailable'};
  const raw=await response.text();
  if(raw.length>nationalCourseMaxBytes||input.signal?.aborted)return {kind:'unavailable'};
  const pack=decodeNationalCoursePack(JSON.parse(raw),input.id);
  return pack&&(!input.revision||pack.revision===input.revision)?{kind:'available',pack}:{kind:'missing'};
 }catch{return {kind:'unavailable'};}
}

export async function readHostedNationalPack(id:string,memberId:string,revision?:string,signal?:AbortSignal):Promise<HostedCourseResult>{
 if(!hostedNationalCourseEnabled()||!supabase||supabaseProjectUrl!==productionOrigin||!memberId)return {kind:'denied'};
 if(signal?.aborted)return {kind:'unavailable'};
 const controller=new AbortController();
 const abort=()=>controller.abort();
 signal?.addEventListener('abort',abort,{once:true});
 const timeout=setTimeout(abort,10000);
 try{
  const client=supabase;
  const attempt=async():Promise<HostedCourseResult>=>{
   const current=await client.auth.getSession();
   if(current.error||controller.signal.aborted)return {kind:'unavailable'};
   const session=current.data.session;
   if(session?.user.id!==memberId||session.user.is_anonymous||!session.access_token)return {kind:'denied'};
   const result=await fetchHostedNationalPack({origin:developmentOrigin,accessToken:session.access_token,id,revision,signal:controller.signal});
   if(controller.signal.aborted)return {kind:'unavailable'};
   const latest=await client.auth.getSession();
   if(controller.signal.aborted)return {kind:'unavailable'};
   if(latest.error||latest.data.session?.user.id!==memberId)return {kind:'denied'};
   return result;
  };
  const cancelled=new Promise<HostedCourseResult>(resolve=>controller.signal.addEventListener('abort',()=>resolve({kind:'unavailable'}),{once:true}));
  return await Promise.race([attempt(),cancelled]);
 }catch{return {kind:'unavailable'};}
 finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
