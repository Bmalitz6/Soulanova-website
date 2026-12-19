import {supabase,supabaseProjectUrl} from './supabase';

export const supportCategories=[
 ['login','Login or account'],['billing','Billing or membership'],['soulgolf','SoulGolf'],['watch','Apple Watch or wearable'],
 ['soulwalk','SoulWalk'],['soulfuel','SoulFuel & nutrition'],['soulsafe','SoulSafe'],['workouts','Workouts & classes'],['other','Something else'],
] as const;
export type SupportCategory=typeof supportCategories[number][0];
export type SupportAttachment={mime:'image/jpeg'|'image/png';data:string};
export type SupportTicket={id:string;reference:string;category:SupportCategory;subject:string;status:'open'|'in_progress'|'resolved';source:string;createdAt:string;updatedAt:string;attachmentCount:number};
export type SupportDetail=SupportTicket&{description:string;messages:{id:string;author:'member'|'support';body:string;createdAt:string}[];attachments:{ordinal:number;mime:string}[]};
const messages:Record<string,string>={SUPPORT_SIGN_IN:'Your sign-in changed. Sign in again or submit a guest request.',SUPPORT_FORBIDDEN:'You do not have access to that request.',SUPPORT_NOT_FOUND:'Request not found.',SUPPORT_RATE_LIMIT:'Too many requests. Try again later or email support@soulanova.com.',SUPPORT_EMAIL_INVALID:'Enter a valid email address.',SUPPORT_INVALID:'Please check your request details.',SUPPORT_UPLOAD_TOO_LARGE:'The screenshots are too large.',SUPPORT_ATTACHMENT_INVALID:'Choose smaller JPEG or PNG screenshots.'};
const approvedOrigins=['https://dscbavbnlubfmfhudqwy.supabase.co','https://rhkaerduobytsmezllpe.supabase.co'];
export const supportCategoryLabel=(category:SupportCategory)=>supportCategories.find(([id])=>id===category)?.[1]??'Other';
export const supportStatusLabel=(status:SupportTicket['status'])=>({open:'Open',in_progress:'In progress',resolved:'Resolved'})[status];
export function newSupportRequestId(){
 if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
 // The identifier deduplicates requests; access is always checked separately.
 return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.floor(Math.random()*16);return (c==='x'?r:(r&3)|8).toString(16);});
}
export function initialSupportCategory(program:string):SupportCategory {
 const name=program.toLowerCase();
 if(name.includes('soulgolf'))return 'soulgolf';
 if(name.includes('soulwalk'))return 'soulwalk';
 if(name.includes('soulfuel'))return 'soulfuel';
 if(name.includes('soulsafe'))return 'soulsafe';
 return name==='soulanova'?'other':'workouts';
}
export function supportImage(data:string|null|undefined):SupportAttachment|null{
 if(!data||data.length>1048576||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return null;
 const mime=data.startsWith('/9j/')?'image/jpeg':data.startsWith('iVBORw0KGgo')?'image/png':null;
 return mime?{mime,data}:null;
}

export async function supportRequest<T>(action:string,memberId:string|null,params:Record<string,string>={},body?:Record<string,unknown>):Promise<T>{
 const origin=supabaseProjectUrl,key=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!origin||!approvedOrigins.includes(origin)||!supabase||!key)throw Error('Support is temporarily unavailable. Email support@soulanova.com.');
 const {data,error}=await supabase.auth.getSession();const current=data.session;
 if(error&&memberId)throw Error(messages.SUPPORT_SIGN_IN);
 const active=current&&!current.user.is_anonymous?current:null;
 if((active?.user.id??null)!==memberId)throw Error(messages.SUPPORT_SIGN_IN);
 const route=new URL('/functions/v1/support-center',origin);route.search=new URLSearchParams({action,...params}).toString();
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000);
 try{
  const response=await fetch(route.toString(),{method:body?'POST':'GET',headers:{apikey:key,...(active?{Authorization:'Bearer '+active.access_token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal});
  const value=await response.json();
  if(!response.ok)throw Error(messages[value?.error?.code]||'Support could not complete the request. Please try again.');
  const latest=await supabase.auth.getSession();const candidate=latest.data.session;
  if((candidate&&!candidate.user.is_anonymous?candidate.user.id:null)!==memberId)throw Error(messages.SUPPORT_SIGN_IN);
  return value as T;
 }finally{clearTimeout(timeout);}
}
