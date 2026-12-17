import {productionOrigin,requireProductionMember} from '../_shared/production-member-access.mjs';

const developmentOrigin='https://rhkaerduobytsmezllpe.supabase.co';
const buckets={
  [developmentOrigin]:'soulanova-paid-media-dev',
  [productionOrigin]:'soulanova-paid-program-media',
};
const approvedChairAudio=new Set([
  'IMG_4285-loop-1-miriam-review.mp3',
  'IMG_4285-loop-2-miriam-review.mp3',
]);
const lifetime=1800;
const reply=(status,body)=>Response.json(body,{status,headers:{
  'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
}});

async function developmentMember(origin,headers,fetcher){
  if(!headers.authorization?.startsWith('Bearer '))return {status:401,code:'SIGN_IN_REQUIRED'};
  const identity=await fetcher(origin+'/auth/v1/user',{headers,redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!identity.ok)return {status:401,code:'SIGN_IN_REQUIRED'};
  const user=await identity.json();
  if(!user.id||user.is_anonymous===true)return {status:401,code:'SIGN_IN_REQUIRED'};
  const entitlement=await fetcher(origin+'/rest/v1/rpc/soulanova_get_my_all_access',{
    method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}',
    redirect:'error',signal:AbortSignal.timeout(8000),
  });
  if(!entitlement.ok)return {status:503,code:'UNAVAILABLE'};
  const value=await entitlement.json();
  const access=Array.isArray(value)&&value.length===1?value[0]:value;
  if(access?.schemaVersion!==1||access.memberId!==user.id||access.entitlementKey!=='soulanova_all_access'||
    access.active!==true||(access.accessUntil!==null&&!(Date.parse(access.accessUntil)>Date.now()))){
    return {status:403,code:'MEMBERSHIP_REQUIRED'};
  }
  return {status:200};
}

export function createProgramMediaHandler({origin,publishableKey,serviceKey,meditation,chairYoga,fetcher=fetch,now=Date.now}){
  const bucket=buckets[origin];
  const production=origin===productionOrigin;
  const allowedFiles=new Set(meditation);
  const prefix=production?'':'soulanova-member-media-stage/';
  const storage=(path,init={})=>fetcher(origin+'/storage/v1'+path,{
    ...init,headers:{apikey:serviceKey,authorization:'Bearer '+serviceKey,...init.headers},
    redirect:'error',signal:AbortSignal.timeout(8000),
  });

  async function sign(folder,filename){
    const path='/object/sign/'+bucket+'/'+prefix+folder+'/'+encodeURIComponent(filename);
    const response=await storage(path,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({expiresIn:lifetime}),
    });
    if(!response.ok)throw Error('Storage unavailable');
    const value=await response.json();
    const signed=value.signedURL??value.signedUrl;
    if(typeof signed!=='string')throw Error('Invalid storage response');
    const url=new URL(signed.startsWith('/object/')?'/storage/v1'+signed:signed,origin);
    if(url.origin!==origin||url.pathname!=='/storage/v1'+path||url.username||url.password||url.hash||
      !url.searchParams.get('token'))throw Error('Invalid storage response');
    return url.href;
  }

  return async request=>{
    if(request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'});
    if(!bucket||!publishableKey||!serviceKey)return reply(503,{error:'UNAVAILABLE'});
    try{
      const member=production
        ?await requireProductionMember(request,{origin,publishableKey,fetcher})
        :await developmentMember(origin,{apikey:publishableKey,authorization:request.headers.get('authorization')},fetcher);
      if(member.status!==200)return reply(member.status,{error:member.code});

      const raw=await request.text();
      if(raw.length>1024)return reply(400,{error:'INVALID_REQUEST'});
      let body;
      try{body=JSON.parse(raw);}
      catch{return reply(400,{error:'INVALID_REQUEST'});}
      if(production){
        const privateBucket=await storage('/bucket/'+bucket);
        if(!privateBucket.ok)return reply(503,{error:'UNAVAILABLE'});
        const settings=await privateBucket.json();
        if(settings.id!==bucket||settings.public!==false)return reply(503,{error:'UNAVAILABLE'});
      }

      if(body?.program==='chair-yoga'){
        const {movementId,pass}=body;
        const movement=typeof movementId==='string'&&Object.hasOwn(chairYoga,movementId)?chairYoga[movementId]:null;
        if(!movement||!Number.isInteger(pass)||pass<1||pass>4)return reply(400,{error:'INVALID_MOVEMENT'});
        const track=movement.tracks[String(pass)];
        const narration=track&&(!production||approvedChairAudio.has(track))?track:null;
        const [videoURL,narrationURL]=await Promise.all([
          sign('chair-yoga',movement.video),narration?sign('chair-yoga',narration):null,
        ]);
        return reply(200,{videoURL,narrationURL,expiresAt:now()+lifetime*1000});
      }

      const voice=body?.voice,ocean=body?.ocean;
      if(body?.program!=='meditation'||typeof voice!=='string'||typeof ocean!=='string'||
        !voice.endsWith('_Voice.mp3')||ocean.endsWith('_Voice.mp3')||!allowedFiles.has(voice)||!allowedFiles.has(ocean)){
        return reply(400,{error:'INVALID_SESSION'});
      }
      const [voiceURL,oceanURL]=await Promise.all([sign('meditation',voice),sign('meditation',ocean)]);
      return reply(200,{voiceURL,oceanURL,expiresAt:now()+lifetime*1000});
    }catch{
      return reply(503,{error:'UNAVAILABLE'});
    }
  };
}
