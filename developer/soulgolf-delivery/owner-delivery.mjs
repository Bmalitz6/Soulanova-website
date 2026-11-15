// Backend-only composition. No listener, credentials, grant or provider call at import time.
import {createServer} from 'node:https';
import {createHash,createPublicKey,verify as verifySignature} from 'node:crypto';
import {createTransientCourseHandler,reserveDeliveryGrant,forwardReservedCourse} from './session4/transient-course-proxy.mjs';
const DEV='https://rhkaerduobytsmezllpe.supabase.co';
const digest=x=>createHash('sha256').update(x).digest('hex');
const b64=x=>typeof x==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(x);
export function proofMessage({publicId,requestId,grantId,timestamp,nonce,accessToken}){
 return ['soulgolf-native-proof-v1','POST','/course-once',digest(JSON.stringify({publicId,requestId})),grantId,timestamp,nonce,digest(accessToken)].join('\n');
}
// Auth token is verified by the pinned Development Supabase /user endpoint, not decode-only.
export function developmentMemberVerifier({publishableKey,fetcher=fetch,now=Date.now}={}){
 return async accessToken=>{
  if(typeof publishableKey!=='string'||!publishableKey||typeof accessToken!=='string'||accessToken.length>8192)return null;
  try{
   const response=await fetcher(DEV+'/auth/v1/user',{method:'GET',headers:{apikey:publishableKey,Authorization:'Bearer '+accessToken},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!response.ok)return null;
   const user=await response.json(),claims=JSON.parse(Buffer.from(accessToken.split('.')[1]??'','base64url').toString());
   if(user.is_anonymous!==false||!user.id||claims.sub!==user.id||claims.iss!==DEV+'/auth/v1'||claims.aud!=='authenticated'||!Number.isFinite(claims.exp)||claims.exp*1000<=now())return null;
   return {id:user.id,expiresAt:claims.exp*1000};
  }catch{return null;}
 };
}
export function createInstallationAuthorizer({ownerId,installationPublicKey,approval,verifyMember,now=Date.now}={}){
 const seen=new Set();let key=null;
 try{if(b64(installationPublicKey)&&Buffer.from(installationPublicKey,'base64').length===32)key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(installationPublicKey,'base64')]),format:'der',type:'spki'});}catch{}
 return async(req,scope)=>{
  const h=req.headers??{},auth=h.authorization;
  if(!key||!ownerId||typeof verifyMember!=='function'||req.socket?.encrypted!==true||h.origin||typeof auth!=='string'||!auth.startsWith('Bearer ')||auth.length>8200)return null;
  const accessToken=auth.slice(7),timestamp=h['x-soulgolf-time'],nonce=h['x-soulgolf-nonce'],signature=h['x-soulgolf-proof'],requestId=h['x-soulgolf-request'];
  if(typeof timestamp!=='string'||!/^\d{13}$/.test(timestamp)||Math.abs(now()-Number(timestamp))>15000||typeof nonce!=='string'||!/^[A-Za-z0-9_-]{16,100}$/.test(nonce)||seen.has(nonce)||seen.size>=256||!b64(signature)||Buffer.from(signature,'base64').length!==64||typeof requestId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(requestId)||req.soulGolfRequestId!==requestId||scope.publicId!==approval?.publicId||scope.grantId!==approval?.grantId)return null;
  const message=proofMessage({...scope,requestId,timestamp,nonce,accessToken});
  if(!verifySignature(null,Buffer.from(message),key,Buffer.from(signature,'base64')))return null;
  seen.add(nonce); // Replays fail even if identity verification later fails.
  const member=await verifyMember(accessToken);
  if(member?.id!==ownerId||!Number.isFinite(member.expiresAt)||member.expiresAt<=now())return null;
  return {authorized:true,installationBound:true,installationScopeHash:digest(Buffer.from(installationPublicKey,'base64')),publicId:scope.publicId,grantId:scope.grantId,expiresAt:Math.min(member.expiresAt,approval.deliveryUntil)};
 };
}
export function createOwnerDeliveryHandler({developmentApproved=false,developmentProjectRef=null,approval=null,ownerId,installationPublicKey,verifyMember,adapter,account=async()=>{},now=Date.now}={}){
 approval=approval?Object.freeze({...approval}):null;
 let streamedBytes=0;
 const authorize=createInstallationAuthorizer({ownerId,installationPublicKey,approval,verifyMember,now});
 const handler=createTransientCourseHandler({approval:developmentApproved&&developmentProjectRef==='rhkaerduobytsmezllpe'?approval:null,now,
  authorize:async(req,scope)=>authorize(req,scope),
  reserve:a=>reserveDeliveryGrant(adapter.directory,a,now()),
  forward:async(id,receipt,signal)=>{const response=await forwardReservedCourse(adapter,id,receipt,signal);const body=response.body?.pipeThrough(new TransformStream({transform(chunk,controller){streamedBytes+=chunk.byteLength;controller.enqueue(chunk);}}));return new Response(body??null,{status:response.status,headers:response.headers});},
  account:event=>account({...event,streamedBytes,streamComplete:event.outcome==='forwarded'}),
 });
 // Bind requestId from the exact bounded body independently of the proof header.
 // Do not alter pinned Session4 streaming handler. Only the tiny request body is buffered.
 return async(req,res)=>{
  if(req.method!=='POST'||req.url!=='/course-once'||req.socket?.encrypted!==true||req.headers.origin)return handler(req,res);
  let bytes=0,chunks=[];
  try{for await(const chunk of req){bytes+=Buffer.byteLength(chunk);if(bytes>2048)throw Error('Bound');chunks.push(Buffer.from(chunk));}const body=Buffer.concat(chunks);chunks=[];const input=JSON.parse(body.toString());
   const wrapped={method:req.method,url:req.url,socket:req.socket,headers:req.headers,soulGolfRequestId:input?.requestId,async *[Symbol.asyncIterator](){yield body;}};
   return handler(wrapped,res);
  }catch{res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'private, no-store','CDN-Cache-Control':'no-store'});res.end('{"status":"unavailable"}');}
 };
}
// Requires real certificate material and separately supplied owner-approved backend configuration.
// Construction does not listen/bind, activate a grant, generate certificates or call any service.
export function prepareOwnerHTTPS({tls,...options}={}){
 if(!tls?.key||!tls?.cert)throw Error('Owner-provided trusted TLS certificate required');
 const server=createServer({...tls,minVersion:'TLSv1.2'},createOwnerDeliveryHandler(options));
 server.requestTimeout=35000;server.headersTimeout=10000;server.maxRequestsPerSocket=1;
 return server;
}
