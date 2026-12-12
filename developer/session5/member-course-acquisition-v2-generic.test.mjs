import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request as httpRequest} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,createPrivateKey,createPublicKey,verify,X509Certificate} from 'node:crypto';
import {signedMetadata} from './development-enrollment-v2.mjs';
import {createMemberCourseAcquisitionV2Handler,createSTRACKACourseDispatcher} from './member-course-acquisition-v2-generic.mjs';

const member='123e4567-e89b-42d3-a456-426614174000';
const sha=value=>createHash('sha256').update(value).digest('hex');
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'soulgolf-generic-acquisition-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const key=join(directory,'key.pem'),cert=join(directory,'cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
 const tlsKeyBytes=await readFile(key),tlsKey=createPrivateKey(tlsKeyBytes);
 const certPem=await readFile(cert);
 const certDer=Buffer.from(certPem.toString().replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g,''),'base64');
 const now=Date.now(),publicId='PROVIDER-COURSE-UNRELATED-987';
 const query={name:'North Ridge Golf Club',city:'Sampletown',regionCode:'NY',countryCode:'US'};
 const candidate={publicId,name:query.name,city:query.city,regionCode:query.regionCode,countryCode:query.countryCode};
 const discoveryReceipt=signedMetadata({schemaVersion:'soulgolf.member-course-discovery.v2',environment:'development',projectRef:'rhkaerduobytsmezllpe',memberId:member,
  query,querySHA256:sha(Buffer.from(JSON.stringify(query))),providerResponseSHA256:'a'.repeat(64),candidates:[candidate],suggestedPublicId:publicId,
  issuedAt:now-10,expiresAt:now+120_000},tlsKey);
 return{directory,tlsKey,tlsKeyBytes,certDer,discoveryCA:certDer,now,publicId,query,candidate,discoveryReceipt};
}
function response(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body){this.body=body;this.writableEnded=true;}};}
function request(body,receipt){const text=JSON.stringify({publicId:body.publicId,requestId:body.requestId,discoveryReceipt:receipt});return{method:'POST',url:'/v2/course-once',headers:{authorization:'Bearer synthetic-member-token'},async *[Symbol.asyncIterator](){yield Buffer.from(text);}};}
function handler(f,overrides={}){
 let dispatches=0;
 const value=createMemberCourseAcquisitionV2Handler({verifyMember:async token=>token==='synthetic-member-token'?{id:member}:null,
  resolveEntitlement:async id=>({memberScope:id,active:true,revision:1,accessUntil:Date.now()+600_000}),
  dispatchCourse:async({publicId})=>{dispatches++;return{status:200,providerId:'STRACKA_GI',fetchedAt:Date.now(),body:Buffer.from(JSON.stringify({PublicId:publicId,name:f.candidate.name,courses:[]}))};},
  signingKey:f.tlsKeyBytes,signerCertificateDER:f.certDer,discoveryCA:f.discoveryCA,ledgerDirectory:join(f.directory,'ledger'),...overrides});
 return{handler:value,get dispatches(){return dispatches;}};
}

test('signed discovery for an arbitrary PublicId authorizes one detail request and returns normalized identity',async t=>{
 const f=await fixture(t),h=handler(f),res=response();
 await h.handler(request({publicId:f.publicId,requestId:'synthetic-request-1'},f.discoveryReceipt),res);
 assert.equal(res.status,200,String(res.body));assert.equal(h.dispatches,1);
 assert.equal(res.headers['X-SoulGolf-Provider'],'STRACKA_GI');assert.equal(res.headers['X-SoulGolf-Device-Persistence'],'encrypted-phone-only');
 const source=JSON.parse(Buffer.from(res.headers['X-SoulGolf-Course-Source'],'base64').toString());
 const payload=Buffer.from(source.payloadBase64,'base64');
 assert.equal(verify('sha256',payload,new X509Certificate(f.certDer).publicKey,Buffer.from(source.signatureBase64,'base64')),true);
 const receipt=JSON.parse(payload.toString());assert.equal(receipt.publicId,f.publicId);assert.equal(receipt.normalizedCourseIdentity.publicId,f.publicId);
 assert.equal(receipt.normalizedCourseIdentity.displayName,f.candidate.name);assert.equal(receipt.normalizedCourseIdentity.normalizedName,'north ridge golf club');
 assert.match(receipt.normalizedCourseIdentity.identitySHA256,/^[a-f0-9]{64}$/);assert.equal(receipt.discoveryQuerySHA256,sha(Buffer.from(JSON.stringify(f.query))));
 assert.equal(receipt.courseExpiresAt-receipt.acquiredAt,365*24*60*60_000);assert.equal(receipt.watchPersistence,false);
});

test('unsigned, cross-member, stale, or unselected discovery cannot dispatch provider detail',async t=>{
 const f=await fixture(t),bad=[{...f.discoveryReceipt,signatureBase64:'AAAA'},signedMetadata({...JSON.parse(Buffer.from(f.discoveryReceipt.payloadBase64,'base64').toString()),memberId:'123e4567-e89b-42d3-a456-426614174099'},f.tlsKey)];
 for(const receipt of bad){const h=handler(f),res=response();await h.handler(request({publicId:f.publicId,requestId:cryptoRequest()},receipt),res);assert.equal(res.status,403);assert.equal(h.dispatches,0);}
 const expired=signedMetadata({...JSON.parse(Buffer.from(f.discoveryReceipt.payloadBase64,'base64').toString()),issuedAt:f.now-400_000,expiresAt:f.now-1},f.tlsKey);
 const h=handler(f),res=response();await h.handler(request({publicId:f.publicId,requestId:cryptoRequest()},expired),res);assert.equal(res.status,403);assert.equal(h.dispatches,0);
 const mismatch=handler(f),wrong=response();await mismatch.handler(request({publicId:'ANOTHER-PUBLIC-ID',requestId:cryptoRequest()},f.discoveryReceipt),wrong);assert.equal(wrong.status,403);assert.equal(mismatch.dispatches,0);
});

test('generic provider dispatcher makes one auth exchange and one identity-bound detail call without retry',async()=>{
 const publicId='UNRELATED-COURSE-441',calls=[];
 const dispatch=createSTRACKACourseDispatcher({credentialsProvider:async()=>({clientId:'SYNTHETIC-CLIENT',activeToken:'SYNTHETIC-ACTIVE-TOKEN'}),
  fetcher:async(url,options)=>{calls.push({url:String(url),options});if(String(url).endsWith('/auth/authenticateToken'))return new Response(JSON.stringify({access_token:'SYNTHETIC-BEARER',expires_in:300}),{status:200,headers:{'content-type':'application/json'}});
   return new Response(JSON.stringify({PublicId:publicId,courses:[]}),{status:200,headers:{'content-type':'application/json'}});}});
 const result=await dispatch({publicId});assert.equal(result.status,200);assert.equal(result.providerId,'STRACKA_GI');assert.equal(calls.length,2);
 assert.match(calls[0].url,/\/auth\/authenticateToken$/);assert.equal(new URL(calls[1].url).searchParams.get('PublicId'),publicId);
 assert.equal(calls[1].options.redirect,'error');assert.equal(calls[1].options.cache,'no-store');
 let attempts=0;const wrong=createSTRACKACourseDispatcher({credentialsProvider:async()=>({clientId:'SYNTHETIC-CLIENT',activeToken:'SYNTHETIC-ACTIVE-TOKEN'}),
  fetcher:async(url)=>{attempts++;return String(url).endsWith('/auth/authenticateToken')?new Response(JSON.stringify({access_token:'SYNTHETIC-BEARER'}),{status:200,headers:{'content-type':'application/json'}}):new Response(JSON.stringify({PublicId:'WRONG-IDENTITY'}),{status:200,headers:{'content-type':'application/json'}});}});
 await assert.rejects(()=>wrong({publicId}),/STRACKA_COURSE_ID_MISMATCH/);assert.equal(attempts,2);
});

function cryptoRequest(){return `synthetic-${Math.random().toString(16).slice(2)}`;}

test('course response bytes remain intact until the HTTP socket flushes them',async t=>{
 const f=await fixture(t),bytes=Buffer.alloc(7*1024*1024,65),expected=sha(bytes);
 const h=handler(f,{dispatchCourse:async()=>({status:200,providerId:'STRACKA_GI',fetchedAt:Date.now(),body:bytes})});
 let flushFinished=false;
 const server=createServer((req,res)=>{
  // Hold the real HTTP write so the handler returns before it starts flushing.
  const end=res.end.bind(res);
  res.end=(body,callback)=>{
   setTimeout(()=>{
    assert.equal(sha(body),expected,'signed bytes survive the delayed write');
    end(body,()=>{callback();flushFinished=true;});
   },25);
   return res;
  };
  return h.handler(req,res);
 });
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const response=await new Promise((resolve,reject)=>{
  const req=httpRequest(`http://127.0.0.1:${server.address().port}/v2/course-once`,{
   method:'POST',headers:{authorization:'Bearer synthetic-member-token','content-type':'application/json'},
  },resolve);
  req.on('error',reject);
  req.end(JSON.stringify({publicId:f.publicId,requestId:'synthetic-response-flush',discoveryReceipt:f.discoveryReceipt}));
 });
 assert.equal(response.statusCode,200);
 const envelope=JSON.parse(Buffer.from(response.headers['x-soulgolf-course-source'],'base64').toString());
 const signedPayload=Buffer.from(envelope.payloadBase64,'base64');
 const key=new X509Certificate(f.certDer).publicKey;
 const signature=Buffer.from(envelope.signatureBase64,'base64');
 assert.equal(verify('sha256',signedPayload,key,signature),true);
 const receipt=JSON.parse(signedPayload.toString());
 assert.equal(receipt.discoveryReceiptSHA256,sha(Buffer.from(`${f.discoveryReceipt.payloadBase64}.${f.discoveryReceipt.signatureBase64}`)));
 assert.equal(receipt.discoveryQuerySHA256,sha(Buffer.from(JSON.stringify(f.query))));
 assert.equal(receipt.normalizedCourseIdentity.publicId,f.publicId);
 await delay(25);
 const chunks=[];for await(const chunk of response)chunks.push(chunk);
 const received=Buffer.concat(chunks);
 assert.equal(sha(received),receipt.sourceDataSHA256);
 assert.equal(sha(received),expected);
 received[0]^=1;
 assert.notEqual(sha(received),receipt.sourceDataSHA256);
 const tampered=Buffer.from(signedPayload);tampered[tampered.length-2]^=1;
 assert.equal(verify('sha256',tampered,key,signature),false);
 assert.equal(flushFinished,true);
 assert.equal(bytes.every(value=>value===0),true,'source buffer is cleared after delivery');
});
