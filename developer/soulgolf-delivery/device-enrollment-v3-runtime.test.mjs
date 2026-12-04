import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,chmod,rm,open,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {Readable} from 'node:stream';
import {createHash,createPublicKey,sign,verify,X509Certificate} from 'node:crypto';
import {createEnrollmentPostgrestFetcher,prepareDeviceEnrollmentV3Runtime} from './device-enrollment-v3-runtime.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=v=>Buffer.from(JSON.stringify(sorted(v)),'utf8');
const jwtPart=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const serviceRoleJWT=(overrides={})=>`${jwtPart({alg:'HS256',typ:'JWT'})}.${jwtPart({iss:'supabase',ref:'rhkaerduobytsmezllpe',role:'service_role',iat:Math.floor(Date.now()/1000)-5,exp:Math.floor(Date.now()/1000)+3600,...overrides})}.synthetic-signature`;
const member='4c4d5791-6c70-4a84-8e77-fd84b4a56000';
const inScratch=async fn=>{const dir=await mkdtemp(join(tmpdir(),'soulgolf-enrollment-runtime-test-'));await chmod(dir,0o700);try{return await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}};
function openssl(args,cwd){execFileSync('/usr/bin/openssl',args,{cwd,stdio:'ignore'});}
async function makeFixture(root,{entitlementTtlMs=10*86400000,persistEnrollment=true,realPostgrestStore=false,
 entitlementRows=null,hasEntitlementAccess=true,now=Date.now}={}){
 const dir=join(root,'runtime');await mkdir(dir,{mode:0o700});
 openssl(['ecparam','-name','prime256v1','-genkey','-noout','-out','ca.key'],dir);
 openssl(['req','-new','-key','ca.key','-out','ca.csr','-subj','/CN=Synthetic Enrollment CA'],dir);
 await writeFile(join(dir,'ca.ext'),'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n');
 openssl(['x509','-req','-in','ca.csr','-signkey','ca.key','-out','ca.crt','-days','30','-sha256','-extfile','ca.ext'],dir);
 openssl(['req','-new','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-keyout','tls.key','-out','tls.crt','-days','30','-subj','/CN=golf-dev.soulanova.com','-addext','subjectAltName=DNS:golf-dev.soulanova.com','-addext','basicConstraints=critical,CA:FALSE','-addext','keyUsage=critical,digitalSignature','-addext','extendedKeyUsage=serverAuth'],dir);
 openssl(['ecparam','-name','prime256v1','-genkey','-noout','-out','device.key'],dir);
 openssl(['req','-new','-key','device.key','-outform','DER','-out','device.csr.der','-subj','/CN=synthetic-device'],dir);
 const caCert=await readFile(join(dir,'ca.crt')),tlsCert=new X509Certificate(await readFile(join(dir,'tls.crt'))),csrDER=await readFile(join(dir,'device.csr.der'));
 const caCertificateText=execFileSync('/usr/bin/openssl',['x509','-in',join(dir,'ca.crt'),'-noout','-text'],{encoding:'utf8'});
 assert.doesNotMatch(caCertificateText,/X509v3 Subject Key Identifier/,'fixture must model the pinned legacy Development CA without SKI');
 const publicKey=createPublicKey(execFileSync('/usr/bin/openssl',['req','-inform','DER','-in',join(dir,'device.csr.der'),'-pubkey','-noout']));
 const jwk=publicKey.export({format:'jwk'}),point=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]);
 const file=async(name,value)=>{const path=join(dir,name);await writeFile(path,value,{mode:0o600});await chmod(path,0o600);return path;};
 const apiKey='sb_secret_synthetic_test_secret',serviceJWT=serviceRoleJWT();
 const credentialsFile=await file('credentials.json',JSON.stringify({supabaseUrl:'https://rhkaerduobytsmezllpe.supabase.co',secretKey:apiKey,
  publishableKey:'sb_publishable_synthetic_test_key',serviceRoleJWT:serviceJWT}));
 const caFile=await file('issuer-ca.crt',caCert),caKeyFile=await file('issuer-ca.key',await readFile(join(dir,'ca.key')));
 const storeModuleFile=realPostgrestStore?join(dirname(fileURLToPath(import.meta.url)),'session4','soulgolf-device-enrollment-v3-store.cjs'):
  await file('store-module.cjs',Buffer.from('synthetic pinned store module'));
 const storeBytes=await readFile(storeModuleFile);
 const recoveryDirectory=join(dir,'recovery');await mkdir(recoveryDirectory,{mode:0o700});
 const configFile=await file('enrollment-runtime.json',JSON.stringify({schemaVersion:'soulgolf.device-enrollment-v3.runtime.v1',environment:'development',credentialsFile,
  enrollmentCACertificateFile:caFile,enrollmentCAPrivateKeyFile:caKeyFile,enrollmentCASHA256:sha(new X509Certificate(caCert).raw),
  stableServerCertificateSHA256:sha(tlsCert.raw),storeModuleFile,storeModuleSHA256:sha(storeBytes),artifactRecoveryDirectory:recoveryDirectory,opensslPath:'/usr/bin/openssl'}));
 const calls={challenge:null,commit:null,fetchHeaders:[]},stageEvents=[],timeline=[];let persistedEnrollment=null,storeOptions=null;
 const db={challenge:null,enrollment:null};
 const store={loadPolicy:async()=>({enabled:true,maxActiveDevices:2,maxEnrollmentTtlSeconds:7776000,maxCertificateTtlSeconds:7776000,policyRevision:4}),
  loadEnrollment:async()=>persistedEnrollment,challengeStore:{durable:true,atomic:true,create:async x=>{calls.challenge=x;return{result:'created',challenge:{signedChallengePayloadBase64:x.signedChallengePayloadBase64,signedChallengeSignatureBase64:x.signedChallengeSignatureBase64}};},
   consumeAndCreateEnrollment:async x=>{calls.commit=x;if(persistEnrollment)persistedEnrollment={state:'active',memberScope:x.memberScope,installationScope:x.installationScope,
    publicKeyX963SHA256:x.publicKeyX963SHA256,clientCertificateSHA256:x.clientCertificateSHA256,enrollmentId:x.enrollmentId,profileRevision:1,
    profileSHA256:x.profileSHA256,profileOrigin:x.profileOrigin,profileServerCertificateSHA256:x.profileServerCertificateSHA256,
    profileTlsTrust:x.profileTlsTrust,enrollmentExpiresAt:x.enrollmentExpiresAt,certificateExpiresAt:x.certificateExpiresAt};return'enrolled';}}};
 const fetcher=async (url,init={})=>{
  const path=new URL(url).pathname;
  const headers=new Headers(init.headers);calls.fetchHeaders.push({path,apiKeyCorrect:headers.get('apikey')===apiKey,serviceRoleBearerCorrect:headers.get('authorization')===`Bearer ${serviceJWT}`});
  timeline.push(`${init.method??'GET'} ${path}`);
  if(realPostgrestStore&&path.endsWith('/soulgolf_device_enrollment_v3_policy'))return new Response(JSON.stringify([{policy_key:'development',enabled:true,max_active_devices:2,max_enrollment_ttl_seconds:7776000,max_certificate_ttl_seconds:7776000,policy_revision:4}]),{status:200});
  if(realPostgrestStore&&path.endsWith('/soulgolf_device_cache_enrollments'))return new Response(JSON.stringify(db.enrollment?[db.enrollment]:[]),{status:200});
  if(realPostgrestStore&&path.endsWith('/soulgolf_device_enrollment_v3_challenges')&&init.method==='POST'){db.challenge=JSON.parse(init.body);return new Response(null,{status:204});}
  if(realPostgrestStore&&path.endsWith('/rpc/consume_soulgolf_device_enrollment_v3')){
   const input=JSON.parse(init.body);if(!db.challenge||input.p_challenge_id!==db.challenge.challenge_id)return new Response(JSON.stringify('replay'),{status:200});
   db.enrollment={member_id:input.p_member_id,installation_scope:input.p_installation_scope,public_key_x963_sha256:input.p_public_key_x963_sha256,
    client_certificate_sha256:input.p_client_certificate_sha256,enrollment_expires_at:input.p_enrollment_expires_at,certificate_expires_at:input.p_certificate_expires_at,
    revoked_at:null,profile_enrollment_id:input.p_enrollment_id,profile_revision:1,profile_sha256:input.p_profile_sha256,profile_origin:input.p_profile_origin,
    profile_server_certificate_sha256:input.p_profile_server_certificate_sha256,profile_tls_trust:input.p_profile_tls_trust};
   db.challenge=null;return new Response(JSON.stringify('enrolled'),{status:200});
  }
  if(path.endsWith('/soulgolf_member_entitlement_revisions'))return new Response(JSON.stringify([{revision:7}]),{status:200});
  if(path.endsWith('/rpc/soulgolf_watch_member_has_access'))return new Response(JSON.stringify(hasEntitlementAccess),{status:200});
  if(path.endsWith('/membership_entitlements'))return new Response(JSON.stringify(entitlementRows??[{provider:'revenuecat',entitlement_key:'soulanova_all_access',plan_key:'soulanova_monthly',
   status:'active',access_until:new Date(now()+entitlementTtlMs).toISOString(),paid_through_until:null,provider_confirmed_grace:false,
   provider_product_id:'soulanova_monthly',underlying_store:'app_store'}]),{status:200});
  if(path.endsWith('/rpc/consume_soulgolf_device_enrollment_v3'))return new Response('"enrolled"',{status:200});
  throw Error('Unexpected synthetic fetch path');
 };
 const prepared=await prepareDeviceEnrollmentV3Runtime({deviceEnrollmentV3RuntimeConfigFile:configFile},{verifyMember:async token=>token==='synthetic-jwt'?{id:member,expiresAt:Date.now()+60000}:null,tlsLeafCertificateDER:tlsCert.raw,
 telemetry:{recordStage:async(_route,event)=>{stageEvents.push(event);timeline.push(`stage:${event.outcome}`);}}},
  {fetcher,now,...(realPostgrestStore?{}:{loadStoreModule:async()=>({createDeviceEnrollmentV3Store:options=>{storeOptions=options;return store;}})}),expectedCAPin:sha(new X509Certificate(caCert).raw)});
 return{...prepared,dir,store,calls,stageEvents,storeOptions,timeline,db,apiKey,serviceJWT,csrDER,publicKey,point,privateKey:await readFile(join(dir,'device.key')),caDER:new X509Certificate(caCert).raw,tlsSHA:sha(tlsCert.raw)};
}
test('PostgREST adapter separates the sb_secret API key from the project service-role bearer',async()=>{
 const apiKey='sb_secret_synthetic_test_secret',token=serviceRoleJWT();let observed;
 const fetcher=createEnrollmentPostgrestFetcher({apiKey,serviceRoleJWT:token,now:Date.now,fetcher:async(url,init)=>{observed={url,headers:new Headers(init.headers),cache:init.cache,redirect:init.redirect};return new Response('"enrolled"',{status:200});}});
 await fetcher('https://rhkaerduobytsmezllpe.supabase.co/rest/v1/rpc/consume_soulgolf_device_enrollment_v3',{method:'POST',headers:{apikey:'wrong',authorization:'Bearer wrong'},body:'{}'});
 assert.equal(observed.headers.get('apikey'),apiKey);assert.equal(observed.headers.get('authorization'),`Bearer ${token}`);
 assert.equal(observed.cache,'no-store');assert.equal(observed.redirect,'error');assert.equal(observed.url,'https://rhkaerduobytsmezllpe.supabase.co/rest/v1/rpc/consume_soulgolf_device_enrollment_v3');
 await assert.rejects(()=>fetcher('https://example.com/rest/v1/rpc/consume_soulgolf_device_enrollment_v3'),/POSTGREST_TARGET_INVALID/);
});

test('PostgREST adapter rejects wrong-project, wrong-role, expired, or malformed service JWTs',()=>{
 const apiKey='sb_secret_synthetic_test_secret',base={iss:'supabase',ref:'rhkaerduobytsmezllpe',role:'service_role',exp:Math.floor(Date.now()/1000)+3600};
 for(const payload of [{...base,ref:'wrong-project'},{...base,role:'anon'},{...base,exp:Math.floor(Date.now()/1000)-1}])
  assert.throws(()=>createEnrollmentPostgrestFetcher({apiKey,serviceRoleJWT:serviceRoleJWT(payload)}),/SERVICE_ROLE_JWT_INVALID/);
 assert.throws(()=>createEnrollmentPostgrestFetcher({apiKey,serviceRoleJWT:'not-a-jwt'}),/SERVICE_ROLE_JWT_INVALID/);
});

test('issuer will not prepare when protected credentials omit the service-role JWT',async()=>inScratch(async root=>{
 const f=await makeFixture(root),credentialsPath=join(f.dir,'credentials.json');
 const credentials=JSON.parse(await readFile(credentialsPath,'utf8'));delete credentials.serviceRoleJWT;
 await writeFile(credentialsPath,JSON.stringify(credentials),{mode:0o600});await chmod(credentialsPath,0o600);
 const tlsDER=new X509Certificate(await readFile(join(f.dir,'tls.crt'))).raw;
 await assert.rejects(()=>prepareDeviceEnrollmentV3Runtime({deviceEnrollmentV3RuntimeConfigFile:join(f.dir,'enrollment-runtime.json')},
  {verifyMember:()=>null,tlsLeafCertificateDER:tlsDER},
  {readPrivate:async path=>readFile(path),loadStoreModule:async()=>{throw Error('store must not load')},expectedCAPin:sha(new X509Certificate(f.caDER).raw)}),/DEVELOPMENT_CREDENTIAL_INVALID/);
}));

test('enrollment success telemetry and HTTP 200 require a matching durable enrollment readback',async()=>inScratch(async root=>{
 const f=await makeFixture(root,{persistEnrollment:false}),installation='GPS-'+sha(f.point).slice(0,32),csr=f.csrDER;
 const challengeResult=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge',installationScope:installation,
  publicKeyX963Base64:f.point.toString('base64'),csrDERBase64:csr.toString('base64'),csrSHA256:sha(csr),idempotencyKey:'synthetic-readback-failure-123456'});
 assert.equal(challengeResult.status,200);
 const signedChallenge=challengeResult.body.signedChallenge,payloadBytes=Buffer.from(signedChallenge.payloadBase64,'base64'),challenge=JSON.parse(payloadBytes.toString('utf8'));
 const unsigned={schemaVersion:'soulgolf.device-enrollment-v3.device-proof.v1',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-enrollment-v3',
  challengeId:challenge.challengeId,challengePayloadSHA256:sha(payloadBytes),nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),memberScope:member,
  installationScope:installation,publicKeyX963SHA256:sha(f.point),csrSHA256:sha(csr),entitlementRevision:challenge.entitlementRevision,policyRevision:challenge.policyRevision,
  issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
 const deviceProof={...unsigned,signatureDerBase64:sign('sha256',canonical(unsigned),f.privateKey).toString('base64')};
 const result=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'commit',installationScope:installation,
  challengeId:challenge.challengeId,signedChallenge,csrDERBase64:csr.toString('base64'),deviceProof});
 assert.equal(result.status,503);assert.equal(result.body.code,'ENROLLMENT_DURABLE_READBACK_FAILED');
 assert.equal(f.stageEvents.some(e=>e.outcome==='certificate_issuance_succeeded'),false);
 assert.equal(f.stageEvents.some(e=>e.outcome==='enrollment_store_readback_failed'&&e.failureCode==='ENROLLMENT_DURABLE_READBACK_FAILED'),true);
}));

test('Development runtime passes the separate service JWT to the store and keeps secret values out of responses',async()=>inScratch(async root=>{
 const f=await makeFixture(root),headers=f.calls.fetchHeaders;
 assert.equal(f.storeOptions.projectUrl,'https://rhkaerduobytsmezllpe.supabase.co');
 assert.equal(f.storeOptions.serviceRoleKey,f.apiKey);assert.equal(f.storeOptions.serviceRoleJwt,f.serviceJWT);
 const request=await f.storeOptions.fetcher('https://rhkaerduobytsmezllpe.supabase.co/rest/v1/rpc/consume_soulgolf_device_enrollment_v3',{method:'POST',headers:{apikey:'ignored',authorization:'Bearer ignored'},body:'{}'});
 assert.equal(await request.text(),'"enrolled"');
 assert.equal(headers.every(item=>item.serviceRoleBearerCorrect),true);
 assert.equal(headers.every(item=>item.apiKeyCorrect),true);
 assert.equal(JSON.stringify(headers).includes(f.serviceJWT),false,'test observations must not persist bearer values');
}));

test('Development enrollment accepts the exact active store-free six-month VIP entitlement row',async()=>inScratch(async root=>{
 const now=Date.now(),f=await makeFixture(root,{now:()=>now,entitlementRows:[{provider:'soulanova_vip',entitlement_key:'soulanova_all_access',plan_key:'soulanova_vip',
  provider_product_id:'vip_six_months',underlying_store:null,status:'active',access_until:new Date(now+120000).toISOString(),paid_through_until:null,provider_confirmed_grace:false}]});
 const installation='GPS-'+sha(f.point).slice(0,32),res=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge',installationScope:installation,
  publicKeyX963Base64:f.point.toString('base64'),csrDERBase64:f.csrDER.toString('base64'),csrSHA256:sha(f.csrDER),idempotencyKey:'synthetic-vip-entitlement-challenge-0001'});
 assert.equal(res.status,200,JSON.stringify(res.body));
}));

test('Development enrollment rejects malformed, revoked, store-backed or expired VIP projection rows',async()=>inScratch(async root=>{
 const now=Date.now(),valid={provider:'soulanova_vip',entitlement_key:'soulanova_all_access',plan_key:'soulanova_vip',provider_product_id:'vip_six_months',
  underlying_store:null,status:'active',access_until:new Date(now+120000).toISOString(),paid_through_until:null,provider_confirmed_grace:false};
 const variants=[{...valid,provider_product_id:'wrong_product'},{...valid,underlying_store:'app_store'},
  {...valid,status:'revoked'},{...valid,access_until:new Date(now-1000).toISOString()}];
 for(let i=0;i<variants.length;i++){
  const variantRoot=join(root,String(i));await mkdir(variantRoot,{mode:0o700});
  const f=await makeFixture(variantRoot,{now:()=>now,entitlementRows:[variants[i]]}),installation='GPS-'+sha(f.point).slice(0,32),res=await send(f.handler,
   {schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge',installationScope:installation,publicKeyX963Base64:f.point.toString('base64'),
    csrDERBase64:f.csrDER.toString('base64'),csrSHA256:sha(f.csrDER),idempotencyKey:`synthetic-invalid-vip-challenge-${String(i).padStart(4,'0')}`});
  assert.equal(res.status,403);assert.equal(res.body.code,'ENTITLEMENT_REQUIRED');
 }
}));

test('mounted Development issuer commits through the Session4 PostgREST store and reads the exact enrollment back before success telemetry',async()=>inScratch(async root=>{
 const f=await makeFixture(root,{realPostgrestStore:true});
 const {result,installation}=await submitSyntheticCommit(f);
 assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal(f.db.challenge,null,'successful commit consumes the challenge');
 assert.equal(f.db.enrollment.member_id,member);
 assert.equal(f.db.enrollment.installation_scope,installation);
 const rpc= f.timeline.findIndex(x=>x==='POST /rest/v1/rpc/consume_soulgolf_device_enrollment_v3');
 const readback=f.timeline.findIndex((x,i)=>i>rpc&&x==='GET /rest/v1/soulgolf_device_cache_enrollments');
 const success=f.timeline.indexOf('stage:certificate_issuance_succeeded');
 assert.ok(rpc>=0&&readback>rpc&&success>readback,`expected RPC < readback < success, got ${f.timeline.join(' | ')}`);
 assert.equal(f.calls.fetchHeaders.every(x=>x.apiKeyCorrect&&x.serviceRoleBearerCorrect),true);
 assert.equal(JSON.stringify(f.stageEvents).includes(f.serviceJWT),false);
 assert.equal(result.body.providerRequests,0);assert.equal(result.body.paidRequestsAuthorized,0);
}));
function nodeRequest(path,body,authorization='Bearer synthetic-jwt'){const bytes=Buffer.from(JSON.stringify(body));const req=Readable.from([bytes]);req.method='POST';req.url=path;req.headers={...(authorization?{authorization}:{}),'content-type':'application/json','content-length':String(bytes.length)};req.socket={encrypted:true};return req;}
function nodeResponse(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.statusCode=status;this.headers=headers;this.headersSent=true;},end(body=''){this.body=Buffer.from(body);this.writableEnded=true;}};}
async function send(handler,body,authorization='Bearer synthetic-jwt'){const res=nodeResponse();await handler(nodeRequest('/device/enrollment-v3',body,authorization),res);return{status:res.statusCode,body:JSON.parse(res.body.toString()),rawBody:Buffer.from(res.body)};}
async function submitSyntheticCommit(f,idempotencyKey='synthetic-runtime-idempotency-key-1234'){
 const csr=f.csrDER,installation='GPS-'+sha(f.point).slice(0,32);
 const challengeResult=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge',installationScope:installation,
  publicKeyX963Base64:f.point.toString('base64'),csrDERBase64:csr.toString('base64'),csrSHA256:sha(csr),idempotencyKey});
 const signedChallenge=challengeResult.body.signedChallenge,payloadBytes=Buffer.from(signedChallenge.payloadBase64,'base64'),challenge=JSON.parse(payloadBytes.toString('utf8'));
 const unsigned={schemaVersion:'soulgolf.device-enrollment-v3.device-proof.v1',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-enrollment-v3',
  challengeId:challenge.challengeId,challengePayloadSHA256:sha(payloadBytes),nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),memberScope:member,
  installationScope:installation,publicKeyX963SHA256:sha(f.point),csrSHA256:sha(csr),entitlementRevision:challenge.entitlementRevision,policyRevision:challenge.policyRevision,
  issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
 const deviceProof={...unsigned,signatureDerBase64:sign('sha256',canonical(unsigned),f.privateKey).toString('base64')};
 const result=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'commit',installationScope:installation,
  challengeId:challenge.challengeId,signedChallenge,csrDERBase64:csr.toString('base64'),deviceProof});
 return{result,installation,challenge};
}

async function optionallyWriteNativeValidatorFixture(outputPath,{responseBytes,installationScope,publicKeyX963SHA256,caDER,tlsLeafSHA256,syntheticNowMs}){
 if(!outputPath)return;
 if(!isAbsolute(outputPath))throw Error('NATIVE_FIXTURE_PATH_MUST_BE_ABSOLUTE');
 const parent=dirname(outputPath),directory=await lstat(parent);
 if(!directory.isDirectory()||directory.isSymbolicLink()||(directory.mode&0o077)!==0||directory.uid!==process.getuid())throw Error('NATIVE_FIXTURE_DIRECTORY_MUST_BE_PRIVATE');
 const fixture={schemaVersion:'soulgolf.device-enrollment-v3.native-validator-fixture.v1',
  responseBodyBase64:responseBytes.toString('base64'),
  context:{installationScope,publicKeyX963SHA256,caDERBase64:caDER.toString('base64'),tlsLeafSHA256,syntheticNowMs}};
 const bytes=Buffer.from(JSON.stringify(fixture)+'\n');let file;
 try{
  file=await open(outputPath,'wx',0o600);
  const info=await file.stat();if((info.mode&0o777)!==0o600||info.uid!==process.getuid())throw Error('NATIVE_FIXTURE_FILE_MODE_INVALID');
  await file.writeFile(bytes);await file.sync();
 }finally{await file?.close();}
 const directoryHandle=await open(parent,'r');try{await directoryHandle.sync();}finally{await directoryHandle.close();}
}

test('mounted issuer rejects unauthenticated requests before enrollment database activity',async()=>inScratch(async root=>{
 const f=await makeFixture(root),result=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge'},null);
 assert.equal(result.status,401);assert.equal(result.body.code,'AUTHENTICATION_REQUIRED');assert.equal(result.body.providerRequests,0);
 assert.equal(f.calls.challenge,null);assert.equal(f.calls.commit,null);
}));

test('default Development runtime issues signed enrollment challenge and create-only public profile/certificate',async()=>inScratch(async root=>{
 const f=await makeFixture(root),csr=f.csrDER,installation='GPS-'+sha(f.point).slice(0,32);
 const challengeResult=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge',installationScope:installation,
  publicKeyX963Base64:f.point.toString('base64'),csrDERBase64:csr.toString('base64'),csrSHA256:sha(csr),idempotencyKey:'synthetic-runtime-idempotency-key-1234'});
 assert.equal(challengeResult.status,200,JSON.stringify(challengeResult.body));assert.equal(challengeResult.body.providerRequests,0);
 const signedChallenge=challengeResult.body.signedChallenge,payloadBytes=Buffer.from(signedChallenge.payloadBase64,'base64'),challenge=JSON.parse(payloadBytes.toString('utf8'));
 const unsigned={schemaVersion:'soulgolf.device-enrollment-v3.device-proof.v1',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-enrollment-v3',
  challengeId:challenge.challengeId,challengePayloadSHA256:sha(payloadBytes),nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),memberScope:member,
  installationScope:installation,publicKeyX963SHA256:sha(f.point),csrSHA256:sha(csr),entitlementRevision:challenge.entitlementRevision,policyRevision:challenge.policyRevision,
  issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
 const signature=sign('sha256',canonical(unsigned),f.privateKey);
 const proof={...unsigned,signatureDerBase64:signature.toString('base64')};
 const committed=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'commit',installationScope:installation,challengeId:challenge.challengeId,
  signedChallenge,csrDERBase64:csr.toString('base64'),deviceProof:proof});
 assert.equal(committed.status,200,'synthetic issuer commit should succeed');assert.equal(committed.body.schemaVersion,'soulgolf.device-enrollment-v3.response.v1');
 // Build 96's native successResponse (source 7345726719e5e15120f3ff5fe12a16bfc8fe170f)
 // accepts this exact envelope and these JSON value types. Keep this
 // synthetic issuer contract assertion beside the actual mounted route test
 // so response drift is caught before physical enrollment; no response bytes
 // or customer identity are logged on failure.
 assert.deepEqual(Object.keys(committed.body).sort(),[
  'schemaVersion','signedProfile','clientCertificateDERBase64','caCertificateDERBase64',
  'enrollmentId','installationScope','publicKeyX963SHA256','clientCertificateSHA256',
  'profileSHA256','enrollmentExpiresAt','certificateExpiresAt','providerRequests',
  'paidRequestsAuthorized'].sort());
 assert.equal(typeof committed.body.schemaVersion,'string');
 for(const key of ['signedProfile','clientCertificateDERBase64','caCertificateDERBase64','enrollmentId','installationScope',
  'publicKeyX963SHA256','clientCertificateSHA256','profileSHA256'])assert.ok(committed.body[key]!==null&&committed.body[key]!==undefined,`required response field ${key}`);
 for(const key of ['clientCertificateDERBase64','caCertificateDERBase64','enrollmentId','installationScope',
  'publicKeyX963SHA256','clientCertificateSHA256','profileSHA256'])assert.equal(typeof committed.body[key],'string',`response ${key} type`);
 assert.equal(typeof committed.body.signedProfile,'object');assert.ok(!Array.isArray(committed.body.signedProfile));
 assert.equal(typeof committed.body.providerRequests,'number');assert.equal(Number.isSafeInteger(committed.body.providerRequests),true);
 assert.equal(typeof committed.body.paidRequestsAuthorized,'number');assert.equal(Number.isSafeInteger(committed.body.paidRequestsAuthorized),true);
 assert.equal(committed.body.providerRequests,0);assert.equal(committed.body.paidRequestsAuthorized,0);
 assert.equal(committed.body.publicKeyX963SHA256,sha(f.point));assert.equal(committed.body.installationScope,installation);
 assert.ok(Number.isSafeInteger(committed.body.enrollmentExpiresAt));assert.ok(Number.isSafeInteger(committed.body.certificateExpiresAt));
 const cert=new X509Certificate(Buffer.from(committed.body.clientCertificateDERBase64,'base64'));
 assert.equal(cert.verify(new X509Certificate(f.caDER).publicKey),true);assert.ok(cert.keyUsage.includes('1.3.6.1.5.5.7.3.2'));assert.ok(!cert.keyUsage.includes('1.3.6.1.5.5.7.3.1'));
 assert.equal(cert.publicKey.asymmetricKeyType,'ec');assert.equal(f.calls.commit.profileServerCertificateSHA256,f.tlsSHA);
 assert.equal(f.calls.commit.installationScope,installation);assert.equal(f.calls.commit.entitlementRevision,7);assert.equal(f.calls.commit.policyRevision,4);
 const profileEnvelope=committed.body.signedProfile,profileBytes=Buffer.from(profileEnvelope.payloadBase64,'base64');
 assert.deepEqual(Object.keys(profileEnvelope).sort(),['algorithm','payloadBase64','signatureBase64']);
 assert.equal(profileEnvelope.algorithm,'ECDSA-SHA256');
 for(const key of ['algorithm','payloadBase64','signatureBase64'])assert.equal(typeof profileEnvelope[key],'string',`signedProfile envelope ${key} type`);
 assert.equal(sha(profileBytes),committed.body.profileSHA256);assert.equal(verify('sha256',profileBytes,new X509Certificate(f.caDER).publicKey,Buffer.from(profileEnvelope.signatureBase64,'base64')),true);
 const profile=JSON.parse(profileBytes.toString('utf8'));
 assert.deepEqual(Object.keys(profile).sort(),[
  'schemaVersion','profileRevision','enrollmentId','origin','developmentProjectRef','issuedAt',
  'enrollmentExpiresAt','certificateExpiresAt','caDERBase64','serverCertificateSHA256',
  'tlsTrust','clientCertificateSHA256','memberScope','installationScope','publicKeyX963SHA256'].sort());
 for(const key of ['schemaVersion','enrollmentId','origin','developmentProjectRef','caDERBase64','serverCertificateSHA256',
  'tlsTrust','clientCertificateSHA256','memberScope','installationScope','publicKeyX963SHA256'])assert.equal(typeof profile[key],'string',`profile ${key} type`);
 for(const key of ['profileRevision','issuedAt','enrollmentExpiresAt','certificateExpiresAt'])assert.equal(Number.isSafeInteger(profile[key]),true,`profile ${key} integer type`);
 assert.equal(profile.schemaVersion,'soulgolf.gps.enrollment.v2');assert.equal(profile.memberScope,member);assert.equal(profile.installationScope,installation);
 assert.equal(profile.developmentProjectRef,'rhkaerduobytsmezllpe');assert.ok(profile.enrollmentExpiresAt-profile.issuedAt<=90*24*60*60*1000);
 assert.equal(profile.serverCertificateSHA256,f.tlsSHA);assert.equal(profile.origin,'https://golf-dev.soulanova.com');
 assert.equal(profile.tlsTrust,'system-pki-hostname-validated+signed-leaf-sha256');
 assert.ok(profile.certificateExpiresAt<=profile.enrollmentExpiresAt,'certificate must not outlive the shorter entitlement-bounded enrollment');
 assert.ok(profile.enrollmentExpiresAt<=profile.certificateExpiresAt,'enrollment must not outlive its client certificate');
 assert.ok(profile.certificateExpiresAt-profile.issuedAt<=90*24*60*60*1000,'certificate lifetime is bounded to 90 days');
 assert.ok(profile.enrollmentExpiresAt-profile.issuedAt<=90*24*60*60*1000,'enrollment lifetime is bounded to 90 days');
 assert.equal(profile.certificateExpiresAt,committed.body.certificateExpiresAt);
 assert.equal(profile.enrollmentExpiresAt,committed.body.enrollmentExpiresAt);
 assert.ok(profile.enrollmentExpiresAt<=Date.now()+10*24*60*60*1000+5000,'enrollment must remain bounded by the synthetic entitlement');
 await optionallyWriteNativeValidatorFixture(process.env.SOULGOLF_ENROLLMENT_V3_NATIVE_FIXTURE_OUT,{responseBytes:committed.rawBody,
  installationScope:installation,publicKeyX963SHA256:sha(f.point),caDER:f.caDER,tlsLeafSHA256:f.tlsSHA,syntheticNowMs:profile.issuedAt});
 assert.equal(profile.allowedSourceClass,undefined,'device enrollment grants no course/provider access');
 assert.equal(JSON.stringify(committed.body).includes('sb_secret_synthetic_test_secret'),false);
}));

test('runtime refuses a wrong pinned CA and does not build handlers',async()=>inScratch(async root=>{
 const f=await makeFixture(root),tlsDER=new X509Certificate(await readFile(join(f.dir,'tls.crt'))).raw;
 await assert.rejects(()=>prepareDeviceEnrollmentV3Runtime({deviceEnrollmentV3RuntimeConfigFile:join(f.dir,'enrollment-runtime.json')},{verifyMember:()=>null,tlsLeafCertificateDER:tlsDER},
  {readPrivate:async path=>readFile(path),loadStoreModule:async()=>{throw Error('must not load')},expectedCAPin:'0'.repeat(64)}),/RUNTIME_PIN_INVALID/);
}));

test('enrollment fails closed when entitlement is shorter than the minimum certificate window',async()=>inScratch(async root=>{
 const f=await makeFixture(root,{entitlementTtlMs:12*60*60*1000}),installation='GPS-'+sha(f.point).slice(0,32);
 const challengeResult=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'challenge',installationScope:installation,
  publicKeyX963Base64:f.point.toString('base64'),csrDERBase64:f.csrDER.toString('base64'),csrSHA256:sha(f.csrDER),idempotencyKey:'synthetic-short-entitlement-key-12345'});
 assert.equal(challengeResult.status,200);
 const envelope=challengeResult.body.signedChallenge,payloadBytes=Buffer.from(envelope.payloadBase64,'base64'),challenge=JSON.parse(payloadBytes.toString('utf8'));
 const unsigned={schemaVersion:'soulgolf.device-enrollment-v3.device-proof.v1',canonicalization:'sorted-keys-utf8-v1',purpose:'soulgolf.device-enrollment-v3',
  challengeId:challenge.challengeId,challengePayloadSHA256:sha(payloadBytes),nonceSHA256:sha(Buffer.from(challenge.nonceBase64,'base64')),memberScope:member,
  installationScope:installation,publicKeyX963SHA256:sha(f.point),csrSHA256:sha(f.csrDER),entitlementRevision:challenge.entitlementRevision,policyRevision:challenge.policyRevision,
  issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
 const deviceProof={...unsigned,signatureDerBase64:sign('sha256',canonical(unsigned),f.privateKey).toString('base64')};
 const committed=await send(f.handler,{schemaVersion:'soulgolf.device-enrollment-v3.request.v1',action:'commit',installationScope:installation,
  challengeId:challenge.challengeId,signedChallenge:envelope,csrDERBase64:f.csrDER.toString('base64'),deviceProof});
 assert.equal(committed.status,503);assert.equal(committed.body.code,'DEVICE_ENROLLMENT_CERTIFICATE_WINDOW_UNAVAILABLE');
 assert.equal(f.calls.commit,null,'short entitlement must not create an enrollment');
}));
