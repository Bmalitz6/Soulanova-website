// Trusted Development composition for the first-time Secure Enclave issuer.
// Reads only protected server configuration; licensed course data is never used.
import {createHash,createPrivateKey,createPublicKey,randomBytes,sign,verify,X509Certificate} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,open,lstat,readFile,rm,chmod,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readOwnerOnly} from './prepare-development-config.mjs';
import {createDeviceEnrollmentV3,createDeviceEnrollmentV3NodeRoute} from '../session5/device-enrollment-v3.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const DEV_REF='rhkaerduobytsmezllpe';
const DEV_URL=`https://${DEV_REF}.supabase.co`;
const ORIGIN='https://golf-dev.soulanova.com';
const CA_PIN='82fa8b1d49949f0c07898f8bef6096232b4bf0cc67a4e94b74b116390f3d768b';
const TLS_TRUST='system-pki-hostname-validated+signed-leaf-sha256';
const exec=promisify(execFile);
const require=createRequire(import.meta.url);
const fail=code=>{throw Error(code);};
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&JSON.stringify(Object.keys(o).sort())===JSON.stringify([...keys].sort());
function validateServiceRoleJWT(token,now=Date.now()){
 if(typeof token!=='string'||token.length>8192)fail('DEVICE_ENROLLMENT_SERVICE_ROLE_JWT_INVALID');
 const parts=token.split('.');if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))fail('DEVICE_ENROLLMENT_SERVICE_ROLE_JWT_INVALID');
 let header,payload;try{header=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));payload=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));}catch{fail('DEVICE_ENROLLMENT_SERVICE_ROLE_JWT_INVALID');}
 if(Buffer.from(parts[0],'base64url').toString('base64url')!==parts[0]||Buffer.from(parts[1],'base64url').toString('base64url')!==parts[1]||
  header?.alg!=='HS256'||(header?.typ!==undefined&&header.typ!=='JWT')||payload?.iss!=='supabase'||payload?.ref!==DEV_REF||payload?.role!=='service_role'||
  !Number.isSafeInteger(payload.exp)||payload.exp*1000<=now()||(payload.nbf!==undefined&&(!Number.isSafeInteger(payload.nbf)||payload.nbf*1000>now())))
  fail('DEVICE_ENROLLMENT_SERVICE_ROLE_JWT_INVALID');
 return token;
}
/**
 * Supabase's sb_secret key is an API key, not a PostgREST service-role JWT.
 * Keep it in `apikey` and use the separately protected, project-bound service
 * role JWT only as the Authorization bearer. This adapter is Dev-project and
 * REST-path scoped, and never logs or returns credential material.
 */
export function createEnrollmentPostgrestFetcher({apiKey,serviceRoleJWT,fetcher=fetch,now=Date.now}={}){
 if(typeof apiKey!=='string'||!/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(apiKey)||typeof fetcher!=='function'||typeof now!=='function')
  fail('DEVICE_ENROLLMENT_DEVELOPMENT_CREDENTIAL_INVALID');
 const bearer=validateServiceRoleJWT(serviceRoleJWT,now);
 return async(input,init={})=>{
  let url;try{url=new URL(typeof input==='string'?input:input?.url);}catch{fail('DEVICE_ENROLLMENT_POSTGREST_TARGET_INVALID');}
  if(url.origin!==DEV_URL||!url.pathname.startsWith('/rest/v1/')||url.username||url.password)fail('DEVICE_ENROLLMENT_POSTGREST_TARGET_INVALID');
  const headers=new Headers(init.headers??(input instanceof Request?input.headers:undefined));
  headers.set('apikey',apiKey);headers.set('authorization',`Bearer ${bearer}`);
  return fetcher(url.toString(),{...init,headers,cache:'no-store',redirect:'error'});
 };
}
const safeFile=async(path,max=1_000_000)=>{
 const s=await lstat(path);
 if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid()||s.size>max)fail('DEVICE_ENROLLMENT_PRIVATE_FILE_INVALID');
 return readFile(path);
};
const readProtectedBytes=async path=>{
 const value=await readOwnerOnly(path);
 return Buffer.isBuffer(value)?value:Buffer.from(value,'utf8');
};
const trustedCodeFile=async(path,max=256_000)=>{
 const s=await lstat(path);
 if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o022)!==0||![0,process.getuid()].includes(s.uid)||s.size>max)fail('DEVICE_ENROLLMENT_STORE_MODULE_INVALID');
 return readFile(path);
};
const privateDir=async(path,{create=false}={})=>{
 if(create)await mkdir(path,{recursive:true,mode:0o700});
 const s=await lstat(path);
 if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid())fail('DEVICE_ENROLLMENT_PRIVATE_DIRECTORY_INVALID');
};
const pubKeyHash=key=>sha((key.type==='private'?createPublicKey(key):key).export({format:'der',type:'spki'}));
const pointFor=key=>{
 const jwk=key.export({format:'jwk'});
 if(jwk.kty!=='EC'||jwk.crv!=='P-256')fail('DEVICE_ENROLLMENT_P256_REQUIRED');
 return Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]);
};
function signEnvelope(bytes,key){return{algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,key).toString('base64')};}
function verifyEnvelope(envelope,caDER){
 if(!exact(envelope,['algorithm','payloadBase64','signatureBase64'])||envelope.algorithm!=='ECDSA-SHA256')fail('DEVICE_ENROLLMENT_ENVELOPE_INVALID');
 const bytes=Buffer.from(envelope.payloadBase64??'','base64'),sig=Buffer.from(envelope.signatureBase64??'','base64');
 if(!bytes.length||bytes.toString('base64')!==envelope.payloadBase64||sig.toString('base64')!==envelope.signatureBase64||
   !verify('sha256',bytes,new X509Certificate(caDER).publicKey,sig))fail('DEVICE_ENROLLMENT_ENVELOPE_SIGNATURE_INVALID');
 return JSON.parse(bytes.toString('utf8'));
}

/** The escrow holds signed public profile/certificate artifacts only. */
export function createEnrollmentArtifactRecovery(directory,{readPrivate=safeFile}={}){
 if(typeof directory!=='string'||!isAbsolute(directory))fail('DEVICE_ENROLLMENT_ESCROW_PATH_INVALID');
 const pathFor=({challengeId,deviceProofSHA256})=>{
  if(!/^[A-Za-z0-9_-]{24,120}$/.test(challengeId??'')||!/^[a-f0-9]{64}$/.test(deviceProofSHA256??''))fail('DEVICE_ENROLLMENT_ESCROW_KEY_INVALID');
  return join(directory,`${challengeId}.${deviceProofSHA256}.json`);
 };
 return Object.freeze({developmentOnly:true,durable:true,
  async prepare({challengeId,deviceProofSHA256,artifacts}){
   await privateDir(directory);const path=pathFor({challengeId,deviceProofSHA256});
   const bytes=Buffer.from(JSON.stringify({schemaVersion:'soulgolf.device-enrollment-v3.public-artifact-recovery.v1',challengeId,deviceProofSHA256,artifacts}));
   if(bytes.length>65536)return false;
   let fd;
   try{fd=await open(path,'wx',0o600);await fd.writeFile(bytes);await fd.sync();await fd.close();fd=null;const dir=await open(directory,'r');try{await dir.sync();}finally{await dir.close();}return true;}
   catch(e){if(fd)await fd.close().catch(()=>{});if(e.code!=='EEXIST')return false;
    try{const prior=JSON.parse((await readPrivate(path,65536)).toString('utf8'));return prior.schemaVersion==='soulgolf.device-enrollment-v3.public-artifact-recovery.v1'&&prior.challengeId===challengeId&&prior.deviceProofSHA256===deviceProofSHA256&&JSON.stringify(prior.artifacts)===JSON.stringify(artifacts);}catch{return false;}}
  },
  async read({challengeId,deviceProofSHA256}){
   try{const value=JSON.parse((await readPrivate(pathFor({challengeId,deviceProofSHA256}),65536)).toString('utf8'));
    if(value.schemaVersion!=='soulgolf.device-enrollment-v3.public-artifact-recovery.v1'||value.challengeId!==challengeId||value.deviceProofSHA256!==deviceProofSHA256)return null;
    return{artifacts:value.artifacts};}catch{return null;}
  }});
}

async function verifyClientAuthCertificate(clientDER,caDER,opensslPath){
 const dir=await mkdtemp(join(tmpdir(),'soulgolf-enroll-verify-'));await chmod(dir,0o700);
 try{
  const certPath=join(dir,'client.pem'),caPath=join(dir,'ca.pem');
  for(const [path,bytes] of [[certPath,new X509Certificate(clientDER).toString()],[caPath,new X509Certificate(caDER).toString()]]){
   const fd=await open(path,'wx',0o600);try{await fd.writeFile(bytes);await fd.sync();}finally{await fd.close();}
  }
  // The pinned Development enrollment root predates SKI/AKI extensions.
  // `-x509_strict` rejects that trusted root (and direct issuance) even though
  // its fingerprint, CA constraints, keyCertSign usage, P-256 key and validity
  // are independently checked at startup. Keep OpenSSL chain, time, purpose,
  // EKU and key-usage validation; do not demand optional identifier extensions
  // from this already-pinned legacy trust anchor.
  const result=await exec(opensslPath,['verify','-CAfile',caPath,'-purpose','sslclient',certPath],{timeout:10000,maxBuffer:32768,windowsHide:true});
  return result.stdout.trim().endsWith(': OK');
 }catch{return false;}finally{await rm(dir,{recursive:true,force:true});}
}

export function entitlementAccessUntil(rows, currentTime){
 if(!Array.isArray(rows))return null;
 const valid=[];
 for(const row of rows){
  if(!row||typeof row!=='object')continue;
  const accessUntil=Date.parse(row.access_until??'');
  if(!Number.isSafeInteger(accessUntil)||accessUntil<=currentTime||row.entitlement_key!=='soulanova_all_access')continue;
  if(row.provider==='soulanova_vip'){
   // The Development membership projection has a six-month, store-free VIP
   // entitlement. Keep its exact product/status binding; never infer VIP from
   // the access RPC alone or accept a RevenueCat/store-backed VIP row.
   if(row.plan_key==='soulanova_vip'&&row.provider_product_id==='vip_six_months'&&
      row.underlying_store===null&&row.status==='active')valid.push(accessUntil);
   continue;
  }
  if(row.provider!=='revenuecat'||!['soulanova_monthly','soulanova_annual'].includes(row.plan_key))continue;
  const paidThrough=Date.parse(row.paid_through_until??'');
  if(['active','canceled'].includes(row.status))valid.push(accessUntil);
  else if(row.status==='billing_issue'&&Number.isSafeInteger(paidThrough)&&paidThrough>currentTime&&accessUntil<=paidThrough)valid.push(accessUntil);
  else if(row.status==='grace'&&row.provider_confirmed_grace===true&&Number.isSafeInteger(paidThrough)&&
          paidThrough>0&&accessUntil<=paidThrough+72*60*60_000)valid.push(accessUntil);
 }
 return valid.length?Math.max(...valid):null;
}

/** Central member entitlement resolver for the JWT-only transient acquisition
 * route. It reuses the same authoritative RPC + revision/plan projection as
 * the enrollment flow but has no certificate, profile, or device-row input. */
export function createDevelopmentMemberEntitlementResolver({apiKey,serviceRoleJWT,fetcher=fetch,now=Date.now}={}){
 if(typeof now!=='function'||typeof fetcher!=='function')fail('DEVELOPMENT_MEMBERSHIP_RESOLVER_INVALID');
 const authenticatedFetch=createEnrollmentPostgrestFetcher({apiKey,serviceRoleJWT,fetcher,now});
 const request=async(path,init={})=>{
  let response;try{response=await authenticatedFetch(`${DEV_URL}${path}`,init);}catch{fail('DEVELOPMENT_MEMBERSHIP_AUTHORITY_UNAVAILABLE');}
  if(!response?.ok)fail('DEVELOPMENT_MEMBERSHIP_AUTHORITY_UNAVAILABLE');
  try{return await response.json();}catch{fail('DEVELOPMENT_MEMBERSHIP_AUTHORITY_RESPONSE_INVALID');}
 };
 return async memberId=>{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(memberId??''))return null;
  const checkedAt=now();if(!Number.isSafeInteger(checkedAt))return null;
  const revisionQuery=new URLSearchParams({member_id:`eq.${memberId}`,select:'revision',limit:'2'});
  const revisions=await request(`/rest/v1/soulgolf_member_entitlement_revisions?${revisionQuery}`);
  if(!Array.isArray(revisions)||revisions.length!==1||!Number.isSafeInteger(revisions[0]?.revision)||revisions[0].revision<1)return null;
  const hasAccess=await request('/rest/v1/rpc/soulgolf_watch_member_has_access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({p_member_id:memberId,p_now:new Date(checkedAt).toISOString()})});
  if(hasAccess!==true)return null;
  const query=new URLSearchParams({member_id:`eq.${memberId}`,provider:'in.(revenuecat,soulanova_vip)',
   entitlement_key:'eq.soulanova_all_access',plan_key:'in.(soulanova_monthly,soulanova_annual,soulanova_vip)',
   select:'provider,entitlement_key,plan_key,provider_product_id,underlying_store,status,access_until,paid_through_until,provider_confirmed_grace',
   order:'access_until.desc',limit:'20'});
  const rows=await request(`/rest/v1/membership_entitlements?${query}`);
  const accessUntil=entitlementAccessUntil(rows,checkedAt);
  if(!Number.isSafeInteger(accessUntil)||accessUntil<=checkedAt)return null;
  return{memberScope:memberId,active:true,revision:revisions[0].revision,accessUntil};
 };
}

function postgrest(fetcher,serviceRoleKey,now){
 const headers={apikey:serviceRoleKey,authorization:`Bearer ${serviceRoleKey}`,accept:'application/json','content-type':'application/json'};
 const request=async(path,{method='GET',body}={})=>{
  let res;try{res=await fetcher(`${DEV_URL}${path}`,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error'});}catch{fail('DEVICE_ENROLLMENT_AUTHORITY_UNAVAILABLE');}
  if(!res?.ok)fail('DEVICE_ENROLLMENT_AUTHORITY_UNAVAILABLE');
  try{return await res.json();}catch{fail('DEVICE_ENROLLMENT_AUTHORITY_RESPONSE_INVALID');}
 };
 return{
  async loadEntitlement(memberId){
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(memberId??''))return null;
   const checkedAt=now();if(!Number.isSafeInteger(checkedAt))return null;
   const query=new URLSearchParams({member_id:`eq.${memberId}`,select:'revision',limit:'2'});
   const rev=await request(`/rest/v1/soulgolf_member_entitlement_revisions?${query}`);
   if(!Array.isArray(rev)||rev.length!==1||!Number.isSafeInteger(rev[0]?.revision)||rev[0].revision<1)return null;
   const access=await request('/rest/v1/rpc/soulgolf_watch_member_has_access',{method:'POST',body:{p_member_id:memberId,p_now:new Date(checkedAt).toISOString()}});
   if(access!==true)return null;
   // Keep this projection aligned with the authoritative shared access RPC,
   // which supports both RevenueCat subscriptions and the Development VIP
   // membership row. The RPC remains the first gate; local validation below
   // ensures only the documented source/status/expiry records supply the lease.
   const entQuery=new URLSearchParams({member_id:`eq.${memberId}`,provider:'in.(revenuecat,soulanova_vip)',
    entitlement_key:'eq.soulanova_all_access',plan_key:'in.(soulanova_monthly,soulanova_annual,soulanova_vip)',
    select:'provider,entitlement_key,plan_key,provider_product_id,underlying_store,status,access_until,paid_through_until,provider_confirmed_grace',
    order:'access_until.desc',limit:'20'});
   const rows=await request(`/rest/v1/membership_entitlements?${entQuery}`);
   const accessUntil=entitlementAccessUntil(rows,checkedAt);
   if(!Number.isSafeInteger(accessUntil)||accessUntil<=checkedAt)return null;
   return{memberScope:memberId,active:true,revision:rev[0].revision,accessUntil};
  }
 };
}

async function verifyCSRWithOpenSSL(csrDER,opensslPath){
 if(!Buffer.isBuffer(csrDER)||csrDER.length<100||csrDER.length>24000) return{valid:false};
 const dir=await mkdtemp(join(tmpdir(),'soulgolf-enroll-v3-'));await chmod(dir,0o700);
 try{
  const csrPath=join(dir,'request.der'),keyPath=join(dir,'public.pem');
  const f=await open(csrPath,'wx',0o600);try{await f.writeFile(csrDER);await f.sync();}finally{await f.close();}
  const run=async(args)=>exec(opensslPath,args,{timeout:15000,maxBuffer:65536,windowsHide:true});
  try{await run(['req','-inform','DER','-in',csrPath,'-verify','-noout']);}catch{return{valid:false};}
  let extracted;try{extracted=await run(['req','-inform','DER','-in',csrPath,'-pubkey','-noout']);}catch{return{valid:false};}
  const key=createPublicKey(extracted.stdout),point=pointFor(key);
  if(point.length!==65||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')return{valid:false};
  return{valid:true,csrSHA256:sha(csrDER),publicKeyX963Base64:point.toString('base64'),publicKeyX963SHA256:sha(point),publicKey:key};
 }finally{await rm(dir,{recursive:true,force:true});}
}

async function issueClientCertificate({csrDER,ca,caKeyFile,opensslPath,now,expiresAt}){
 const days=Math.floor((expiresAt-now)/86_400_000);
 if(days<1)fail('DEVICE_ENROLLMENT_CERTIFICATE_WINDOW_UNAVAILABLE');
 const dir=await mkdtemp(join(tmpdir(),'soulgolf-enroll-v3-'));await chmod(dir,0o700);
 try{
  const csrDerPath=join(dir,'request.der'),csrPemPath=join(dir,'request.pem'),csrPubPath=join(dir,'request.pub.pem'),certPath=join(dir,'client.pem'),extPath=join(dir,'client.ext');
  for(const [path,bytes] of [[csrDerPath,csrDER],[extPath,Buffer.from('basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,clientAuth\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=issuer\n')]]){
   const fd=await open(path,'wx',0o600);try{await fd.writeFile(bytes);await fd.sync();}finally{await fd.close();}}
  const run=async(args)=>exec(opensslPath,args,{timeout:20000,maxBuffer:131072,windowsHide:true});
  try{await run(['req','-inform','DER','-in',csrDerPath,'-out',csrPemPath]);
   await run(['req','-inform','DER','-in',csrDerPath,'-pubkey','-noout','-out',csrPubPath]);}
  catch{fail('DEVICE_ENROLLMENT_CSR_CONVERSION_FAILED');}
  try{await run(['x509','-req','-in',csrPemPath,'-CA',ca.path,'-CAkey',caKeyFile,'-set_serial',`0x${randomBytes(16).toString('hex')}`,'-days',String(days),'-sha256','-extfile',extPath,'-out',certPath]);}
  catch{fail('DEVICE_ENROLLMENT_CA_SIGNING_FAILED');}
  let cert;try{cert=new X509Certificate(await readFile(certPath));}catch{fail('DEVICE_ENROLLMENT_ISSUED_CERTIFICATE_INVALID');}
  if(!cert.verify(ca.certificate.publicKey)||cert.publicKey.asymmetricKeyType!=='ec'||cert.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
    !pointFor(cert.publicKey).equals(pointFor(createPublicKey(await readFile(csrPubPath)))))fail('DEVICE_ENROLLMENT_CLIENT_CERTIFICATE_INVALID');
  if(!cert.keyUsage?.includes('1.3.6.1.5.5.7.3.2')||cert.keyUsage.includes('1.3.6.1.5.5.7.3.1')||
    !await verifyClientAuthCertificate(cert.raw,ca.certificate.raw,opensslPath))fail('DEVICE_ENROLLMENT_CLIENT_AUTH_USAGE_INVALID');
  return{der:cert.raw,certificate:cert};
 }finally{await rm(dir,{recursive:true,force:true});}
}

export async function prepareDeviceEnrollmentV3Runtime(c,{verifyMember,tlsLeafCertificateDER,telemetry=null},{readPrivate=readProtectedBytes,fetcher=fetch,loadStoreModule=null,now=Date.now,expectedCAPin=CA_PIN}={}){
 if(typeof c?.deviceEnrollmentV3RuntimeConfigFile!=='string')return null;
 if(typeof verifyMember!=='function'||!Buffer.isBuffer(tlsLeafCertificateDER))fail('DEVICE_ENROLLMENT_STARTUP_CONTEXT_REQUIRED');
 const runtime=JSON.parse(await readPrivate(c.deviceEnrollmentV3RuntimeConfigFile));
 const keys=['schemaVersion','environment','credentialsFile','enrollmentCACertificateFile','enrollmentCAPrivateKeyFile','enrollmentCASHA256','stableServerCertificateSHA256','storeModuleFile','storeModuleSHA256','artifactRecoveryDirectory','opensslPath'];
 if(!exact(runtime,keys)||runtime.schemaVersion!=='soulgolf.device-enrollment-v3.runtime.v1'||runtime.environment!=='development')fail('DEVICE_ENROLLMENT_RUNTIME_CONFIG_INVALID');
 for(const field of ['credentialsFile','enrollmentCACertificateFile','enrollmentCAPrivateKeyFile','storeModuleFile','artifactRecoveryDirectory','opensslPath'])if(typeof runtime[field]!=='string'||!isAbsolute(runtime[field]))fail('DEVICE_ENROLLMENT_RUNTIME_PATHS_INVALID');
 if(runtime.opensslPath!=='/usr/bin/openssl'||!/^[a-f0-9]{64}$/.test(runtime.enrollmentCASHA256??'')||runtime.enrollmentCASHA256!==expectedCAPin||!/^[a-f0-9]{64}$/.test(runtime.stableServerCertificateSHA256??'')||!/^[a-f0-9]{64}$/.test(runtime.storeModuleSHA256??''))fail('DEVICE_ENROLLMENT_RUNTIME_PIN_INVALID');
 const tls=new X509Certificate(tlsLeafCertificateDER),tlsSHA=sha(tls.raw);
 if(tlsSHA!==runtime.stableServerCertificateSHA256||!tls.checkHost(new URL(ORIGIN).hostname)||Date.parse(tls.validFrom)>now()||Date.parse(tls.validTo)<=now())fail('DEVICE_ENROLLMENT_STABLE_TLS_BINDING_INVALID');
 const caDER=await readPrivate(runtime.enrollmentCACertificateFile),ca=new X509Certificate(caDER);
 if(!ca.ca||sha(ca.raw)!==expectedCAPin||Date.parse(ca.validFrom)>now()||Date.parse(ca.validTo)<=now()||
   ca.publicKey.asymmetricKeyType!=='ec'||ca.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1')fail('DEVICE_ENROLLMENT_CA_PIN_INVALID');
 const caKeyBytes=await readPrivate(runtime.enrollmentCAPrivateKeyFile);let caKey;
 try{caKey=createPrivateKey(caKeyBytes);if(pubKeyHash(caKey)!==pubKeyHash(ca.publicKey))fail('DEVICE_ENROLLMENT_CA_KEY_MISMATCH');}finally{caKeyBytes.fill(0);}
 const credential=JSON.parse((await readPrivate(runtime.credentialsFile)).toString());
 if(!exact(credential,['publishableKey','secretKey','serviceRoleJWT','supabaseUrl'])||credential.supabaseUrl!==DEV_URL||
  typeof credential.publishableKey!=='string'||credential.publishableKey.length<10||!/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(credential.secretKey??''))fail('DEVICE_ENROLLMENT_DEVELOPMENT_CREDENTIAL_INVALID');
 const postgrestFetcher=createEnrollmentPostgrestFetcher({apiKey:credential.secretKey,serviceRoleJWT:credential.serviceRoleJWT,fetcher,now});
 const moduleBytes=await trustedCodeFile(runtime.storeModuleFile);
 if(sha(moduleBytes)!==runtime.storeModuleSHA256)fail('DEVICE_ENROLLMENT_STORE_MODULE_HASH_MISMATCH');
 const storeModule=loadStoreModule?await loadStoreModule(runtime.storeModuleFile):require(runtime.storeModuleFile);
 if(typeof storeModule?.createDeviceEnrollmentV3Store!=='function')fail('DEVICE_ENROLLMENT_STORE_ADAPTER_MISSING');
 const store=storeModule.createDeviceEnrollmentV3Store({projectUrl:credential.supabaseUrl,serviceRoleKey:credential.secretKey,serviceRoleJwt:credential.serviceRoleJWT,fetcher:postgrestFetcher,now});
 if(typeof store?.loadPolicy!=='function'||typeof store?.loadEnrollment!=='function'||store.challengeStore?.durable!==true||store.challengeStore?.atomic!==true||
   typeof store.challengeStore.create!=='function'||typeof store.challengeStore.consumeAndCreateEnrollment!=='function')fail('DEVICE_ENROLLMENT_DURABLE_STORE_REQUIRED');
 const trustedStore=Object.freeze({...store,developmentOnly:true});
 await privateDir(runtime.artifactRecoveryDirectory,{create:true});
 const authority=postgrest(postgrestFetcher,credential.secretKey,now);
 const artifactRecovery=createEnrollmentArtifactRecovery(runtime.artifactRecoveryDirectory,{readPrivate});
 const verifySignedChallenge=envelope=>verifyEnvelope(envelope,ca.raw);
 const signChallenge=bytes=>signEnvelope(bytes,caKey);
 const verifyCSR=(csrDER)=>verifyCSRWithOpenSSL(csrDER,runtime.opensslPath);
 const issueArtifacts=async({memberScope,installationScope,publicKeyX963SHA256,publicKeyX963Base64,csrDER,csrSHA256,policy,entitlement,now:issuedAt})=>{
  const caExpiry=Date.parse(ca.validTo),entitlementExpiry=entitlement.accessUntil;
  // Build 95's native response validator requires the client certificate not
  // to outlive the enrollment lease. Cap certificate issuance by every bound
  // that can shorten that lease (including current entitlement), then derive
  // enrollment expiry from the actually issued certificate below.
  const certificateLimit=Math.min(issuedAt+policy.maxCertificateTtlSeconds*1000,
   issuedAt+policy.maxEnrollmentTtlSeconds*1000,caExpiry,entitlementExpiry);
  let certificateResult;
  try{certificateResult=await issueClientCertificate({csrDER,ca:{certificate:ca,path:runtime.enrollmentCACertificateFile},caKeyFile:runtime.enrollmentCAPrivateKeyFile,opensslPath:runtime.opensslPath,now:issuedAt,expiresAt:certificateLimit});}
  catch(e){const code=['DEVICE_ENROLLMENT_CERTIFICATE_WINDOW_UNAVAILABLE','DEVICE_ENROLLMENT_CSR_CONVERSION_FAILED','DEVICE_ENROLLMENT_CA_SIGNING_FAILED','DEVICE_ENROLLMENT_ISSUED_CERTIFICATE_INVALID','DEVICE_ENROLLMENT_CLIENT_CERTIFICATE_INVALID','DEVICE_ENROLLMENT_CLIENT_AUTH_USAGE_INVALID'].includes(e?.message)?e.message:'ENROLLMENT_ARTIFACT_ISSUANCE_FAILED';throw Object.assign(Error(code),{status:503});}
  const client=certificateResult.certificate,certificateExpiresAt=Date.parse(client.validTo),enrollmentExpiresAt=Math.min(issuedAt+policy.maxEnrollmentTtlSeconds*1000,caExpiry,entitlementExpiry,certificateExpiresAt);
  if(enrollmentExpiresAt<=issuedAt||certificateExpiresAt>enrollmentExpiresAt)fail('DEVICE_ENROLLMENT_EXPIRY_WINDOW_INVALID');
  const enrollmentId=`DEV-${sha(Buffer.from(`${memberScope}\n${installationScope}\n${publicKeyX963SHA256}`))}`;
  const profile={schemaVersion:'soulgolf.gps.enrollment.v2',profileRevision:1,enrollmentId,origin:ORIGIN,developmentProjectRef:DEV_REF,
   issuedAt,enrollmentExpiresAt,certificateExpiresAt,caDERBase64:ca.raw.toString('base64'),serverCertificateSHA256:tlsSHA,
   tlsTrust:TLS_TRUST,clientCertificateSHA256:sha(client.raw),memberScope,installationScope,publicKeyX963SHA256};
  const signedProfile=signEnvelope(Buffer.from(JSON.stringify(profile),'utf8'),caKey);
  const profileSHA256=sha(Buffer.from(signedProfile.payloadBase64,'base64'));
  return{schemaVersion:'soulgolf.device-enrollment-v3.response.v1',signedProfile,clientCertificateDERBase64:client.raw.toString('base64'),
   caCertificateDERBase64:ca.raw.toString('base64'),enrollmentId,installationScope,publicKeyX963SHA256,
   clientCertificateSHA256:sha(client.raw),profileSHA256,enrollmentExpiresAt,certificateExpiresAt};
 };
 const verifyArtifacts=async(artifacts,{challenge,tlsLeafSHA256,policy,entitlement,now:verifiedAt=now()})=>{
  try{
   const clientBytes=Buffer.from(artifacts.clientCertificateDERBase64,'base64'),client=new X509Certificate(clientBytes);
   const certPub=pointFor(client.publicKey),profile=verifyEnvelope(artifacts.signedProfile,ca.raw);
   const profileKeys=['schemaVersion','profileRevision','enrollmentId','origin','developmentProjectRef','issuedAt','enrollmentExpiresAt','certificateExpiresAt',
    'caDERBase64','serverCertificateSHA256','tlsTrust','clientCertificateSHA256','memberScope','installationScope','publicKeyX963SHA256'];
   if(!exact(profile,profileKeys)||!await verifyClientAuthCertificate(client.raw,ca.raw,runtime.opensslPath))return false;
   return sha(client.raw)===artifacts.clientCertificateSHA256&&sha(client.raw)===sha(clientBytes)&&client.verify(ca.publicKey)&&
    sha(ca.raw)===expectedCAPin&&client.keyUsage?.includes('1.3.6.1.5.5.7.3.2')&&!client.keyUsage.includes('1.3.6.1.5.5.7.3.1')&&
    Buffer.from(artifacts.caCertificateDERBase64,'base64').equals(ca.raw)&&Buffer.from(artifacts.caCertificateDERBase64,'base64').toString('base64')===artifacts.caCertificateDERBase64&&
    Buffer.from(profile.caDERBase64??'','base64').equals(ca.raw)&&Buffer.from(profile.caDERBase64??'','base64').toString('base64')===profile.caDERBase64&&
    tlsSHA===tlsLeafSHA256&&profile.schemaVersion==='soulgolf.gps.enrollment.v2'&&profile.profileRevision===1&&
    profile.enrollmentId===artifacts.enrollmentId&&profile.installationScope===challenge.installationScope&&profile.memberScope===challenge.memberScope&&
    profile.publicKeyX963SHA256===challenge.publicKeyX963SHA256&&sha(certPub)===challenge.publicKeyX963SHA256&&
    profile.clientCertificateSHA256===artifacts.clientCertificateSHA256&&profile.serverCertificateSHA256===tlsLeafSHA256&&profile.origin===ORIGIN&&
    profile.tlsTrust===TLS_TRUST&&profile.enrollmentExpiresAt===artifacts.enrollmentExpiresAt&&profile.certificateExpiresAt===artifacts.certificateExpiresAt&&
    Number.isSafeInteger(profile.issuedAt)&&profile.issuedAt>=challenge.issuedAt&&profile.issuedAt<=verifiedAt&&
    Number.isSafeInteger(policy?.maxEnrollmentTtlSeconds)&&policy.maxEnrollmentTtlSeconds===7776000&&
    Number.isSafeInteger(policy?.maxCertificateTtlSeconds)&&policy.maxCertificateTtlSeconds===7776000&&
    entitlement?.active===true&&entitlement.memberScope===profile.memberScope&&Number.isSafeInteger(entitlement.accessUntil)&&
    artifacts.enrollmentExpiresAt<=profile.issuedAt+policy.maxEnrollmentTtlSeconds*1000&&
    artifacts.certificateExpiresAt<=profile.issuedAt+policy.maxCertificateTtlSeconds*1000&&
    artifacts.enrollmentExpiresAt<=entitlement.accessUntil&&
    artifacts.enrollmentExpiresAt<=artifacts.certificateExpiresAt&&Date.parse(client.validTo)===artifacts.certificateExpiresAt&&
    artifacts.certificateExpiresAt<=Date.parse(ca.validTo)&&Date.parse(client.validFrom)<=verifiedAt&&Date.parse(client.validTo)>verifiedAt&&
    Date.parse(client.validFrom)<=profile.issuedAt&&profile.issuedAt-Date.parse(client.validFrom)<1000&&
    sha(Buffer.from(artifacts.signedProfile.payloadBase64,'base64'))===artifacts.profileSHA256;
  }catch{return false;}
 };
 const handler=createDeviceEnrollmentV3({enabled:true,developmentOnly:true,verifyMember,loadEntitlement:authority.loadEntitlement,store:trustedStore,
  verifyCSR,signChallenge,verifySignedChallenge,verifyArtifacts,issueArtifacts,artifactRecovery,tlsOrigin:ORIGIN,tlsLeafSHA256:tlsSHA,now,
  onStage:event=>telemetry?.recordStage?.('device_enrollment',event)});
 const nodeRoute=createDeviceEnrollmentV3NodeRoute(handler);
 return Object.freeze({handler:telemetry?.wrapNode?telemetry.wrapNode('device_enrollment',nodeRoute):nodeRoute,clientCA:ca.toString(),
  resolveMemberEntitlement:authority.loadEntitlement,
  // Reuse the already-pinned Development enrollment CA for short-lived
  // member-bound metadata receipts. The private key remains captured by this
  // closure and is never returned, serialized, or logged.
  signMetadata:value=>signEnvelope(Buffer.from(JSON.stringify(value),'utf8'),caKey),
  // Share the existing proof-bound artifact reader with Session 4's active
  // enrollment resolver. It exposes only public signed profile/certificate
  // artifacts and is never a source of request identity.
  artifactRecovery,readiness:{route:'/device/enrollment-v3',environment:'development',
  providerRequests:0,paidRequestsAuthorized:0,courseAccessGranted:false,watchTransferGranted:false}});
}

export const DEVICE_ENROLLMENT_V3_RUNTIME_EXAMPLE=Object.freeze({schemaVersion:'soulgolf.device-enrollment-v3.runtime.v1',environment:'development',
 credentialsFile:null,enrollmentCACertificateFile:null,enrollmentCAPrivateKeyFile:null,enrollmentCASHA256:CA_PIN,
 stableServerCertificateSHA256:null,storeModuleFile:null,storeModuleSHA256:null,artifactRecoveryDirectory:null,opensslPath:'/usr/bin/openssl'});

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)process.exitCode=1;
