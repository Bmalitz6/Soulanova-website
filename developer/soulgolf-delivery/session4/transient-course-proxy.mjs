// Prepared, NOT registered or started. Backend-only; no licensed body persistence/logging.
import {once} from 'node:events';
import {mkdir,open,lstat} from 'node:fs/promises';import {join} from 'node:path';import {createHash} from 'node:crypto';
import {privateJSON} from './adapter.mjs';
import {LICENSED_NO_STORE_HEADERS} from './cache-architecture.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
export const courseScopeHash=publicId=>createHash('sha256').update(publicId).digest('hex');
export function deliveryGate(approval,now=Date.now()){
 return approval?.separatelyApproved===true&&approval?.usageReconciled===true&&approval?.ownerLocalMethodPermitted===true&&approval?.transientDeviceDisplayPermitted===true&&approval?.noAITransfer===true&&approval?.serverPersistence===false&&approval?.devicePersistence===false&&approval?.maximumCredits===3&&/^[a-f0-9]{64}$/.test(approval?.installationScopeHash??'')&&id(approval?.grantId)&&id(approval?.publicId)&&Number.isFinite(approval?.deliveryUntil)&&approval.deliveryUntil>now;
}
// New explicit allowance only; never deletes/rewrites the original detail-attempt.json or usage ledger.
export async function reserveDeliveryGrant(directory,approval,now=Date.now()){
 if(!deliveryGate(approval,now))throw Error('Separate approved delivery grant required');
 const s=await lstat(directory);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077))throw Error('Private accounting directory required');
 const grants=join(directory,'delivery-grants');await mkdir(grants,{mode:0o700,recursive:true});
 const gs=await lstat(grants);if(!gs.isDirectory()||gs.isSymbolicLink()||(gs.mode&0o077))throw Error('Private grant directory required');
 const receipt={schema:1,grantId:approval.grantId,scopeHash:courseScopeHash(approval.publicId),maximumCreditsAtRisk:3,installationScopeHash:approval.installationScopeHash,state:'reserved-before-network',at:now,deliveryUntil:approval.deliveryUntil};
 const fd=await open(join(grants,approval.grantId+'.attempt.json'),'wx',0o600);try{await fd.writeFile(JSON.stringify(receipt));await fd.sync();}finally{await fd.close();}return receipt;
}
// Reuses existing auth/bearer/fetcher. It does not enable DeveloperAdapter's retired detail methods.
export async function forwardReservedCourse(adapter,publicId,receipt,signal){
 if(adapter?.executionContext!=='owner-local'||!id(publicId)||receipt?.state!=='reserved-before-network'||receipt.maximumCreditsAtRisk!==3||receipt.scopeHash!==courseScopeHash(publicId))throw Error('Reserved owner-local scope required');
 if(!id(receipt.grantId)||!Number.isFinite(receipt.deliveryUntil)||receipt.deliveryUntil<=(adapter.now?.()??Date.now()))throw Error('Current durable reservation required');
 const recorded=await privateJSON(join(adapter.directory,'delivery-grants',receipt.grantId+'.attempt.json'));
 if(JSON.stringify(recorded)!==JSON.stringify(receipt))throw Error('Reservation does not match durable accounting');
 const dispatch=await open(join(adapter.directory,'delivery-grants',receipt.grantId+'.dispatch.json'),'wx',0o600);try{await dispatch.writeFile(JSON.stringify({schema:1,grantId:receipt.grantId,scopeHash:receipt.scopeHash,state:'dispatch-reserved-before-network'}));await dispatch.sync();}finally{await dispatch.close();}
 if((adapter.now?.()??Date.now())<(adapter.retryAt??0))throw Error('Provider cooldown active; no retry');
 await adapter.gate();await adapter.authenticate();
 if(receipt.deliveryUntil<=(adapter.now?.()??Date.now()))throw Error('Reservation expired before dispatch');
 if(typeof adapter.bearer!=='string'||!adapter.bearer)throw Error('Authentication unavailable');
 let response;try{response=await adapter.fetcher('https://api.golfintelligence.com/courses/getCourseGroupDetail?PublicId='+encodeURIComponent(publicId),{method:'GET',headers:{Authorization:'Bearer '+adapter.bearer,Accept:'application/json'},cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});}catch{throw Error('Course transport unavailable; reservation retained');}
 if(response.status===401){adapter.bearer=null;adapter.expiresAt=0;}
 if(response.status===429){const n=Number(response.headers.get('retry-after'));adapter.retryAt=(adapter.now?.()??Date.now())+Math.max(60000,Number.isFinite(n)?Math.min(3600000,n*1000):60000);}
 if(!response.ok||!/^application\/json\b/i.test(response.headers.get('content-type')??'')){try{await response.body?.cancel();}catch{}throw Error('Course response unavailable; no automatic retry');}
 return response; // Stream only. Never response.json()/text(), disk or a server course catalog.
}
export function createTransientCourseHandler({approval=null,authorize,reserve,forward,account=async()=>{},now=Date.now}={}){
 let used=false; // Same process refuses another attempt; durable reserve covers other processes/restarts.
 return async function handler(req,res){
  const headers={'Content-Type':'application/json',...LICENSED_NO_STORE_HEADERS,'X-Content-Type-Options':'nosniff'};
  const send=(code,error)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(code,headers);res.end(JSON.stringify({status:'unavailable',error}));};
  let reserved=false,bytes=0,receipt,controller;
  try{
   if(req.method!=='POST'||req.url!=='/course-once'){send(404,'Route unavailable');return;}
   if(!deliveryGate(approval,now())||typeof authorize!=='function'||typeof reserve!=='function'||typeof forward!=='function'){send(423,'Delivery gate closed; no provider request');return;}
   if(req.socket?.encrypted!==true||req.headers.origin){send(403,'Authenticated native TLS delivery required');return;}
   if(used){send(409,'Attempt already reserved; no retry');return;}
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048){send(413,'Request too large');return;}}
   let input;try{input=JSON.parse(body);}catch{send(400,'Invalid request');return;}
   if(!input||Object.keys(input).some(k=>!['publicId','requestId'].includes(k))||input.publicId!==approval.publicId||!id(input.requestId)){send(400,'Course/grant identity mismatch');return;}
   // Host verifies actual owner/member + installation + current entitlement. Never trusts client IDs.
   const binding=await authorize(req,{publicId:input.publicId,grantId:approval.grantId});
   if(!binding||binding.authorized!==true||binding.installationBound!==true||binding.installationScopeHash!==approval.installationScopeHash||binding.grantId!==approval.grantId||binding.publicId!==approval.publicId||!Number.isFinite(binding.expiresAt)||binding.expiresAt<=now()){send(403,'Owner installation authorization required');return;}
   if(used){send(409,'Attempt already reserved; no retry');return;}used=true;
   receipt=await reserve(approval);reserved=true;controller=new AbortController();
   const close=()=>{if(!res.writableEnded)controller.abort();};res.once('close',close);
   try{
    const upstream=await forward(input.publicId,receipt,controller.signal);
    const fetchedAt=now(),expiresAt=Math.min(approval.deliveryUntil,binding.expiresAt);
    if(fetchedAt>=expiresAt)throw Error('Session expired');
    const length=Number(upstream.headers.get('content-length'));if(Number.isFinite(length)&&length>8*1024*1024)throw Error('Response bound exceeded');
    res.writeHead(200,{...headers,'X-SoulGolf-Fetched-At':String(fetchedAt),'X-SoulGolf-Display-Until':String(expiresAt),'X-SoulGolf-Device-Persistence':'disabled'});
    for await(const value of upstream.body){if(controller.signal.aborted||now()>=expiresAt)throw Error('Device/session unavailable');if(bytes+value.byteLength>8*1024*1024)throw Error('Response bound exceeded');const chunk=Buffer.from(value);bytes+=chunk.byteLength;if(bytes>8*1024*1024)throw Error('Response bound exceeded');if(!res.write(chunk))await once(res,'drain',{signal:controller.signal});}
    res.end();await account({grantId:approval.grantId,outcome:'forwarded',maximumCreditsAtRisk:3,billingConfirmed:false});
   }finally{res.off('close',close);controller.abort();}
  }catch{
   if(reserved){controller?.abort();try{await account({grantId:approval.grantId,outcome:'uncertain',maximumCreditsAtRisk:3,billingConfirmed:false});}catch{}}
   if(res.headersSent)res.destroy();else send(503,'Delivery unavailable; reservation retained if created; no automatic retry');
  }
 };
}
