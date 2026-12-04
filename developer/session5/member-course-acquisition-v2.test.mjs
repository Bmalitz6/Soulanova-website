import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,readdir,writeFile,mkdir,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {X509Certificate,verify as verifySignature} from 'node:crypto';
import {createMemberCourseAcquisitionV2Handler,createSTRACKACourseDispatcher,prepareDevelopmentMemberCourseAcquisitionV2,MEMBER_COURSE_ACQUISITION_V2_ROUTE,STRACKA_DEVICE_RETENTION_MS} from './member-course-acquisition-v2.mjs';
import {createDevelopmentV3Telemetry} from './development-v3-telemetry.mjs';

const MEMBER='123e4567-e89b-42d3-a456-426614174000',REQUEST='123e4567-e89b-42d3-a456-426614174001';
const NOW=Date.now(),COURSE='2XS4FGGP';
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'member-course-v2-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const keyPath=join(dir,'tls.key'),certPath=join(dir,'tls.crt');
 execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-keyout',keyPath,'-out',certPath,'-days','1','-sha256','-subj','/CN=SYNTHETIC-DEV-GATEWAY'],{stdio:'ignore'});
 const key=await readFile(keyPath),certDER=new X509Certificate(await readFile(certPath)).raw;
 return{dir,key,certDER,now:NOW};
}
function response(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(value=''){this.body=Buffer.isBuffer(value)?Buffer.from(value):String(value);this.writableEnded=true;}};}
function request(body,{auth='Bearer SYNTHETIC.jwt.token',url=MEMBER_COURSE_ACQUISITION_V2_ROUTE}={}){return{method:'POST',url,headers:{authorization:auth},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};}
function payload(res){const e=JSON.parse(Buffer.from(res.headers['X-SoulGolf-Course-Source'],'base64').toString('utf8'));return JSON.parse(Buffer.from(e.payloadBase64,'base64').toString('utf8'));}
function make(f,overrides={}){
 let dispatches=0;const body=Buffer.from(JSON.stringify({publicId:COURSE,courses:[{tees:[{holes:Array.from({length:18},(_,i)=>({holeNumber:i+1}))}]}]}));
 const handler=createMemberCourseAcquisitionV2Handler({verifyMember:async token=>token==='SYNTHETIC.jwt.token'?{id:MEMBER}:null,
  resolveEntitlement:async id=>({active:true,memberScope:id,revision:7,accessUntil:f.now+3_600_000}),
  dispatchCourse:async()=>{dispatches++;return{status:200,body:Buffer.from(body),providerId:'STRACKA_GI',fetchedAt:f.now+1};},
  signingKey:f.key,signerCertificateDER:f.certDER,ledgerDirectory:join(f.dir,'ledger'),now:()=>f.now,...overrides});
 return{handler,get dispatches(){return dispatches;}};
}

test('authenticated member receives transient course body with a signed source receipt and original one-year expiry',async t=>{
 const f=await fixture(t),s=make(f),res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),res);
 assert.equal(res.status,200);assert.equal(s.dispatches,1);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
 assert.equal(JSON.parse(res.body.toString()).courses[0].tees[0].holes.length,18);
 assert.equal(res.headers['X-SoulGolf-Watch-Delivery'],'paired-device-direct-volatile');
 const p=payload(res);assert.equal(p.schemaVersion,'soulgolf.course-source-receipt.v1');assert.equal(p.memberId,MEMBER);
 assert.equal(p.publicId,COURSE);assert.equal(p.sourceDataSHA256,(await import('node:crypto')).createHash('sha256').update(res.body).digest('hex'));
 assert.equal(p.courseExpiresAt-p.acquiredAt,STRACKA_DEVICE_RETENTION_MS);assert.equal(p.phoneCache.encrypted,true);
 assert.equal(p.watchPersistence,false);assert.equal(p.serverPersistence,false);
 const cert=new X509Certificate(Buffer.from(res.headers['X-SoulGolf-Course-Source']?JSON.parse(Buffer.from(res.headers['X-SoulGolf-Course-Source'],'base64').toString()).signerCertificateDERBase64:'','base64'));
 assert.equal(cert.raw.toString('hex'),f.certDER.toString('hex'));
 const envelope=JSON.parse(Buffer.from(res.headers['X-SoulGolf-Course-Source'],'base64').toString());
 assert.equal(verifySignature('sha256',Buffer.from(envelope.payloadBase64,'base64'),cert.publicKey,Buffer.from(envelope.signatureBase64,'base64')),true);
 const ledgers=await readdir(join(f.dir,'ledger'));assert.ok(ledgers.length>=2);
 for(const path of ledgers){const raw=await readFile(join(f.dir,'ledger',path),'utf8');assert.doesNotMatch(raw,/SYNTHETIC\.jwt|gpsItems|courses|tees|holes|coordinates/);}
});

test('request accepts the existing round-scoped request identifier format',async t=>{
 const f=await fixture(t),s=make(f),res=response();
 await s.handler(request({publicId:COURSE,requestId:'round-123:1796400000000'}),res);
 assert.equal(res.status,200);assert.equal(s.dispatches,1);
});

test('invalid authentication, inactive membership and unsupported body fields never dispatch',async t=>{
 const f=await fixture(t);let s=make(f,{verifyMember:async()=>null}),res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),res);assert.equal(res.status,401);assert.equal(s.dispatches,0);
 s=make(f,{resolveEntitlement:async()=>null});res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),res);assert.equal(res.status,403);assert.equal(s.dispatches,0);
 s=make(f);res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST,memberId:MEMBER}),res);assert.equal(res.status,400);assert.equal(s.dispatches,0);
});

test('same request ID is idempotent and duplicate course attempts are briefly rate limited',async t=>{
 const f=await fixture(t),s=make(f),first=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),first);assert.equal(first.status,200);
 const duplicate=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),duplicate);assert.equal(duplicate.status,429);assert.equal(s.dispatches,1);
 f.now+=61_000;const retry=response();await s.handler(request({publicId:COURSE,requestId:'123e4567-e89b-42d3-a456-426614174002'}),retry);assert.equal(retry.status,200);assert.equal(s.dispatches,2);
 f.now+=61_000;const same=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),same);assert.equal(same.status,409);assert.equal(s.dispatches,2);
});

test('stale membership after provider dispatch blocks delivery and scrubs response bytes',async t=>{
 const f=await fixture(t);let count=0,dispatches=0;const bytes=Buffer.from('licensed-course-bytes');const s=make(f,{resolveEntitlement:async id=>({active:++count<=2,memberScope:id,revision:7,accessUntil:f.now+10000}),
  dispatchCourse:async()=>{dispatches++;return{status:200,body:bytes,providerId:'STRACKA_GI',fetchedAt:f.now+1};}});
 const res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),res);assert.equal(res.status,403);assert.equal(dispatches,1);assert.ok(bytes.every(x=>x===0));
});

test('provider dispatch is single-attempt and malformed source identity fails closed',async t=>{
 const f=await fixture(t);let calls=0;const s=make(f,{dispatchCourse:async()=>{calls++;return{status:200,body:Buffer.from('{}'),providerId:'OTHER',fetchedAt:f.now+1};}});
 const res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),res);assert.equal(res.status,502);assert.equal(calls,1);
});

test('uncertain provider result still cools down the member/course before another request can dispatch',async t=>{
 const f=await fixture(t);let calls=0;const s=make(f,{dispatchCourse:async()=>{calls++;throw Error('synthetic transport uncertainty');}});
 let res=response();await s.handler(request({publicId:COURSE,requestId:REQUEST}),res);assert.equal(res.status,503);assert.equal(calls,1);
 f.now+=1000;res=response();await s.handler(request({publicId:COURSE,requestId:'123e4567-e89b-42d3-a456-426614174002'}),res);
 assert.equal(res.status,429);assert.equal(calls,1);
});

test('source receipt signer rejects a certificate that does not match the TLS private key',async t=>{
 const f=await fixture(t),otherKeyPath=join(f.dir,'other.key'),otherCertPath=join(f.dir,'other.crt');
 execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-keyout',otherKeyPath,'-out',otherCertPath,'-days','1','-sha256','-subj','/CN=OTHER-SYNTHETIC-GATEWAY'],{stdio:'ignore'});
 const otherDER=new X509Certificate(await readFile(otherCertPath)).raw;
 assert.throws(()=>createMemberCourseAcquisitionV2Handler({verifyMember:async()=>({id:MEMBER}),resolveEntitlement:async()=>({}),dispatchCourse:async()=>{},
  signingKey:f.key,signerCertificateDER:otherDER,ledgerDirectory:join(f.dir,'ledger'),now:()=>Date.now()}),/COURSE_SOURCE_SIGNER_CERTIFICATE_MISMATCH/);
});

test('Development composition reads membership credentials independently of enrollment/profile config',async t=>{
 const f=await fixture(t),credentialsFile=join(f.dir,'membership.json'),providerDirectory=join(f.dir,'provider'),directory=join(f.dir,'state');
 await mkdir(providerDirectory,{mode:0o700});await mkdir(directory,{mode:0o700});
 const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const serviceRoleJWT=`${enc({alg:'HS256',typ:'JWT'})}.${enc({iss:'supabase',ref:'rhkaerduobytsmezllpe',role:'service_role',iat:Math.floor(NOW/1000)-5,exp:Math.floor(NOW/1000)+3600})}.synthetic-signature`;
 await writeFile(credentialsFile,JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',secretKey:'sb_secret_synthetic_123456',serviceRoleJWT}),{mode:0o600});await chmod(credentialsFile,0o600);
 const prepared=await prepareDevelopmentMemberCourseAcquisitionV2({developmentProjectRef:'rhkaerduobytsmezllpe',developmentMembershipCredentialsFile:credentialsFile,
  providerDirectory,directory},{verifyMember:async()=>({id:MEMBER}),tlsLeafCertificateDER:f.certDER,tlsLeafPrivateKey:f.key,fetcher:async()=>{throw Error('must not call on startup');}});
 assert.equal(prepared.ready,true);assert.equal(typeof prepared.handler,'function');
});

test('acquisition handler uses an existing privacy-safe telemetry route identifier',async t=>{
 const f=await fixture(t),telemetry=createDevelopmentV3Telemetry({directoryPath:join(f.dir,'telemetry')});t.after(()=>telemetry.close());
 assert.doesNotThrow(()=>telemetry.wrapNode('course_acquisition',async()=>{}, {blockOnTelemetryError:false,inspectResponseBody:false}));
 assert.throws(()=>telemetry.wrapNode('member_course_acquisition_v2',async()=>{}),/DEV_V3_TELEMETRY_ROUTE_INVALID/);
});

test('STRACKA adapter makes one authentication call and one exact canonical course request without retries',async t=>{
 const f=await fixture(t),calls=[];let call=0;
 const dispatcher=createSTRACKACourseDispatcher({credentialsProvider:async()=>({clientId:'SYNTHETIC-client',activeToken:'SYNTHETIC-provider-token'}),now:()=>f.now,
  fetcher:async(url,options)=>{calls.push({url:String(url),options});call++;if(call===1)return new Response(JSON.stringify({access_token:'SYNTHETIC-bearer',expires_in:300}),{headers:{'content-type':'application/json'}});
   return new Response(JSON.stringify({publicId:COURSE,holes:[]}),{headers:{'content-type':'application/json'}});}});
 const result=await dispatcher({publicId:COURSE});assert.equal(result.status,200);assert.equal(result.providerId,'STRACKA_GI');assert.equal(calls.length,2);
 assert.equal(calls[0].url,'https://api.golfintelligence.com/auth/authenticateToken');assert.equal(calls[1].url,`https://api.golfintelligence.com/courses/getCourseGroupDetail?PublicId=${COURSE}`);
 assert.equal(calls[1].options.cache,'no-store');assert.equal(calls[1].options.redirect,'error');result.body.fill(0);
});
