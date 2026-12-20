import {productionOrigin,requireProductionMember} from '../_shared/production-member-access.mjs';

export const developmentOrigin='https://rhkaerduobytsmezllpe.supabase.co';
export const privateBucket='soulanova-paid-media-dev';
export const leaseSeconds=180;
const digest=/^[a-f0-9]{64}$/;

function reply(status,body){
 return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
}
function failure(status,code){return reply(status,{error:{code}});}

async function readRequest(request){
 if(!request.body||Number(request.headers.get('content-length'))>512)throw Error('INVALID_REQUEST');
 const reader=request.body.getReader(),decode=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>512){await reader.cancel();throw Error('INVALID_REQUEST');}
   text+=decode.decode(value,{stream:true});
  }
  return JSON.parse(text+decode.decode());
 }finally{reader.releaseLock();}
}

export function makePrivateSigner({origin,serviceRoleKey,fetcher=fetch}){
 if(origin!==developmentOrigin||!serviceRoleKey)return null;
 const authHeaders={apikey:serviceRoleKey,authorization:'Bearer '+serviceRoleKey,accept:'application/json'};
 async function json(path,init={}){
  const response=await fetcher(origin+path,{...init,headers:{...authHeaders,...init.headers},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error('PRIVATE_MEDIA_UNAVAILABLE');
  return response.json();
 }
 return async asset=>{
  if(asset.kind!=='video'||!digest.test(asset.sha256))throw Error('INVALID_ASSET');
  const bucket=await json('/storage/v1/bucket/'+privateBucket);
  if(bucket.id!==privateBucket||bucket.public!==false)throw Error('PRIVATE_BUCKET_REQUIRED');
  const path='/storage/v1/object/sign/'+privateBucket+'/tai-chi-v2/airplay/'+asset.sha256+'.mp4';
  const signed=await json(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({expiresIn:leaseSeconds})});
  const raw=signed.signedURL??signed.signedUrl;
  if(typeof raw!=='string')throw Error('SIGNING_FAILED');
  const url=new URL(raw.startsWith('/object/')?'/storage/v1'+raw:raw,origin);
  if(url.origin!==origin||url.username||url.password||url.hash||!url.searchParams.get('token')||url.pathname!==path)throw Error('SIGNING_FAILED');
  return url.href;
 };
}

export function createAirPlayMediaHandler({origin,productionPublicKey,assets,sign,fetcher=fetch,now=Date.now}){
 const allowlist=new Map(Object.values(assets??{}).map(asset=>[asset.assetId,asset]));
 const ready=origin===developmentOrigin&&!!productionPublicKey&&typeof sign==='function'&&allowlist.size===43&&
  [...allowlist.values()].every(asset=>asset.kind==='video'&&digest.test(asset.sha256)&&asset.assetId.endsWith('-airplay'));
 return async request=>{
  if(request.method!=='POST')return failure(405,'METHOD_NOT_ALLOWED');
  if(!ready)return failure(503,'TAI_CHI_PRIVATE_IMPORT_REQUIRED');
  const member=await requireProductionMember(request,{origin:productionOrigin,publishableKey:productionPublicKey,fetcher});
  if(member.status!==200)return failure(member.status,member.code);
  let input;try{input=await readRequest(request);}catch{return failure(400,'INVALID_REQUEST');}
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||typeof input.assetId!=='string'||input.kind!=='video')return failure(400,'INVALID_REQUEST');
  const asset=allowlist.get(input.assetId);
  if(!asset)return failure(404,'MEDIA_NOT_FOUND');
  try{
   const issuedAt=now();
   const url=await sign(asset);
   return reply(200,{assetId:asset.assetId,kind:asset.kind,sha256:asset.sha256,url,expiresAt:new Date(issuedAt+leaseSeconds*1000).toISOString()});
  }catch{return failure(503,'MEDIA_UNAVAILABLE');}
 };
}
