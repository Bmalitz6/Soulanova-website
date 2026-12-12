// Synthetic-only runtime. No provider adapter, credential loader or STRACKA network client.
import {createServer} from 'node:https';
import {createHash,createPublicKey,verify,timingSafeEqual} from 'node:crypto';
import {mkdir,lstat,open} from 'node:fs/promises';
import {join} from 'node:path';
import {createTransientCourseHandler} from './session4/transient-course-proxy.mjs';
import {createInstallationAuthorizer} from './owner-delivery.mjs';
const hash=x=>createHash('sha256').update(x).digest();
const headers={'Content-Type':'application/json','Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','Surrogate-Control':'no-store','Pragma':'no-cache','Expires':'0','X-Content-Type-Options':'nosniff','X-SoulGolf-Source':'SYNTHETIC'};
export function enrollmentMessage(body,token,code){return ['soulgolf-native-enroll-v1',hash(body).toString('hex'),hash(token).toString('hex'),hash(code).toString('hex')].join('\n');}
async function seal(directory,name,metadata){
 const s=await lstat(directory);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)||s.uid!==process.getuid())throw Error('Private state required');
 const dir=join(directory,'synthetic-connection');await mkdir(dir,{mode:0o700,recursive:true});const ds=await lstat(dir);if(!ds.isDirectory()||ds.isSymbolicLink()||(ds.mode&0o077))throw Error('Private state required');
 const fd=await open(join(dir,name+'.json'),'wx',0o600);try{await fd.writeFile(JSON.stringify(metadata));await fd.sync();}finally{await fd.close();}
}
export function createSyntheticConnectionHandler({mode,liveProviderDeliveryEnabled=false,ownerId,pairingCodeHash,pairingUntil,verifyMember,directory,fixture,now=Date.now}={}){
 let enrolled=false,busy=false,attempts=0,windowStart=0,courseHandler=null;
 const ready=()=>mode==='synthetic-connection-only'&&liveProviderDeliveryEnabled===false&&typeof ownerId==='string'&&!!ownerId&&/^[a-f0-9]{64}$/.test(pairingCodeHash??'')&&Number.isFinite(pairingUntil)&&pairingUntil>now()&&typeof verifyMember==='function'&&fixture?.publicId==='DEMO-course-group'&&fixture?.courses?.every(c=>String(c.name).startsWith('DEMO'));
 return async(req,res)=>{
  const send=(status,body,extra={})=>{res.writeHead(status,{...headers,...extra});res.end(JSON.stringify(body));};
  try{
   if(req.socket?.encrypted!==true||req.headers.origin){send(403,{status:'closed'});return;}
   if(req.method==='GET'&&req.url==='/health'){send(200,{status:'running',source:'SYNTHETIC',providerCallsEnabled:false});return;}
   if(!ready()){send(423,{status:'closed',source:'SYNTHETIC'});return;}
   if(req.method!=='POST'||!['/enroll','/course-once'].includes(req.url)){send(404,{status:'unavailable'});return;}
   let chunks=[],size=0;for await(const c of req){size+=Buffer.byteLength(c);if(size>2048){send(413,{status:'unavailable'});return;}chunks.push(Buffer.from(c));}const bytes=Buffer.concat(chunks),body=bytes.toString();chunks=[];let input;try{input=JSON.parse(body);}catch{send(400,{status:'unavailable'});return;}
   if(req.url==='/course-once'){
    if(!courseHandler){send(423,{status:'enrollment-required'});return;}
    res.setHeader('X-SoulGolf-Source','SYNTHETIC');
    return courseHandler({method:req.method,url:req.url,socket:req.socket,headers:req.headers,soulGolfRequestId:input?.requestId,async *[Symbol.asyncIterator](){yield bytes;}},res);
   }
   if(now()-windowStart>=30000){windowStart=now();attempts=0;}
   if(enrolled||busy||++attempts>8){send(409,{status:'pairing-unavailable'});return;}
   const token=req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):'',code=req.headers['x-soulgolf-pairing'],proof=req.headers['x-soulgolf-proof'];
   if(typeof token!=='string'||!token||token.length>8192||typeof code!=='string'||!/^[A-Za-z0-9_-]{32,100}$/.test(code)||!timingSafeEqual(hash(code),Buffer.from(pairingCodeHash,'hex'))||typeof proof!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(proof)||Object.keys(input).sort().join(',')!=='installationPublicKey,nonce,sentAt,until'||typeof input.installationPublicKey!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(input.installationPublicKey)||typeof input.nonce!=='string'||!/^[A-Za-z0-9_-]{16,100}$/.test(input.nonce)||!Number.isFinite(input.sentAt)||Math.abs(input.sentAt-now())>15000||!Number.isFinite(input.until)||input.until<=now()||input.until>now()+600000){send(403,{status:'pairing-unavailable'});return;}
   const keyBytes=Buffer.from(input.installationPublicKey,'base64'),key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),keyBytes]),type:'spki',format:'der'});
   if(!verify(null,Buffer.from(enrollmentMessage(body,token,code)),key,Buffer.from(proof,'base64'))){send(403,{status:'pairing-unavailable'});return;}
   busy=true;
   try{
    const member=await verifyMember(token);if(member?.id!==ownerId||!Number.isFinite(member.expiresAt)||member.expiresAt<=now()||!ready()){send(403,{status:'pairing-unavailable'});return;}
    const expiresAt=Math.min(input.until,pairingUntil,member.expiresAt),keyHash=hash(keyBytes).toString('hex');
    await seal(directory,'pair-'+pairingCodeHash,{schema:1,kind:'synthetic-pairing-used',expiresAt,creditExposure:0});enrolled=true;
    // Pinned handler's legacy gate expects maximumCredits3. This is a fixture-only
    // gate shape: there is NO provider forwarder and actual exposure is always ZERO.
    const approval={separatelyApproved:true,usageReconciled:true,ownerLocalMethodPermitted:true,transientDeviceDisplayPermitted:true,noAITransfer:true,serverPersistence:false,devicePersistence:false,maximumCredits:3,installationScopeHash:keyHash,grantId:'DEMO-connection',publicId:'DEMO-course-group',deliveryUntil:expiresAt};
    const authorize=createInstallationAuthorizer({ownerId,installationPublicKey:input.installationPublicKey,approval,verifyMember,now});
    courseHandler=createTransientCourseHandler({approval,authorize,now,reserve:async()=>{await seal(directory,'request-'+pairingCodeHash,{schema:1,kind:'synthetic-response-once',expiresAt,creditExposure:0});return{};},forward:async()=>new Response(JSON.stringify(fixture),{headers:{'content-type':'application/json'}})});
    send(200,{source:'SYNTHETIC',publicId:'DEMO-course-group',grantId:'DEMO-connection',expiresAt},{'X-SoulGolf-Device-Persistence':'disabled','X-SoulGolf-Fetched-At':String(now()),'X-SoulGolf-Display-Until':String(expiresAt)});
   }finally{busy=false;}
  }catch{if(res.headersSent)res.destroy();else send(503,{status:'unavailable',source:'SYNTHETIC'});}
 };
}
export function prepareSyntheticHTTPS({tls,...options}={}){
 if(!tls?.key||!tls?.cert)throw Error('Trusted TLS assets required');
 const server=createServer({...tls,minVersion:'TLSv1.2'},createSyntheticConnectionHandler(options));server.requestTimeout=35000;server.headersTimeout=10000;server.maxRequestsPerSocket=1;return server;
}
