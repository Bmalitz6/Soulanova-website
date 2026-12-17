import {supabase,supabaseProjectUrl} from './supabase';

const paths:Readonly<Record<string,string>>={
  'https://rhkaerduobytsmezllpe.supabase.co':'/storage/v1/object/sign/soulanova-paid-media-dev/soulanova-member-media-stage/',
  'https://dscbavbnlubfmfhudqwy.supabase.co':'/storage/v1/object/sign/soulanova-paid-program-media/',
};
const origin=supabaseProjectUrl;
const basePath=origin?paths[origin]:undefined;

export const memberProgramMediaConfigured=!!(supabase&&basePath);

type MediaRequest={program:'chair-yoga';movementId:string;pass:number}|
  {program:'meditation';voice:string;ocean:string};

export async function readMemberProgramMedia(memberId:string,body:MediaRequest){
  const client=supabase;
  if(!client||!memberProgramMediaConfigured)throw Error('Media unavailable');
  const {data:{session}}=await client.auth.getSession();
  if(!session||session.user.id!==memberId||session.user.is_anonymous)throw Error('Sign in required');
  const {data,error}=await client.functions.invoke('membership-program-media',{
    body,headers:{Authorization:'Bearer '+session.access_token},
  });
  const {data:{session:current}}=await client.auth.getSession();
  if(error||!current||current.user.id!==memberId||current.user.is_anonymous||!data||
    typeof data.expiresAt!=='number'||!Number.isFinite(data.expiresAt)||data.expiresAt<=Date.now()){
    throw Error('Media unavailable');
  }
  return data;
}

export function validateMemberProgramURL(value:unknown,folder:MediaRequest['program'],filename:string,exact=true){
  if(!basePath||typeof value!=='string')throw Error('Media unavailable');
  const url=new URL(value);
  const path=basePath+folder+'/';
  const object=decodeURIComponent(url.pathname.slice(path.length));
  if(url.origin!==origin||url.username||url.password||url.hash||!url.searchParams.get('token')||
    !url.pathname.startsWith(path)||!object||object.includes('/')||
    (exact?object!==filename:!object.endsWith(filename))){
    throw Error('Media unavailable');
  }
  return value;
}
