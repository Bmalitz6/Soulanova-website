import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,generateKeyPairSync,sign as signBytes,X509Certificate} from 'node:crypto';
import {createServer,request as httpsRequest} from 'node:https';
import {signedMetadata,verifySignedMetadata} from './development-enrollment-v2.mjs';
import {createEndpointProfileMigrationV1,createEndpointProfileMigrationV1NodeRoute,ENDPOINT_PROFILE_MIGRATION_PATH,ENDPOINT_PROFILE_MIGRATION_SCHEMA,STABLE_DEVELOPMENT_ORIGIN,STABLE_TLS_MODE} from './device-profile-endpoint-migration-v1.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const now0=Date.now();
const member='4c4d5791-6c70-4a84-8e77-fd84b4a56000';
const installation='DEV-EXISTING-PHONE-001';
const canonical=x=>Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]]))));

async function fixture({legacyUnpinned=false,revoked=false,challengeStoreFailure=null,profileVerificationFailure=null,loadEnrollmentFailure=null}={}){
 const dir=await mkdtemp(join(tmpdir(),'endpoint-profile-migration-'));
 execFileSync('openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',join(dir,'ca.key')],{stdio:'ignore'});
 execFileSync('openssl',['req','-new','-x509','-key',join(dir,'ca.key'),'-out',join(dir,'ca.crt'),'-days','30','-sha256','-subj','/CN=TEST-EXISTING-ENROLLMENT-CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign'],{stdio:'ignore'});
 execFileSync('openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',join(dir,'server.key')],{stdio:'ignore'});
 execFileSync('openssl',['req','-new','-key',join(dir,'server.key'),'-out',join(dir,'server.csr'),'-subj','/CN=golf-dev.soulanova.com'],{stdio:'ignore'});
 await writeFile(join(dir,'server.ext'),'subjectAltName=DNS:golf-dev.soulanova.com\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\n');
 execFileSync('openssl',['x509','-req','-in',join(dir,'server.csr'),'-CA',join(dir,'ca.crt'),'-CAkey',join(dir,'ca.key'),'-CAcreateserial','-out',join(dir,'server.crt'),'-days','10','-sha256','-extfile',join(dir,'server.ext')],{stdio:'ignore'});
 const device=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 await writeFile(join(dir,'device.key'),device.privateKey.export({type:'pkcs8',format:'pem'}));
 execFileSync('openssl',['req','-new','-key',join(dir,'device.key'),'-out',join(dir,'device.csr'),'-subj','/CN=TEST-EXISTING-PHONE'],{stdio:'ignore'});
 execFileSync('openssl',['x509','-req','-in',join(dir,'device.csr'),'-CA',join(dir,'ca.crt'),'-CAkey',join(dir,'ca.key'),'-CAcreateserial','-out',join(dir,'device.crt'),'-days','20','-sha256'],{stdio:'ignore'});
 const caPEM=await readFile(join(dir,'ca.crt'),'utf8');
 const ca=new X509Certificate(caPEM);
 const cert=new X509Certificate(await readFile(join(dir,'device.crt')));
 const serverCert=new X509Certificate(await readFile(join(dir,'server.crt')));
 const leaf=hash(serverCert.raw);
 const x963=cert.publicKey.export({type:'spki',format:'der'}).subarray(26);
 const profile={schemaVersion:'soulgolf.gps.enrollment.v2',enrollmentId:'DEV-'+ 'a'.repeat(64),
  origin:'https://192.168.68.67:8449',developmentProjectRef:'rhkaerduobytsmezllpe',issuedAt:now0-10000,
  enrollmentExpiresAt:now0+86400000,caDERBase64:ca.raw.toString('base64'),serverCertificateSHA256:'a'.repeat(64),
  clientCertificateSHA256:hash(cert.raw),publicKeyX963SHA256:hash(x963),memberScope:member,installationScope:installation,
  maximumSyntheticSessionMs:3600000,allowedSourceClass:'STRACKA_INTERNAL'};
 const caPrivateKey=await readFile(join(dir,'ca.key'));
 let clock=now0;
 const records=new Map();let profileRevision=1,profileSHA256=legacyUnpinned?null:hash(Buffer.from(JSON.stringify(profile)));
 const challengeStore={durable:true,atomic:true,
  async create(value){if(challengeStoreFailure)throw Error(challengeStoreFailure);if(records.has(value.challengeId))return false;records.set(value.challengeId,{...value,consumed:false});return true;},
  async consumeAndCommitProfile(value){const row=records.get(value.challengeId);if(!row||row.consumed||row.expiresAt<=value.now||row.memberScope!==value.memberScope||row.installationScope!==value.installationScope||row.clientCertificateSHA256!==value.clientCertificateSHA256||row.publicKeyX963SHA256!==value.publicKeyX963SHA256||row.enrollmentId!==value.enrollmentId||row.priorProfileRevision!==value.expectedProfileRevision||row.priorProfileSHA256!==value.expectedProfileSHA256||row.nonceSHA256!==value.nonceSHA256||row.challengePayloadSHA256!==value.challengePayloadSHA256||!/^([a-f0-9]{64})$/.test(value.deviceProofSHA256)||value.expectedProfileRevision!==profileRevision||value.nextProfileRevision!==profileRevision+1||(profileSHA256!==null&&value.expectedProfileSHA256!==profileSHA256)||(profileSHA256===null&&profileRevision!==1))return false;row.consumed=true;row.deviceProofSHA256=value.deviceProofSHA256;profileRevision=value.nextProfileRevision;profileSHA256=value.renewedProfileSHA256;return true;}};
 const handler=createEndpointProfileMigrationV1({verifyMember:async t=>t==='TEST-token'?{id:member,expiresAt:clock+600000}:null,
  verifyExistingProfile:async envelope=>{if(profileVerificationFailure)throw profileVerificationFailure instanceof Error?profileVerificationFailure:Error(profileVerificationFailure);return verifySignedMetadata(envelope,ca.raw);},
  loadEnrollment:async(m,i)=>{if(loadEnrollmentFailure)throw Error(loadEnrollmentFailure);return m===member&&i===installation?{state:revoked?'inactive':'active',revokedAt:revoked?clock-1000:null,memberScope:member,installationScope:installation,enrollmentId:legacyUnpinned?null:profile.enrollmentId,clientCertificateSHA256:profile.clientCertificateSHA256,publicKeyX963SHA256:profile.publicKeyX963SHA256,enrollmentExpiresAt:profile.enrollmentExpiresAt,profileRevision,profileSHA256}:null;},
  signWithExistingEnrollmentCA:async bytes=>signedMetadata(JSON.parse(bytes.toString('utf8')),caPrivateKey),
  verifyWithExistingEnrollmentCA:envelope=>verifySignedMetadata(envelope,ca.raw),challengeStore,stableServerLeafSHA256:leaf,now:()=>clock,
  random:(()=>{let i=0;return n=>Buffer.alloc(n,++i)})()});
 const signedProfile=signedMetadata(profile,caPrivateKey);
 const call=async(body,{token='TEST-token',authorized=true,peer=cert.raw}={})=>{
  const request=new Request('https://golf-dev.soulanova.com'+ENDPOINT_PROFILE_MIGRATION_PATH,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const response=await handler({request,tlsPeer:{encrypted:true,authorized,peerCertificate:peer}});
  return {status:response.status,body:await response.json()};
 };
 return {dir,ca,cert,serverCert,serverKey:await readFile(join(dir,'server.key')),caPEM,device,profile,signedProfile,handler,call,challengeStore,records,leaf,get now(){return clock;},set now(v){clock=v;}};
}

function proofFor(f,signedChallenge,challenge){
 const challengeBytes=Buffer.from(signedChallenge.payloadBase64,'base64');
 const unsigned={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA+'.proof.v1',canonicalization:'sorted-keys-utf8-v1',
  purpose:ENDPOINT_PROFILE_MIGRATION_SCHEMA,challengeId:challenge.challengeId,challengePayloadSHA256:hash(challengeBytes),
  nonceSHA256:hash(Buffer.from(challenge.nonceBase64,'base64')),memberScope:member,installationScope:installation,
  enrollmentId:f.profile.enrollmentId,clientCertificateSHA256:f.profile.clientCertificateSHA256,
  publicKeyX963SHA256:f.profile.publicKeyX963SHA256,priorProfileSHA256:hash(Buffer.from(f.signedProfile.payloadBase64,'base64')),
  targetOrigin:STABLE_DEVELOPMENT_ORIGIN,targetServerCertificateSHA256:f.leaf,tlsTrust:STABLE_TLS_MODE,
  issuedAt:challenge.issuedAt,expiresAt:challenge.expiresAt};
 return {...unsigned,signatureDerBase64:signBytes('sha256',canonical(unsigned),f.device.privateKey).toString('base64')};
}

test('endpoint migration preserves existing account/device/expiry and signs stable hostname + leaf trust',async()=>{
 const f=await fixture();try{
  const challengeResult=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
  assert.equal(challengeResult.status,200);const challenge=verifySignedMetadata(challengeResult.body.signedChallenge,f.ca.raw);
  const row=f.records.get(challenge.challengeId);
  assert.equal(row.enrollmentId,f.profile.enrollmentId);assert.equal(row.publicKeyX963SHA256,f.profile.publicKeyX963SHA256);
  assert.equal(row.priorProfileSHA256,hash(Buffer.from(f.signedProfile.payloadBase64,'base64')));
  assert.equal(row.priorProfileRevision,1);assert.equal(row.targetOrigin,STABLE_DEVELOPMENT_ORIGIN);
  assert.equal(row.targetServerCertificateSHA256,f.leaf);assert.equal(row.tlsTrust,STABLE_TLS_MODE);
  assert.equal(challenge.targetOrigin,STABLE_DEVELOPMENT_ORIGIN);assert.equal(challenge.targetServerCertificateSHA256,f.leaf);assert.equal(challenge.tlsTrust,STABLE_TLS_MODE);
  const renewed=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'renew',installationScope:installation,
   signedProfile:f.signedProfile,signedChallenge:challengeResult.body.signedChallenge,deviceProof:proofFor(f,challengeResult.body.signedChallenge,challenge)});
  assert.equal(renewed.status,200);const p=verifySignedMetadata(renewed.body.signedProfile,f.ca.raw);
  assert.equal(p.origin,STABLE_DEVELOPMENT_ORIGIN);assert.equal(p.serverCertificateSHA256,f.leaf);assert.equal(p.tlsTrust,STABLE_TLS_MODE);
  for(const k of ['memberScope','installationScope','enrollmentId','clientCertificateSHA256','publicKeyX963SHA256','enrollmentExpiresAt','caDERBase64'])assert.equal(p[k],f.profile[k]);
  assert.equal(p.enrollmentExpiresAt,f.profile.enrollmentExpiresAt);assert.equal(p.profileRevision,2);
  assert.equal(renewed.body.deviceKeyReplacement,false);assert.equal(renewed.body.clientCertificateReplacement,false);
  assert.equal(renewed.body.providerRequests,0);assert.equal(renewed.body.paidRequestsAuthorized,0);
  assert.match(row.deviceProofSHA256,/^[a-f0-9]{64}$/);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('exact revoked member, installation, certificate and key gets the specific 410 recovery signal',async()=>{
 const f=await fixture({revoked:true});try{
  const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
  assert.equal(result.status,410);
  assert.equal(result.body.code,'DEVICE_ENROLLMENT_REVOKED');
  assert.equal(result.body.providerRequests,0);
  assert.equal(f.records.size,0);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('matching revoked mTLS identity gets 410 even when its submitted profile is malformed',async()=>{
 const f=await fixture({revoked:true});try{
  const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,
   signedProfile:{algorithm:'ECDSA-SHA256',payloadBase64:'bad',signatureBase64:'bad'}});
  assert.equal(result.status,410);
  assert.equal(result.body.code,'DEVICE_ENROLLMENT_REVOKED');
  assert.equal(f.records.size,0);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('active or mismatched identity never gets the revoked signal when profile verification fails',async()=>{
 for(const opts of [{revoked:false},{revoked:true}]){
  const f=await fixture({...opts,profileVerificationFailure:Object.assign(Error('PROFILE_ENVELOPE_SIGNATURE_INVALID'),{status:403})});try{
   const other=opts.revoked?generateKeyPairSync('ec',{namedCurve:'prime256v1'}):null;
   let peer=f.cert.raw;
   if(other){
    const keyPath=join(f.dir,'other.key'),csrPath=join(f.dir,'other.csr'),certPath=join(f.dir,'other.crt');
    await writeFile(keyPath,other.privateKey.export({type:'pkcs8',format:'pem'}));
    execFileSync('openssl',['req','-new','-key',keyPath,'-out',csrPath,'-subj','/CN=OTHER-PHONE'],{stdio:'ignore'});
    execFileSync('openssl',['x509','-req','-in',csrPath,'-CA',join(f.dir,'ca.crt'),'-CAkey',join(f.dir,'ca.key'),'-CAcreateserial','-out',certPath,'-days','20','-sha256'],{stdio:'ignore'});
    peer=new X509Certificate(await readFile(certPath)).raw;
   }
   const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,
    signedProfile:{algorithm:'ECDSA-SHA256',payloadBase64:'tampered',signatureBase64:'tampered'}},{peer});
   assert.notEqual(result.body.code,'DEVICE_ENROLLMENT_REVOKED');
   assert.equal(result.status,403);
   assert.equal(f.records.size,0);
  }finally{await rm(f.dir,{recursive:true,force:true});}
 }
});

test('revocation status is not disclosed to a request presenting a different mTLS certificate',async()=>{
 const f=await fixture({revoked:true});try{
  const other=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const otherCert=await new Promise((resolve,reject)=>{
   const keyPath=join(f.dir,'other.key'),csrPath=join(f.dir,'other.csr'),certPath=join(f.dir,'other.crt');
   writeFile(keyPath,other.privateKey.export({type:'pkcs8',format:'pem'})).then(()=>{
    execFileSync('openssl',['req','-new','-key',keyPath,'-out',csrPath,'-subj','/CN=OTHER-PHONE'],{stdio:'ignore'});
    execFileSync('openssl',['x509','-req','-in',csrPath,'-CA',join(f.dir,'ca.crt'),'-CAkey',join(f.dir,'ca.key'),'-CAcreateserial','-out',certPath,'-days','20','-sha256'],{stdio:'ignore'});
    return readFile(certPath);
   }).then(resolve,reject);
  });
  const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile},{peer:new X509Certificate(otherCert).raw});
  assert.equal(result.status,403);
  assert.notEqual(result.body.code,'DEVICE_ENROLLMENT_REVOKED');
  assert.equal(f.records.size,0);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('Build 89 native challenge shape reaches signed profile validation without field mismatch',async()=>{
 const f=await fixture();try{
  const body={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile};
  const result=await f.call(body);
  assert.equal(result.status,200);
  assert.equal(result.body.schemaVersion,ENDPOINT_PROFILE_MIGRATION_SCHEMA+'.challenge-response.v1');
  assert.equal(result.body.providerRequests,0);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('malformed JSON and unsupported request fields have specific safe rejection codes',async()=>{
 const f=await fixture();try{
  const malformed=new Request('https://golf-dev.soulanova.com'+ENDPOINT_PROFILE_MIGRATION_PATH,{method:'POST',headers:{Authorization:'Bearer TEST-token','Content-Type':'application/json'},body:'{' });
  const a=await f.handler({request:malformed,tlsPeer:{encrypted:true,authorized:true,peerCertificate:f.cert.raw}});
  assert.equal(a.status,400);assert.equal((await a.json()).code,'REQUEST_JSON_INVALID');
  const b=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile,extra:'unexpected'});
  assert.equal(b.status,400);assert.equal(b.body.code,'REQUEST_INVALID');
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('trusted verifier failures identify the server operation and never become client HTTP 400',async()=>{
 for(const [opts,code] of [[{profileVerificationFailure:'private verifier exception'},'PROFILE_SIGNATURE_VERIFICATION_FAILED'],[{loadEnrollmentFailure:'private database detail'},'ENROLLMENT_LOOKUP_FAILED']]){
  const f=await fixture(opts);try{
   const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
   assert.equal(result.status,503);assert.equal(result.body.code,code);
   assert.equal(JSON.stringify(result.body).includes('private'),false);
  }finally{await rm(f.dir,{recursive:true,force:true});}
 }
});

test('Node request adapter failures use a distinct safe code and omit internal exception text',async()=>{
 const f=await fixture();try{
  const route=createEndpointProfileMigrationV1NodeRoute(f.handler);
  const request={method:'POST',url:ENDPOINT_PROFILE_MIGRATION_PATH,socket:{encrypted:true},async *[Symbol.asyncIterator](){throw Error('PRIVATE request stream details');}};
  const response={headersSent:false,status:0,headers:null,body:'',writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body){this.body=String(body);this.writableEnded=true;}};
  await route(request,response);
  assert.equal(response.status,500);
  assert.equal(response.headers['Cache-Control'],'private, no-store, max-age=0');
  const body=JSON.parse(response.body);
  assert.equal(body.code,'MIGRATION_ADAPTER_FAILURE');
  assert.equal(JSON.stringify(body).includes('PRIVATE request stream details'),false);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('generic handler verification failures produce a distinct safe server code',async()=>{
 const f=await fixture({profileVerificationFailure:'PRIVATE verifier exception'});try{
  const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
  assert.equal(result.status,503);
  assert.equal(result.body.code,'PROFILE_SIGNATURE_VERIFICATION_FAILED');
  assert.equal(JSON.stringify(result.body).includes('PRIVATE verifier exception'),false);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('pinned profile verifier diagnostics preserve a sanitized validation code and status',async()=>{
 const f=await fixture({profileVerificationFailure:Object.assign(Error('PROFILE_ENVELOPE_SIGNATURE_INVALID'),{status:403})});try{
  const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
  assert.equal(result.status,403);
  assert.equal(result.body.code,'PROFILE_ENVELOPE_SIGNATURE_INVALID');
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('durable challenge-store outage is reported as unavailable, not malformed client input',async()=>{
 const f=await fixture({challengeStoreFailure:'PROFILE_MIGRATION_STORE_UNAVAILABLE'});
 try{
  const result=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
  assert.equal(result.status,503);assert.equal(result.body.code,'PROFILE_MIGRATION_STORE_UNAVAILABLE');
  assert.equal(result.body.providerRequests,0);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('first profile-only migration safely pins a legacy enrollment with no stored profile digest',async()=>{
 const f=await fixture({legacyUnpinned:true});try{
  const challenge=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile});
  assert.equal(challenge.status,200);
  const value=verifySignedMetadata(challenge.body.signedChallenge,f.ca.raw);
  const renewed=await f.call({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'renew',installationScope:installation,
   signedProfile:f.signedProfile,signedChallenge:challenge.body.signedChallenge,deviceProof:proofFor(f,challenge.body.signedChallenge,value)});
  assert.equal(renewed.status,200);
  assert.equal(verifySignedMetadata(renewed.body.signedProfile,f.ca.raw).profileRevision,2);
  const profileRow=f.records.get(value.challengeId);
  assert.equal(profileRow.enrollmentId,f.profile.enrollmentId);
  assert.match(profileRow.deviceProofSHA256,/^[a-f0-9]{64}$/);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('endpoint migration fails closed on auth, mTLS identity, profile, or proof tampering',async()=>{
 const f=await fixture();try{
  const body={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile};
  assert.equal((await f.call(body,{token:'wrong'})).status,401);
  assert.equal((await f.call(body,{authorized:false})).status,403);
  assert.equal((await f.call(body,{peer:Buffer.from('wrong-cert')})).status,403);
  const wrongProfile={...f.profile,memberScope:'OTHER'};
  assert.equal((await f.call({...body,signedProfile:signedMetadata(wrongProfile,await readFile(join(f.dir,'ca.key')))})).status,403);
  const c=await f.call(body);assert.equal(c.status,200);const challenge=verifySignedMetadata(c.body.signedChallenge,f.ca.raw);
  const bad=proofFor(f,c.body.signedChallenge,challenge);bad.targetOrigin='https://evil.invalid';
  const result=await f.call({...body,action:'renew',signedChallenge:c.body.signedChallenge,deviceProof:bad});
  assert.equal(result.status,403);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('endpoint migration profile revision prevents replay and expired challenges are rejected',async()=>{
 const f=await fixture();try{
  const initial={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:f.signedProfile};
  const first=await f.call(initial);const challenge=verifySignedMetadata(first.body.signedChallenge,f.ca.raw);
  const signedProof=proofFor(f,first.body.signedChallenge,challenge);
  const req={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'renew',installationScope:installation,signedProfile:f.signedProfile,signedChallenge:first.body.signedChallenge,deviceProof:signedProof};
  const renewed=await f.call(req);assert.equal(renewed.status,200);assert.equal((await f.call(req)).status,409);
 }finally{await rm(f.dir,{recursive:true,force:true});}
 const expiredFixture=await fixture();try{
  const initial={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile:expiredFixture.signedProfile};
  const expired=await expiredFixture.call(initial);assert.equal(expired.status,200);const challenge=verifySignedMetadata(expired.body.signedChallenge,expiredFixture.ca.raw);
  expiredFixture.now=challenge.expiresAt;
  const req={schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'renew',installationScope:installation,signedProfile:expiredFixture.signedProfile,
    signedChallenge:expired.body.signedChallenge,deviceProof:proofFor(expiredFixture,expired.body.signedChallenge,challenge)};
  assert.equal((await expiredFixture.call(req)).status,403);
 }finally{await rm(expiredFixture.dir,{recursive:true,force:true});}
});

test('stable HTTPS adapter completes a synthetic challenge and renewal over authenticated mTLS',async()=>{
 const f=await fixture();let server;
 try{
  server=createServer({key:f.serverKey,cert:await readFile(join(f.dir,'server.crt')),
   ca:f.caPEM,requestCert:true,rejectUnauthorized:false,minVersion:'TLSv1.2'},createEndpointProfileMigrationV1NodeRoute(f.handler));
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const deviceKey=await readFile(join(f.dir,'device.key')),deviceCert=await readFile(join(f.dir,'device.crt'));
  const post=body=>new Promise((resolve,reject)=>{
   const req=httpsRequest({hostname:'golf-dev.soulanova.com',servername:'golf-dev.soulanova.com',port:server.address().port,
    path:ENDPOINT_PROFILE_MIGRATION_PATH,method:'POST',ca:f.caPEM,key:deviceKey,cert:deviceCert,
    rejectUnauthorized:true,lookup:(_host,options,callback)=>options?.all?callback(null,[{address:'127.0.0.1',family:4}]):callback(null,'127.0.0.1',4),
    headers:{Authorization:'Bearer TEST-token','Content-Type':'application/json'}},res=>{
     const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString())}));
   });req.on('error',reject);req.end(JSON.stringify(body));
  });
  const signedProfile=f.signedProfile;
  const challengeResponse=await post({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'challenge',installationScope:installation,signedProfile});
  assert.equal(challengeResponse.status,200);const challenge=verifySignedMetadata(challengeResponse.body.signedChallenge,f.ca.raw);
  const renewal=await post({schemaVersion:ENDPOINT_PROFILE_MIGRATION_SCHEMA,action:'renew',installationScope:installation,signedProfile,
   signedChallenge:challengeResponse.body.signedChallenge,deviceProof:proofFor(f,challengeResponse.body.signedChallenge,challenge)});
  assert.equal(renewal.status,200);const profile=verifySignedMetadata(renewal.body.signedProfile,f.ca.raw);
  assert.equal(profile.origin,STABLE_DEVELOPMENT_ORIGIN);assert.equal(profile.serverCertificateSHA256,f.leaf);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await rm(f.dir,{recursive:true,force:true});}
});
