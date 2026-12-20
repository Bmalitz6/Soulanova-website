'use strict';

const development='https://rhkaerduobytsmezllpe.supabase.co';
const production='https://dscbavbnlubfmfhudqwy.supabase.co';
const developmentPath='/storage/v1/object/sign/soulanova-paid-media-dev/tai-chi-v2/';
const productionPath='/storage/v1/object/sign/soulanova-paid-tai-chi/tai-chi-v2/';

function validPath(url,asset,origin,airplay){
  if(airplay)return origin===development&&asset.kind==='video'&&url.pathname===developmentPath+'airplay/'+asset.sha256+'.mp4';
  if(origin===development)return url.pathname.startsWith(developmentPath);
  if(origin!==production)return false;
  const formats=asset.kind==='video'?['mp4','mov']:['mp3'];
  return formats.some(format=>url.pathname===productionPath+asset.sha256+'.'+format);
}

function createSession({resolve,now,mediaOrigin=development,airplay=false,onDenied}){
  let member=null,revision=0;
  const leases=new Map();
  const pending=new Map();
  function clear(){
    revision++;
    leases.clear();
    pending.clear();
    member=null;
  }

  function setMember(next){
    if(member?.userId===next.userId&&member?.accessToken===next.accessToken)return;
    clear();
    if(next.userId&&next.accessToken)member={...next};
  }

  async function source(asset){
    if(!member)throw Error('AUTH_REQUIRED');
    const key=asset.assetId+':'+asset.sha256;
    const cached=leases.get(key);
    if(cached&&Date.parse(cached.expiresAt)>now()+30_000)return cached;
    if(pending.has(key))return pending.get(key);
    const started=revision;
    const accessToken=member.accessToken;
    const work=Promise.resolve().then(async()=>{
      if(started!==revision)throw Error('STALE_SESSION');
      const lease=await resolve({...asset,expectedSha256:asset.sha256,accessToken});
      if(started!==revision)throw Error('STALE_SESSION');
      const url=new URL(lease.url);
      const expires=Date.parse(lease.expiresAt);
      const clock=now();
      if(url.origin!==mediaOrigin||url.username||url.password||url.hash||!url.searchParams.get('token')||
        !validPath(url,asset,mediaOrigin,airplay)||lease.sha256!==asset.sha256||
        !Number.isFinite(expires)||expires<=clock||expires>clock+(airplay?181_000:121_000)){
        throw Error('UNTRUSTED_MEDIA');
      }
      leases.set(key,lease);
      return lease;
    }).catch(error=>{
      if(started===revision){
        clear();
        onDenied();
      }
      throw error;
    }).finally(()=>{
      if(started===revision)pending.delete(key);
    });
    pending.set(key,work);
    return work;
  }

  return {setMember,source,clear};
}

module.exports={createSession};
