// Device-bound scope enrollment for fixture-schema validation and a separately gated live attempt.
// No provider request at construction/import. Scope preparation runs only after owner + key proof.
import {createHash,createPublicKey,verify,timingSafeEqual} from 'node:crypto';
import {mkdir,open,lstat} from 'node:fs/promises';import {join} from 'node:path';
import {enrollmentMessage} from './synthetic-connection.mjs';
const hash=x=>createHash('sha256').update(x).digest();
export function createEnrolledDelivery({sourceClass,ownerId,pairingCodeHash,pairingUntil,verifyMember,directory,prepareScope,now=Date.now}){
 let used=false,busy=false,handler=null,attempts=0,windowStart=0;
 return async(req,res)=>{
  const headers={'Content-Type':'application/json','Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  const send=(status,data,extra={})=>{res.writeHead(status,{...headers,...extra});res.end(JSON.stringify(data));};
  try{
   if(req.socket?.encrypted!==true||req.headers.origin){send(403,{status:'closed'});return;}
   if(!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(sourceClass)||!ownerId||!/^[a-f0-9]{64}$/.test(pairingCodeHash??'')||!Number.isFinite(pairingUntil)||pairingUntil<=now()){send(423,{status:'closed'});return;}
   if(req.method==='POST'&&req.url==='/course-once'){if(!handler){send(423,{status:'enrollment-required'});return;}return handler(req,res);}
   if(req.method!=='POST'||req.url!=='/enroll'){send(404,{status:'unavailable'});return;}
   if(used||busy){send(409,{status:'already-attempted'});return;}
   if(now()-windowStart>=30000){attempts=0;windowStart=now();}if(++attempts>8){send(429,{status:'rate-limited'});return;}
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048){send(413,{status:'unavailable'});return;}}
   let b;try{b=JSON.parse(body);}catch{send(400,{status:'unavailable'});return;}
   const auth=req.headers.authorization,code=req.headers['x-soulgolf-pairing'],proof=req.headers['x-soulgolf-proof'];
   if(typeof auth!=='string'||!auth.startsWith('Bearer ')||auth.length>8200||typeof code!=='string'||!/^[A-Za-z0-9_-]{32,100}$/.test(code)||!timingSafeEqual(hash(code),Buffer.from(pairingCodeHash,'hex'))||typeof proof!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(proof)||Object.keys(b).sort().join(',')!=='installationPublicKey,nonce,scopeClass,sentAt,until'||b.scopeClass!==sourceClass||!/^[A-Za-z0-9+/]{43}=$/.test(b.installationPublicKey??'')||!/^[A-Za-z0-9_-]{16,100}$/.test(b.nonce??'')||!Number.isFinite(b.sentAt)||Math.abs(now()-b.sentAt)>15000||!Number.isFinite(b.until)||b.until<=now()||b.until>now()+600000){send(403,{status:'closed'});return;}
   const token=auth.slice(7),bytes=Buffer.from(b.installationPublicKey,'base64'),key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),bytes]),type:'spki',format:'der'});
   if(!verify(null,Buffer.from(enrollmentMessage(body,token,code)),key,Buffer.from(proof,'base64'))){send(403,{status:'closed'});return;}
   busy=true;
   try{
    const member=await verifyMember(token);if(member?.id!==ownerId||!Number.isFinite(member.expiresAt)||member.expiresAt<=now()){send(403,{status:'closed'});return;}
    const stat=await lstat(directory);if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)||stat.uid!==process.getuid())throw Error('Private state required');
    const dir=join(directory,'enrollment-scopes');await mkdir(dir,{mode:0o700,recursive:true});const ds=await lstat(dir);if(!ds.isDirectory()||ds.isSymbolicLink()||(ds.mode&0o077)||ds.uid!==process.getuid())throw Error('Private enrollment state required');const name=sourceClass+'-'+pairingCodeHash+'.json';const f=await open(join(dir,name),'wx',0o600);try{await f.writeFile(JSON.stringify({schema:1,sourceClass,consumedBeforePreparation:true,installationHash:hash(bytes).toString('hex'),at:now()}));await f.sync();}finally{await f.close();}used=true;
    const scope=await prepareScope({ownerId,installationPublicKey:b.installationPublicKey,installationScopeHash:hash(bytes).toString('hex'),until:Math.min(b.until,pairingUntil,member.expiresAt),verifyMember});
    if(!scope||scope.sourceClass!==sourceClass||!Number.isFinite(scope.expiresAt)||scope.expiresAt<=now()||scope.expiresAt>b.until||!/^[A-Za-z0-9_-]{1,150}$/.test(scope.publicId)||!/^[A-Za-z0-9_-]{1,150}$/.test(scope.grantId)||typeof scope.handler!=='function')throw Error('Approved scope unavailable');
    handler=scope.handler;
    send(200,{sourceClass,publicId:scope.publicId,grantId:scope.grantId,expiresAt:scope.expiresAt,identityVerified:true},{'X-SoulGolf-Fetched-At':String(now()),'X-SoulGolf-Display-Until':String(scope.expiresAt),'X-SoulGolf-Device-Persistence':'disabled'});
   }finally{busy=false;}
  }catch{if(res.headersSent)res.destroy();else send(503,{status:'unavailable',retryAllowed:false});}
 };
}
