// Device public-key registry only. Never stores JWTs, pairing codes, course data or private keys.
import {createHash,createPublicKey,verify,randomBytes,timingSafeEqual} from 'node:crypto';
import {mkdir,lstat,open,readFile,rename} from 'node:fs/promises';import {join,dirname} from 'node:path';
const digest=v=>createHash('sha256').update(v).digest('hex');
export const deviceMessage=(path,body,token,code='')=>['soulgolf-device-v1',path,digest(body),digest(token),digest(code)].join('\n');
export function createPersistentEnrollment(c,{verifyMember,prepareScope,deliveryPreflight=async()=>({eligible:false,code:'GOLF_DELIVERY_NOT_READY'}),now=Date.now}){
 const grants=new Map();let busy=false,attempts=0,windowAt=0,auditTail=Promise.resolve();
 async function root(){await mkdir(c.directory,{recursive:true,mode:0o700});const r=await lstat(c.directory);if(!r.isDirectory()||r.isSymbolicLink()||(r.mode&63)||r.uid!==process.getuid())throw Error('Private state');const dir=join(c.directory,'devices');await mkdir(dir,{mode:0o700,recursive:true});const s=await lstat(dir);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&63)||s.uid!==process.getuid())throw Error('Private devices');return dir;}
 async function read(p){try{const s=await lstat(p);if(!s.isFile()||s.isSymbolicLink()||(s.mode&63)||s.uid!==process.getuid())throw Error('Private record');return JSON.parse(await readFile(p,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
 async function write(p,value){const t=p+'.'+randomBytes(8).toString('hex');const f=await open(t,'wx',0o600);try{await f.writeFile(JSON.stringify(value));await f.sync();}finally{await f.close();}await rename(t,p);const d=await open(dirname(p),'r');try{await d.sync();}finally{await d.close();}}
 return async(req,res)=>{
  const headers={'Content-Type':'application/json','Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  const recordEvent=async(status,value)=>{const audit=auditTail.then(async()=>{const file=join(c.directory,'authorization-events.json');let events=[];try{events=await read(file)??[];}catch{};events=Array.isArray(events)?events:[];events.push({at:now(),operation:['/device/status','/device/connect','/device/enroll','/device/revoke','/course-once'].includes(req.url)?req.url:'other',httpStatus:status,outcome:value.code??value.delivery?.code??value.state??'unavailable'});await write(file,events.slice(-128));});auditTail=audit.catch(()=>{});await audit;};const send=async(status,value,until=now()+300000)=>{await recordEvent(status,value);res.writeHead(status,{...headers,'X-SoulGolf-Fetched-At':String(now()),'X-SoulGolf-Display-Until':String(until),'X-SoulGolf-Device-Persistence':'disabled'});res.end(JSON.stringify(value));};
  try{
   if(req.socket?.encrypted!==true||req.headers.origin)return send(403,{state:'unauthorized'});
   for(const [id,g]of grants)if(g.expiresAt<=now())grants.delete(id);
   if(req.url==='/course-once'){const g=grants.get(req.headers['x-soulgolf-grant']);if(!g||g.sourceClass!==req.headers['x-soulgolf-client-scope'])return send(410,{state:'connected',code:'GOLF_GRANT_EXPIRED',retryAllowed:false});const record=await read(join(await root(),g.device+'.json'));if(!record||record.revoked||record.expiresAt<=now())return send(410,{state:'revoked'});g.response=res;try{return await g.handler(req,res);}finally{delete g.response;await recordEvent(res.statusCode??res.status??503,{code:res.soulGolfAuthorizationCode??(res.writableEnded&&res.statusCode===200?'GOLF_RECEIVE_FORWARDED':'GOLF_RECEIVE_UNCERTAIN')});}}
   if(req.method!=='POST'||!['/device/enroll','/device/status','/device/connect','/device/revoke'].includes(req.url))return send(404,{state:'unavailable'});
   if(busy)return send(409,{state:'busy'});if(now()-windowAt>=30000){windowAt=now();attempts=0;}if(++attempts>20)return send(429,{state:'disconnected'});
   let body='';for await(const b of req){body+=b;if(Buffer.byteLength(body)>2048)return send(413,{state:'unavailable'});}const b=JSON.parse(body),scope=req.headers['x-soulgolf-client-scope'];
   if(Object.keys(b).sort().join(',')!=='installationPublicKey,nonce,scopeClass,sentAt,until'||!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(scope)||b.scopeClass!==scope||!/^[A-Za-z0-9+/]{43}=$/.test(b.installationPublicKey??'')||!/^[A-Za-z0-9_-]{16,100}$/.test(b.nonce??'')||!Number.isFinite(b.sentAt)||Math.abs(now()-b.sentAt)>15000||!Number.isFinite(b.until)||b.until<=now()||b.until>now()+600000)return send(403,{state:'unauthorized'});
   const auth=req.headers.authorization,proof=req.headers['x-soulgolf-proof'],code=req.headers['x-soulgolf-pairing']??'';
   if(typeof auth!=='string'||!auth.startsWith('Bearer ')||auth.length>8200||typeof code!=='string'||typeof proof!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(proof))return send(403,{state:'unauthorized'});
   const token=auth.slice(7),bytes=Buffer.from(b.installationPublicKey,'base64'),key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),bytes]),format:'der',type:'spki'});
   if(!verify(null,Buffer.from(deviceMessage(req.url,body,token,code)),key,Buffer.from(proof,'base64')))return send(403,{state:'unauthorized',code:'GOLF_DEVICE_SIGNATURE'});
   busy=true;
   try{
    const member=await verifyMember(token);if(!c.ownerId||member?.id!==c.ownerId||!Number.isFinite(member.expiresAt)||member.expiresAt<=now())return send(401,{state:'signed-out',code:'GOLF_MEMBER_IDENTITY'});
    const dir=await root(),id=digest(c.ownerId+'\n'+b.installationPublicKey),file=join(dir,id+'.json');let record=await read(file);
    const registering=req.url==='/device/enroll';
    if(registering){
     if(!Number.isFinite(c.pairingUntil)||c.pairingUntil<=now()||!/^[a-f0-9]{64}$/.test(c.pairingCodeHash??'')||!/^[A-Za-z0-9_-]{32,100}$/.test(code)||!timingSafeEqual(Buffer.from(digest(code),'hex'),Buffer.from(c.pairingCodeHash,'hex')))return send(403,{state:'enrollment-required'});
     if(record?.revoked&&record.enrollmentCodeHash===c.pairingCodeHash)return send(410,{state:'revoked'});
     // One code can register one actual device even across service restarts.
     const pin=join(dir,'pin-'+c.pairingCodeHash+'.json');const used=await read(pin);if(used?.installation!==id&&used)return send(409,{state:'enrollment-required'});if(!used){const f=await open(pin,'wx',0o600);try{await f.writeFile(JSON.stringify({installation:id,at:now()}));await f.sync();}finally{await f.close();}}
     if(!record||record.revoked||record.expiresAt<=now()){record={schema:1,enrollmentCodeHash:c.pairingCodeHash,owner:c.ownerId,publicKey:b.installationPublicKey,expiresAt:now()+30*86400000,revoked:false,nonces:[]};await write(file,record);}
    }
    if(!record)return send(428,{state:'enrollment-required'});if(record.revoked)return send(410,{state:'revoked'});if(record.owner!==c.ownerId||record.publicKey!==b.installationPublicKey)return send(403,{state:'unauthorized',code:'GOLF_DEVICE_IDENTITY'});
    if(record.expiresAt<=now()&&req.url!=='/device/revoke')return send(419,{state:'expired'});
    record.nonces=(record.nonces??[]).filter(n=>n.until>now());if(record.nonces.some(n=>n.hash===digest(b.nonce)))return send(409,{state:'replay-denied',code:'GOLF_DEVICE_REPLAY'});if(record.nonces.length>=128)return send(429,{state:'disconnected'});record.nonces.push({hash:digest(b.nonce),until:now()+30000});
    if(req.url==='/device/revoke'){record.revoked=true;for(const [g,v]of grants)if(v.device===id){v.response?.destroy();grants.delete(g);};}await write(file,record);
    const until=Math.min(b.until,member.expiresAt);const result={state:record.revoked?'revoked':'connected',enrollmentExpiresAt:record.expiresAt,identityVerified:true,sourceClass:scope};
    if(scope==='STRACKA_INTERNAL'){
     const policy=await deliveryPreflight();const active=[...grants.values()].reverse().find(g=>g.device===id&&g.sourceClass===scope&&g.expiresAt>now()&&g.isReady?.()===true);
     result.delivery={eligible:policy.eligible===true,ready:policy.eligible===true&&!!active,code:policy.eligible===true?(active?'GOLF_DELIVERY_READY':'GOLF_GRANT_NOT_ISSUED'):policy.code,...(policy.eligible===true&&active?{publicId:active.publicId,grantId:active.grantId,expiresAt:active.expiresAt}:{})};
     if(req.url==='/device/connect'&&policy.eligible!==true)return send(200,result,until);
    }
    if(req.url==='/device/connect'){
     if(grants.size>=32)return send(429,{state:'disconnected'});
     const grantId='DEV-persistent-'+randomBytes(16).toString('hex');const grant=await prepareScope(scope,{ownerId:c.ownerId,installationPublicKey:b.installationPublicKey,installationScopeHash:digest(bytes),until,verifyMember,grantId});
     if(grant.sourceClass!==scope||!Number.isFinite(grant.expiresAt)||grant.expiresAt<=now()||grant.expiresAt>until||grant.grantId!==grantId||!/^[A-Za-z0-9_-]{1,150}$/.test(grant.publicId??''))throw Error('Source-bound grant');grants.set(grantId,{...grant,device:id});Object.assign(result,{publicId:grant.publicId,grantId,expiresAt:grant.expiresAt,...(scope==='STRACKA_INTERNAL'?{delivery:{eligible:true,ready:grant.isReady?.()===true,code:'GOLF_DELIVERY_READY',publicId:grant.publicId,grantId,expiresAt:grant.expiresAt}}:{})});return send(200,result,grant.expiresAt);
    }
    return send(200,result,until);
   }finally{busy=false;}
  }catch(e){if(res.headersSent)res.destroy();else if(['GOLF_GRANT_EXPIRED','GOLF_GRANT_PREFLIGHT'].includes(e?.code))send(e.code==='GOLF_GRANT_EXPIRED'?410:423,{state:'connected',code:e.code,retryAllowed:false});else send(503,{state:'disconnected',retryAllowed:false});}
 };
}
