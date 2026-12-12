import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable,Writable} from 'node:stream';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {activationFailures,createGPSDeliveryHandler,OTTERKILL_GPS,DELIVERY_ROUTE} from './transient-gps-delivery.mjs';
import {validateGPS} from './gps-schema-validator.mjs';
import {syntheticGPS} from './gps-synthetic-fixtures.mjs';
import {preflight} from './serve-transient-gps.mjs';
const cert=Buffer.from('SYNTHETIC CERTIFICATE');
function grant(){const now=Date.now();return {ownerApproved:true,publicId:'2FYFPX7Z',endpoint:OTTERKILL_GPS,maximumRequests:1,maximumCredits:3,grantId:'SYNTHETIC-GRANT',accountPriceCredits:3,priceSource:'owner-current-account-specific-confirmation',priceConfirmedAt:now,approvedAt:now,expiresAt:now+60000,displayUntil:now+60000,memberScope:'SYNTHETIC-MEMBER',installationScope:'SYNTHETIC-INSTALL',clientCertificateSHA256:createHash('sha256').update(cert).digest('hex'),selection:{sourceLayoutIndex:0,sourceLayoutId:null,holeId:101,holeNumber:1},licenseDisplayEvidence:'SYNTHETIC-ONLY',licenseForwardingEvidence:'SYNTHETIC-ONLY',adapterReadyEvidence:'SYNTHETIC-ONLY',nativeDecodeParityEvidence:'SYNTHETIC-ONLY',transportReviewEvidence:'SYNTHETIC-ONLY',selectionReviewEvidence:'SYNTHETIC-ONLY',coordinateReviewEvidence:'SYNTHETIC-ONLY',serverPersistence:false,devicePersistence:false,noAITransfer:true};}
function request(g){const input={publicId:g.publicId,requestId:'SYNTHETIC-REQUEST',selection:g.selection};const r=Readable.from([Buffer.from(JSON.stringify(input))]);r.method='POST';r.url=DELIVERY_ROUTE;r.headers={};r.socket={encrypted:true,authorized:true,getPeerCertificate:()=>({raw:cert})};return r;}
function response(){const chunks=[];const r=new Writable({write(c,e,cb){chunks.push(Buffer.from(c));cb();}});r.headersSent=false;r.writeHead=(status,headers)=>{r.statusCode=status;r.headers=headers;r.headersSent=true;};r.bytes=()=>Buffer.concat(chunks);return r;}
async function scratch(fn){const dir=await mkdtemp(join(tmpdir(),'session5-transient-synthetic-'));try{await fn(dir);}finally{await rm(dir,{recursive:true});}}
function setup(dir,g=grant()){
  const f=syntheticGPS();f.raw.publicId=f.scope.publicId=g.publicId;f.raw.data=gzipSync(Buffer.from(JSON.stringify(f.raw.gpsItems))).toString('base64');f.raw.gpsItems=null;const body=JSON.stringify(f.raw);
  let auth=0,calls=0,current=true,revoked=null;
  const adapter={authenticate:async()=>{auth++;adapter.bearer='SYNTHETIC-SECRET';adapter.expiresAt=Date.now()+60000;},fetcher:async(url,options)=>{calls++;assert.equal(url,OTTERKILL_GPS);assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');return new Response(body,{headers:{'content-type':'application/json','x-request-id':'SYNTHETIC-PRIVATE-REQUEST'}});}};
  const deps={grant:g,dir,authorize:async()=>({authorized:true,memberScope:g.memberScope,installationScope:g.installationScope,grantId:g.grantId,expiresAt:g.expiresAt}),isCurrent:async()=>current,subscribeRevocation:(_,abort)=>{revoked=abort;return()=>{revoked=null;};},createAdapter:async()=>adapter};
  return {g,f,body,deps,adapter,get auth(){return auth;},get calls(){return calls;},revoke(){current=false;revoked?.();}};
}
test('closed template cannot activate; price/approval/expiry/license/readiness requirements explicit',()=>{
  assert.ok(activationFailures({}).length>8);assert.deepEqual(activationFailures(grant()),[]);
  for(const change of [g=>g.ownerApproved=false,g=>g.accountPriceCredits=4,g=>g.adapterReadyEvidence=null,g=>g.licenseForwardingEvidence=null,g=>g.devicePersistence=true,g=>g.selection.holeId=0,g=>g.expiresAt=Date.now()-1]){const g=grant();change(g);assert.ok(activationFailures(g).length);}
});
test('forwards compressed synthetic bytes unchanged; verified parser and metadata envelope agree',async()=>scratch(async dir=>{
  const s=setup(dir),res=response();await createGPSDeliveryHandler(s.deps)(request(s.g),res);assert.equal(res.statusCode,200);assert.equal(res.bytes().toString(),s.body);assert.equal(s.auth,1);assert.equal(s.calls,1);
  const raw=JSON.parse(res.bytes());assert.equal(validateGPS(raw,s.f.scope).accepted,true);
  const env=JSON.parse(Buffer.from(res.headers['X-SoulGolf-Envelope'],'base64'));assert.deepEqual(env.selection,s.g.selection);assert.equal(env.binding.memberScope,s.g.memberScope);assert.ok(env.fetchedAt<=Date.now());assert.ok(env.displayUntil<=s.g.expiresAt);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
  const receipt=JSON.parse(await readFile(join(dir,'otterkill-delivery-result.json'),'utf8'));assert.equal(receipt.actualCreditsConsumed,null);assert.equal(receipt.httpStatus,200);assert.equal(receipt.outcome,'streamed-to-native-not-rendering-acceptance');
}));
test('TLS, certificate, browser origin and member binding failures stop before auth/ledger',async()=>{
  for(const kind of ['http','untrusted','other-cert','origin','member'])await scratch(async dir=>{
    const s=setup(dir),req=request(s.g),res=response();if(kind==='http')req.socket.encrypted=false;if(kind==='untrusted')req.socket.authorized=false;if(kind==='other-cert')req.socket.getPeerCertificate=()=>({raw:Buffer.from('OTHER')});if(kind==='origin')req.headers.origin='https://example.com';if(kind==='member')s.deps.authorize=async()=>({authorized:true,memberScope:'OTHER'});
    await createGPSDeliveryHandler(s.deps)(req,res);assert.equal(res.statusCode,403);assert.equal(s.auth,0);assert.deepEqual(await readdir(dir),[]);
  });
});
test('identity/selection mismatch cannot fetch or reserve',async()=>scratch(async dir=>{
  const s=setup(dir),other={...s.g,publicId:'2XS4FGGP'};const res=response();await createGPSDeliveryHandler(s.deps)(request(other),res);assert.equal(res.statusCode,400);assert.equal(s.calls,0);assert.deepEqual(await readdir(dir),[]);
}));
test('same process and restarted handler cannot issue duplicate request',async()=>scratch(async dir=>{
  const s=setup(dir),h=createGPSDeliveryHandler(s.deps);await h(request(s.g),response());await h(request(s.g),response());await createGPSDeliveryHandler(s.deps)(request(s.g),response());assert.equal(s.calls,1);assert.equal(s.auth,1);
}));
test('concurrent handlers reserve at most once before authentication',async()=>scratch(async dir=>{
  const a=setup(dir),b=setup(dir);await Promise.all([createGPSDeliveryHandler(a.deps)(request(a.g),response()),createGPSDeliveryHandler(b.deps)(request(b.g),response())]);assert.equal(a.calls+b.calls,1);assert.equal(a.auth+b.auth,1);
}));
test('HTTP401 is not forwarded and never retried/refreshed',async()=>scratch(async dir=>{
  const s=setup(dir);let calls=0;s.adapter.fetcher=async()=>{calls++;return new Response('PRIVATE BODY',{status:401});};const res=response();await createGPSDeliveryHandler(s.deps)(request(s.g),res);assert.equal(res.statusCode,503);assert.equal(calls,1);assert.equal(s.auth,1);assert.equal(res.bytes().includes(Buffer.from('PRIVATE BODY')),false);
}));
test('transport failure retains consumed seal, unknown debit, no retry',async()=>scratch(async dir=>{
  const s=setup(dir);s.adapter.fetcher=async()=>{throw Error('PRIVATE-ERROR');};await createGPSDeliveryHandler(s.deps)(request(s.g),response());const r=JSON.parse(await readFile(join(dir,'otterkill-delivery-result.json'),'utf8'));assert.equal(r.actualCreditsConsumed,null);await createGPSDeliveryHandler(s.deps)(request(s.g),response());assert.equal(s.auth,1);
}));
test('revocation after auth cancels before GPS dispatch',async()=>scratch(async dir=>{
  const s=setup(dir);s.adapter.authenticate=async()=>{s.adapter.bearer='SECRET';s.adapter.expiresAt=Date.now()+60000;s.revoke();};await createGPSDeliveryHandler(s.deps)(request(s.g),response());assert.equal(s.calls,0);assert.ok((await readdir(dir)).includes('otterkill-delivery-attempt.json'));
}));
test('expiry or clock rollback after auth stops without fetch',async()=>{
  for(const rollback of [false,true])await scratch(async dir=>{const s=setup(dir);let now=Date.now();s.deps.now=()=>now;s.adapter.authenticate=async()=>{s.adapter.bearer='SECRET';s.adapter.expiresAt=now+60000;now+=rollback?-1000:120000;};await createGPSDeliveryHandler(s.deps)(request(s.g),response());assert.equal(s.calls,0);});
});
test('oversized upstream content length stops before response-body forwarding',async()=>scratch(async dir=>{
  const s=setup(dir);s.adapter.fetcher=async()=>new Response('PRIVATE BODY',{headers:{'content-type':'application/json','content-length':String(8*1024*1024+1)}});const res=response();await createGPSDeliveryHandler(s.deps)(request(s.g),res);assert.equal(res.statusCode,503);assert.equal(res.bytes().includes(Buffer.from('PRIVATE BODY')),false);
}));
test('authenticated request cannot change hole or extend source expiry',async()=>scratch(async dir=>{
  const s=setup(dir);s.deps.authorize=async()=>({authorized:true,memberScope:s.g.memberScope,installationScope:s.g.installationScope,grantId:s.g.grantId,expiresAt:s.g.displayUntil-10000});const res=response();await createGPSDeliveryHandler(s.deps)(request(s.g),res);const env=JSON.parse(Buffer.from(res.headers['X-SoulGolf-Envelope'],'base64'));assert.equal(env.displayUntil,s.g.displayUntil-10000);
}));
test('durable metadata never contains response payload, credentials, peer certificate or coordinates',async()=>scratch(async dir=>{
  const s=setup(dir);await createGPSDeliveryHandler(s.deps)(request(s.g),response());for(const n of await readdir(dir)){const text=await readFile(join(dir,n),'utf8');for(const secret of ['SYNTHETIC-SECRET',s.f.raw.data,'"latitude"','"longitude"','"shapes"','SYNTHETIC CERTIFICATE','SYNTHETIC-PRIVATE-REQUEST'])assert.equal(text.includes(secret),false);}
}));
test('launcher preflight is inert and reports native integration gates, no credentials/network',async()=>{
  const p=await preflight({grant:{}});assert.equal(p.ready,false);assert.equal(p.credentialsRead,false);assert.equal(p.networkRequests,0);assert.ok(p.failures.includes('PINNED_HOST_MODULE'));
});
test('streaming byte cap destroys partial response and retains uncertain debit',async()=>scratch(async dir=>{
  const s=setup(dir);s.adapter.fetcher=async()=>new Response(new Uint8Array(8*1024*1024+1),{headers:{'content-type':'application/json'}});const res=response();await createGPSDeliveryHandler(s.deps)(request(s.g),res);assert.equal(res.destroyed,true);const r=JSON.parse(await readFile(join(dir,'otterkill-delivery-result.json'),'utf8'));assert.equal(r.actualCreditsConsumed,null);assert.equal(r.outcome,'stopped-or-uncertain-no-retry');
}));
test('client disconnect during fetch cancels upstream with no replacement request',async()=>scratch(async dir=>{
  const s=setup(dir),res=response();let calls=0;s.adapter.fetcher=async(_,options)=>{calls++;const p=new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('ABORT')),{once:true}));res.destroy();return p;};await createGPSDeliveryHandler(s.deps)(request(s.g),res);assert.equal(calls,1);const r=JSON.parse(await readFile(join(dir,'otterkill-delivery-result.json'),'utf8'));assert.equal(r.actualCreditsConsumed,null);
}));
test('monotonic elapsed deadline cannot be extended by frozen wall clock',async()=>scratch(async dir=>{
  const s=setup(dir);let elapsed=0;s.deps.monotonicNow=()=>elapsed;s.adapter.authenticate=async()=>{s.adapter.bearer='SECRET';s.adapter.expiresAt=Date.now()+60000;elapsed=31000;};await createGPSDeliveryHandler(s.deps)(request(s.g),response());assert.equal(s.calls,0);
}));
