import {supabase,supabaseProjectUrl} from './supabase';

const origin='https://rhkaerduobytsmezllpe.supabase.co';
export const chairYogaMemberMediaConfigured=Boolean(supabase && supabaseProjectUrl===origin);

export async function readChairYogaMemberMedia(memberId:string,movementId:string,pass:number){
  const client=supabase;
  if(!client||!chairYogaMemberMediaConfigured)throw Error('Chair Yoga media is unavailable.');
  const {data:{session}}=await client.auth.getSession();
  if(!session||session.user.id!==memberId||session.user.is_anonymous)throw Error('Sign in to play Chair Yoga.');
  const {data,error}=await client.functions.invoke('membership-program-media',{
    body:{program:'chair-yoga',movementId,pass},
    headers:{Authorization:'Bearer '+session.access_token},
  });
  const {data:{session:current}}=await client.auth.getSession();
  if(error||!data||current?.user.id!==memberId||!(data.expiresAt>Date.now()))throw Error('Chair Yoga media is unavailable.');
  const validate=(value:unknown,extension:string)=>{
    if(typeof value!=='string')throw Error('Chair Yoga media is unavailable.');
    const url=new URL(value);
    const prefix='/storage/v1/object/sign/soulanova-paid-media-dev/soulanova-member-media-stage/chair-yoga/';
    if(url.origin!==origin||!url.pathname.startsWith(prefix)||!url.pathname.endsWith(extension)||
       url.pathname.slice(prefix.length).includes('/')||!url.searchParams.has('token'))throw Error('Chair Yoga media is unavailable.');
    return value;
  };
  return {videoURL:validate(data.videoURL,'.mp4'),narrationURL:data.narrationURL===null?null:validate(data.narrationURL,'.mp3')};
}
