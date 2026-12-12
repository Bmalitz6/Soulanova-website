import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDevelopmentV3Telemetry, DEVELOPMENT_V3_TELEMETRY_SCHEMA } from './development-v3-telemetry.mjs';

const NOW = Date.parse('2026-11-27T19:00:00.000Z');
async function fixture(t) {
  const directoryPath = await mkdtemp(join(tmpdir(), 'soulgolf-v3-telemetry-'));
  await chmod(directoryPath, 0o700);
  t.after(() => rm(directoryPath, { recursive:true, force:true }));
  let nonce = 0;
  const telemetry = createDevelopmentV3Telemetry({ directoryPath, now:() => NOW,
    random: size => Buffer.alloc(size, ++nonce) });
  await telemetry.ready();
  return { directoryPath, telemetry, filePath:telemetry.filePath };
}
async function records(filePath) {
  return (await readFile(filePath, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line));
}

test('records arrival and coarse completion without logging request secrets or identity', async t => {
  const f = await fixture(t);
  const handler = f.telemetry.wrap('watch_authorization', async () => new Response(JSON.stringify({
    schemaVersion:'soulgolf.scorecard-watch.authorization-challenge-response.v3',
    signedChallenge:{payloadBase64:'licensed-or-sensitive-body'},
  }), { status:200, headers:{'content-type':'application/json'} }));
  const response = await handler(new Request('https://example.invalid/session5/scorecard-watch-direct-v3', {
    method:'POST', headers:{authorization:'Bearer SECRET_TOKEN_DO_NOT_LOG','x-member-id':'PRIVATE_MEMBER_ID'},
    body:JSON.stringify({holeRows:'LICENSED_HOLE_DATA_DO_NOT_LOG',signature:'PRIVATE_SIGNATURE_DO_NOT_LOG'}),
  }));
  assert.equal(response.status,200);
  const events = await records(f.filePath);
  assert.equal(events.length,2);
  assert.deepEqual(events.map(e => e.phase),['received','completed']);
  assert.equal(events[0].outcome,'request_received');
  assert.equal(events[0].httpStatus,null);
  assert.equal(events[1].outcome,'challenge_issued');
  assert.equal(events[1].failureStage,'challenge');
  assert.equal(events[1].httpStatus,200);
  assert.equal(events[1].elapsedMs,0);
  assert.equal(events[0].correlationId,events[1].correlationId);
  assert.match(events[0].correlationId,/^[A-Za-z0-9_-]{16}$/);
  assert.equal(events[0].schemaVersion,DEVELOPMENT_V3_TELEMETRY_SCHEMA);
  assert.deepEqual(Object.keys(events[0]).sort(),[
    'correlationId','elapsedMs','failureStage','httpStatus','outcome','phase','route','schemaVersion','timestamp',
  ]);
  const serialized = JSON.stringify(events);
  for (const forbidden of ['SECRET_TOKEN_DO_NOT_LOG','PRIVATE_MEMBER_ID','LICENSED_HOLE_DATA_DO_NOT_LOG',
    'PRIVATE_SIGNATURE_DO_NOT_LOG','licensed-or-sensitive-body']) assert.equal(serialized.includes(forbidden),false);
  const dirStat=await stat(f.directoryPath),fileStat=await stat(f.filePath);
  assert.equal(dirStat.mode & 0o777,0o700);
  assert.equal(fileStat.mode & 0o777,0o600);
});

test('survives service restart and records the Build 88 V1 profile-renewal endpoint distinctly', async t => {
  const f=await fixture(t);
  const nodeHandler=async(_req,res)=>{
    res.writeHead(200,{'content-type':'application/json','cache-control':'private, no-store'});
    res.end(JSON.stringify({schemaVersion:'soulgolf.gps.endpoint-profile-renewal.v1.challenge-response.v1',
      signedChallenge:{payloadBase64:'NEVER_LOG_SIGNED_PROFILE_DATA'}}));
  };
  const first=f.telemetry.wrapNode('profile_endpoint_migration',nodeHandler);
  const call=async handler=>{
    const res=new EventEmitter();res.headersSent=false;res.status=200;res.body='';
    res.writeHead=function(status){this.status=status;this.headersSent=true;return this;};
    res.write=function(chunk){this.body+=Buffer.from(chunk).toString('utf8');return true;};
    res.end=function(chunk){if(chunk)this.body+=Buffer.from(chunk).toString('utf8');this.writableEnded=true;setImmediate(()=>this.emit('finish'));return this;};
    const finished=new Promise(resolve=>res.once('finish',resolve));
    await handler({method:'POST',url:'/device/profile-endpoint-renewal-v1',headers:{},socket:{}},res);
    await finished;
  };
  await call(first);await f.telemetry.flush();f.telemetry.close();
  const afterRestart=createDevelopmentV3Telemetry({directoryPath:f.directoryPath,now:()=>NOW,random:size=>Buffer.alloc(size,9)});
  await afterRestart.ready();
  const before=await records(f.filePath);
  assert.deepEqual(before.map(e=>[e.route,e.phase,e.outcome]),[
    ['profile_endpoint_migration','received','request_received'],
    ['profile_endpoint_migration','completed','challenge_issued'],
  ]);
  assert.equal(JSON.stringify(before).includes('NEVER_LOG_SIGNED_PROFILE_DATA'),false);
  const second=afterRestart.wrapNode('profile_endpoint_migration',async(_req,res)=>{
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({schemaVersion:'soulgolf.gps.endpoint-profile-renewal.v1.response.v1',
      signedProfile:{payloadBase64:'DO_NOT_LOG_PROFILE'}}));
  });
  await call(second);await afterRestart.flush();
  const after=await records(f.filePath);
  assert.equal(after.length,5);
  assert.deepEqual(after.slice(-3).map(e=>e.outcome),['request_received','proof_verification_succeeded','renewal_succeeded']);
  assert.equal(JSON.stringify(after).includes('DO_NOT_LOG_PROFILE'),false);
  afterRestart.close();
});

test('distinguishes authentication, proof, expiry, success and server outcomes with fixed safe stages', async t => {
  const f = await fixture(t);
  const cases=[
    ['profile_renewal',401,{error:'AUTH_INVALID'},'authentication_failed','authentication'],
    ['watch_authorization',403,{error:'WATCH_V3_PHONE_PROOF_INVALID'},'proof_verification_failed','phone_proof'],
    ['profile_endpoint_migration',503,{code:'PHONE_PROOF_SIGNATURE_VERIFICATION_FAILED'},'server_error','server'],
    ['watch_authorization',403,{error:'WATCH_V3_AUTHORIZATION_EXPIRED'},'expired','expiry'],
    ['watch_authorization',200,{schemaVersion:'soulgolf.scorecard-watch.authorization-response.v3'},'authorization_succeeded','none'],
    ['profile_renewal',200,{schemaVersion:'soulgolf.device-profile.renewal-response.v3'},'renewal_succeeded','none'],
  ];
  for (const [route,status,body,outcome,stage] of cases) {
    const wrapped=f.telemetry.wrap(route,async()=>new Response(JSON.stringify(body),{status}));
    await wrapped(new Request(`https://example.invalid/${route}`,{method:'POST'}));
  }
  const events=await records(f.filePath);
  const completed=events.filter(event=>event.phase==='completed');
  assert.deepEqual(completed.map(event=>[event.outcome,event.failureStage]),cases.map(([, , ,outcome,stage])=>[outcome,stage]));
  assert.ok(completed.every(event=>Number.isInteger(event.httpStatus)&&Number.isSafeInteger(event.elapsedMs)));
  const proofVerified=events.filter(event=>event.outcome==='proof_verification_succeeded');
  assert.equal(proofVerified.length,2);
  assert.ok(proofVerified.every(event=>event.phase==='stage'&&event.httpStatus===200&&event.failureStage==='none'));
});

test('captures only allowlisted profile-migration rejection codes, not response data', async t => {
  const f=await fixture(t);
  const wrapped=f.telemetry.wrap('profile_endpoint_migration',async()=>new Response(JSON.stringify({
    schemaVersion:'soulgolf.gps.endpoint-profile-renewal.v1.error.v1',
    code:'DEVICE_ENROLLMENT_REVOKED',memberScope:'PRIVATE_MEMBER',detail:'PRIVATE_DATABASE_DETAIL',
  }),{status:410}));
  await wrapped(new Request('https://example.invalid/device/profile-endpoint-renewal-v1',{method:'POST'}));
  const events=await records(f.filePath),completed=events.at(-1);
  assert.equal(completed.failureStage,'trusted_context');
  assert.equal(completed.httpStatus,410);
  assert.equal(completed.failureCode,'DEVICE_ENROLLMENT_REVOKED');
  const serialized=JSON.stringify(events);
  assert.equal(serialized.includes('PRIVATE_MEMBER'),false);
  assert.equal(serialized.includes('PRIVATE_DATABASE_DETAIL'),false);
  await assert.rejects(()=>f.telemetry.writeEvent({...completed,failureCode:'PRIVATE_DATABASE_DETAIL'}),/DEV_V3_TELEMETRY_EVENT_INVALID/);
});

test('records sanitized profile-migration adapter and handler failures without exception text',async t=>{
  const f=await fixture(t);
  for(const [status,code] of [[500,'MIGRATION_ADAPTER_FAILURE'],[503,'PROFILE_SIGNATURE_VERIFICATION_FAILED']]){
    const wrapped=f.telemetry.wrap('profile_endpoint_migration',async()=>new Response(JSON.stringify({
      schemaVersion:'soulgolf.gps.endpoint-profile-renewal.v1.error.v1',available:false,code,
      detail:'PRIVATE stack trace or body data must not persist',
    }),{status}));
    await wrapped(new Request('https://example.invalid/device/profile-endpoint-renewal-v1',{method:'POST'}));
  }
  const events=await records(f.filePath),completed=events.filter(e=>e.phase==='completed');
  assert.deepEqual(completed.map(e=>[e.httpStatus,e.failureCode,e.failureStage]),[
    [500,'MIGRATION_ADAPTER_FAILURE','server'],
    [503,'PROFILE_SIGNATURE_VERIFICATION_FAILED','server'],
  ]);
  assert.equal(JSON.stringify(events).includes('PRIVATE stack trace or body data must not persist'),false);
});

test('records an unexpected server error without propagating sensitive error text', async t => {
  const f = await fixture(t);
  const wrapped=f.telemetry.wrap('profile_renewal',async()=>{throw Error('secret bearer and licensed rows');});
  await assert.rejects(()=>wrapped(new Request('https://example.invalid/device/profile-renewal-v3',{method:'POST'})));
  const events=await records(f.filePath);
  assert.equal(events.at(-1).outcome,'server_error');
  assert.equal(events.at(-1).failureStage,'server');
  assert.equal(events.at(-1).httpStatus,403);
  assert.equal(JSON.stringify(events).includes('secret bearer and licensed rows'),false);
});

test('Node boundary records arrival before method/auth checks and separates proof from authorization', async t => {
  const f=await fixture(t);
  const wrapped=f.telemetry.wrapNode('watch_authorization',async(req,res)=>{
    if(req.method!=='POST'){res.writeHead(405,{'content-type':'application/json'});res.end('{"error":"METHOD_NOT_ALLOWED"}');return;}
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({schemaVersion:'soulgolf.scorecard-watch.authorization-response.v3',signedAuthorization:'PRIVATE_SIGNED_BODY'}));
  });
  const call=async(method)=>{
    const res=new EventEmitter();res.headersSent=false;res.status=200;res.body='';
    res.writeHead=function(status){this.status=status;this.headersSent=true;return this;};
    res.write=function(chunk){this.body+=Buffer.from(chunk).toString('utf8');return true;};
    res.end=function(chunk){if(chunk)this.body+=Buffer.from(chunk).toString('utf8');this.writableEnded=true;setImmediate(()=>this.emit('finish'));return this;};
    const finished=new Promise(resolve=>res.once('finish',resolve));
    await wrapped({method,url:'/session5/scorecard-watch-direct-v3',headers:{authorization:'Bearer NEVER_LOG_THIS'},socket:{}},res);
    await finished;
    await f.telemetry.flush();
    return res;
  };
  assert.equal((await call('GET')).status,405);
  assert.equal((await call('POST')).status,200);
  const events=await records(f.filePath);
  assert.equal(events.filter(e=>e.phase==='received').length,2);
  assert.ok(events.some(e=>e.phase==='completed'&&e.httpStatus===405&&e.failureStage==='transport'));
  assert.ok(events.some(e=>e.phase==='stage'&&e.outcome==='proof_verification_succeeded'));
  assert.ok(events.some(e=>e.phase==='completed'&&e.outcome==='authorization_succeeded'),JSON.stringify(events));
  assert.equal(JSON.stringify(events).includes('NEVER_LOG_THIS'),false);
  assert.equal(JSON.stringify(events).includes('PRIVATE_SIGNED_BODY'),false);
});

test('supports sanitized course-authorization and Watch-rebinding stage hooks without identity fields',async t=>{
  const f=await fixture(t);
  const route=async(name,outcome)=>f.telemetry.wrapNode(name,async(_req,res)=>{
    await f.telemetry.recordStage(name,{outcome});
    res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');
  });
  const invoke=async handler=>{
    const res=new EventEmitter();res.headersSent=false;res.status=200;res.body='';
    res.writeHead=function(status){this.status=status;this.headersSent=true;return this;};
    res.write=function(chunk){this.body+=Buffer.from(chunk).toString('utf8');return true;};
    res.end=function(chunk){if(chunk)this.body+=Buffer.from(chunk).toString('utf8');this.writableEnded=true;setImmediate(()=>this.emit('finish'));return this;};
    const finished=new Promise(resolve=>res.once('finish',resolve));
    await handler({method:'POST',url:'/bounded',headers:{authorization:'Bearer SECRET'},socket:{}},res);await finished;
  };
  await invoke(await route('course_authorization','course_authorization_succeeded'));
  await invoke(await route('watch_rebinding','watch_rebinding_succeeded'));
  await f.telemetry.flush();
  const events=await records(f.filePath);
  assert.ok(events.some(e=>e.route==='course_authorization'&&e.outcome==='course_authorization_succeeded'&&e.failureStage==='course_authorization'));
  assert.ok(events.some(e=>e.route==='watch_rebinding'&&e.outcome==='watch_rebinding_succeeded'&&e.failureStage==='watch_rebinding'));
  assert.equal(JSON.stringify(events).includes('SECRET'),false);
  assert.ok(events.every(e=>!('memberId'in e)&&!('installationId'in e)&&!('roundId'in e)));
});

test('records acquisition and cache route status without bodies and does not make telemetry a service gate',async t=>{
  const f=await fixture(t);
  const invoke=async(handler,url)=>{
    const res=new EventEmitter();res.headersSent=false;res.status=200;res.body='';
    res.writeHead=function(status){this.status=status;this.headersSent=true;return this;};
    res.write=function(chunk){this.body+=Buffer.from(chunk).toString('utf8');return true;};
    res.end=function(chunk){if(chunk)this.body+=Buffer.from(chunk).toString('utf8');this.writableEnded=true;setImmediate(()=>this.emit('finish'));return this;};
    const finished=new Promise(resolve=>res.once('finish',resolve));
    await handler({method:'POST',url,headers:{authorization:'Bearer PRIVATE_TOKEN'},socket:{}},res);
    await finished;await f.telemetry.flush();return res;
  };
  const acquire=f.telemetry.wrapNode('course_acquisition',async(_req,res)=>{
    res.writeHead(403,{'content-type':'application/json'});
    res.end(JSON.stringify({code:'ENTITLEMENT_REQUIRED',memberId:'PRIVATE_MEMBER',providerBody:'LICENSED_DATA'}));
  },{blockOnTelemetryError:false,inspectResponseBody:false});
  const cache=f.telemetry.wrapNode('cache_access',async(_req,res)=>{
    res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');
  },{blockOnTelemetryError:false,inspectResponseBody:false});
  assert.equal((await invoke(acquire,'/course-once')).status,403);
  assert.equal((await invoke(cache,'/session5/course-cache-access')).status,200);
  const events=await records(f.filePath),completed=events.filter(e=>e.phase==='completed');
  assert.deepEqual(completed.map(e=>[e.route,e.outcome,e.failureStage,e.httpStatus]),[
    ['course_acquisition','course_acquisition_failed','course_acquisition',403],
    ['cache_access','cache_access_succeeded','cache_access',200],
  ]);
  assert.equal(completed[0].failureCode,undefined);
  const serialized=JSON.stringify(events);
  for(const forbidden of ['PRIVATE_TOKEN','PRIVATE_MEMBER','LICENSED_DATA'])assert.equal(serialized.includes(forbidden),false);
});

test('accepts the exact V2 discovery and acquisition route identifiers used by the mounted gateway',async t=>{
  const f=await fixture(t);
  const invoke=async(route,status,url)=>{
    const handler=f.telemetry.wrapNode(route,async(_req,res)=>{
      res.writeHead(status,{'content-type':'application/json'});
      res.end(JSON.stringify({ok:status===200,memberId:'DO_NOT_LOG_MEMBER',courseRows:'DO_NOT_LOG_COURSE_ROWS'}));
    },{blockOnTelemetryError:false,inspectResponseBody:false});
    const res=new EventEmitter();res.headersSent=false;res.status=200;
    res.writeHead=function(value){this.status=value;this.headersSent=true;return this;};
    res.end=function(){this.writableEnded=true;setImmediate(()=>this.emit('finish'));return this;};
    const finished=new Promise(resolve=>res.once('finish',resolve));
    await handler({method:'POST',url,headers:{authorization:'Bearer DO_NOT_LOG_TOKEN'},socket:{}},res);
    await finished;await f.telemetry.flush();return res.status;
  };
  assert.equal(await invoke('member_course_discovery_v2',200,'/v2/course-discovery'),200);
  assert.equal(await invoke('member_course_acquisition_v2',403,'/v2/course-once'),403);
  const events=await records(f.filePath),completed=events.filter(event=>event.phase==='completed');
  assert.deepEqual(completed.map(event=>[event.route,event.outcome,event.failureStage,event.httpStatus]),[
    ['member_course_discovery_v2','course_authorization_succeeded','course_authorization',200],
    ['member_course_acquisition_v2','course_acquisition_failed','course_acquisition',403],
  ]);
  const serialized=JSON.stringify(events);
  for(const forbidden of ['DO_NOT_LOG_MEMBER','DO_NOT_LOG_COURSE_ROWS','DO_NOT_LOG_TOKEN'])assert.equal(serialized.includes(forbidden),false);
});

test('expires records older than 24 hours on the next write', async t => {
  const f=await fixture(t);
  await f.telemetry.writeEvent({schemaVersion:DEVELOPMENT_V3_TELEMETRY_SCHEMA,correlationId:'old-record-12345',
    timestamp:new Date(NOW-25*60*60*1000).toISOString(),route:'watch_authorization',phase:'completed',
    outcome:'request_denied',httpStatus:403,elapsedMs:1,failureStage:'authorization'});
  const wrapped=f.telemetry.wrap('watch_authorization',async()=>new Response('{}',{status:400}));
  await wrapped(new Request('https://example.invalid/session5/scorecard-watch-direct-v3',{method:'POST'}));
  const events=await records(f.filePath);
  assert.equal(events.some(event=>event.correlationId==='old-record-12345'),false);
  assert.ok(events.every(event=>NOW-Date.parse(event.timestamp)<=24*60*60*1000));
});

test('requires Development-only bounded private telemetry configuration', async t => {
  const f=await fixture(t);
  assert.throws(()=>createDevelopmentV3Telemetry({directoryPath:f.directoryPath,retentionMs:7*24*60*60*1000}),/DEV_V3_TELEMETRY_CONFIG_INVALID/);
  assert.throws(()=>createDevelopmentV3Telemetry({directoryPath:f.directoryPath,maxBytes:5_000_000}),/DEV_V3_TELEMETRY_CONFIG_INVALID/);
  const unsafe=await mkdtemp(join(tmpdir(),'soulgolf-v3-telemetry-insecure-'));t.after(()=>rm(unsafe,{recursive:true,force:true}));
  await chmod(unsafe,0o755);
  const telemetry=createDevelopmentV3Telemetry({directoryPath:unsafe});
  await assert.rejects(()=>telemetry.ready(),/DEV_V3_TELEMETRY_DIRECTORY_UNSAFE/);
});
