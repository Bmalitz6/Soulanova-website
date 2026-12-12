'use strict';
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SoulanovaTaiChiSession=factory();})(typeof globalThis==='undefined'?this:globalThis,function(){
 const ORIGIN='https://rhkaerduobytsmezllpe.supabase.co';
 function createSession({resolve,now=Date.now,onDenied=()=>{}}){
  let member=null,epoch=0;const leases=new Map(),pending=new Map(),elements=new Set();
  function clear(){epoch++;leases.clear();pending.clear();for(const el of elements){el.pause();el.removeAttribute('src');el.load();}elements.clear();member=null;}
  function setMember(next){if(next?.userId&&next.userId===member?.userId&&next.accessToken&&next.accessToken!==member.accessToken){epoch++;leases.clear();pending.clear();member={...next};return;}if(next?.userId!==member?.userId||next?.accessToken!==member?.accessToken){clear();if(next?.userId&&next?.accessToken)member={...next};}}
  async function source(asset){
   if(!member)throw Error('AUTH_REQUIRED');
   const key=asset.assetId,prior=leases.get(key);if(prior&&prior.sha256===asset.sha256&&Date.parse(prior.expiresAt)>now()+30000)return prior;
   if(pending.has(key))return pending.get(key);
   const revision=epoch;const work=(async()=>{
    try{const result=await resolve({...asset,expectedSha256:asset.sha256,accessToken:member.accessToken});if(revision!==epoch)throw Error('STALE_SESSION');
     const u=new URL(result.url),expiry=Date.parse(result.expiresAt);
     if(u.origin!==ORIGIN||!u.pathname.startsWith('/storage/v1/object/sign/soulanova-paid-media-dev/tai-chi-v2/')||!u.searchParams.get('token')||u.username||u.password||u.hash||result.sha256!==asset.sha256||!Number.isFinite(expiry)||expiry<=now()||expiry>now()+121000)throw Error('UNTRUSTED_MEDIA');
     leases.set(key,result);return result;
    }catch(e){if(revision===epoch){clear();onDenied();}throw e;}
   })();pending.set(key,work);try{return await work;}finally{if(revision===epoch)pending.delete(key);}
  }
  async function attach(element,asset){
   elements.add(element);const revision=epoch;const lease=await source(asset);if(revision!==epoch)throw Error('STALE_SESSION');
   if(element.src!==lease.url){const time=Number(element.currentTime)||0,wasPlaying=!element.paused,rate=element.playbackRate||1;
    element.pause();element.src=lease.url;
    await new Promise((yes,no)=>{let timer;const clean=()=>{clearTimeout(timer);element.removeEventListener('loadedmetadata',ready);element.removeEventListener('error',fail);};const ready=()=>{clean();if(revision!==epoch)return no(Error('STALE_SESSION'));try{element.currentTime=time;element.playbackRate=rate;yes();}catch{no(Error('MEDIA_RESTORE_FAILED'));}};const fail=()=>{clean();no(Error('MEDIA_LOAD_FAILED'));};element.addEventListener('loadedmetadata',ready);element.addEventListener('error',fail);timer=setTimeout(fail,15000);element.load();});
    if(wasPlaying&&revision===epoch)await element.play();
   }
   return lease;
  }
  return {setMember,source,attach,clear};
 }
 return {createSession};
});
