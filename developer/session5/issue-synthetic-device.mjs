// Owner-local SYNTHETIC enrollment only. Phone private key never leaves Secure Enclave.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,open,readFile,lstat,chmod} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {isIP} from 'node:net';
import {createHash,createPublicKey,X509Certificate,randomBytes} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {syntheticGPS} from './gps-synthetic-fixtures.mjs';
import {SYNTHETIC_GPS} from './transient-gps-delivery.mjs';
const exec=promisify(execFile);
export const enrollmentDirectory=join(dirname(fileURLToPath(import.meta.url)),'private','synthetic-phone-enrollment-2026-11-18');
const digest=b=>createHash('sha256').update(b).digest('hex');
const json=(path,v)=>exclusive(path,JSON.stringify(v,null,2)+'\n');
async function exclusive(path,bytes){const f=await open(path,'wx',0o600);try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}}
export async function privateRead(path,max=65536){const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)||s.size>max)throw Error('PRIVATE_BOUNDED_FILE_REQUIRED');return readFile(path);}
export function privateIPv4(host){return isIP(host)===4&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);}
export function enrollmentValid(r){return r?.schemaVersion==='soulgolf.synthetic-enrollment.v1'&&typeof r.csrDERBase64==='string'&&r.csrDERBase64.length<=24000&&/^[A-Za-z0-9+/]+={0,2}$/.test(r.csrDERBase64)&&/^[a-f0-9]{64}$/.test(r.publicKeyX963SHA256??'')&&/^[a-f0-9-]{36}$/i.test(r.memberScope??'')&&r.installationScope==='GPS-'+r.publicKeyX963SHA256.slice(0,32)&&/^[A-Za-z0-9_-]{32,80}$/.test(r.enrollmentNonce??'');}
export async function prepareDeviceCertificateMaterial({dir,request,host,now=Date.now(),certificateDays=1}){
  if(![1,30].includes(certificateDays))throw Error('CERTIFICATE_POLICY_REQUIRED');
  if(!enrollmentValid(request)||!privateIPv4(host))throw Error('DEVICE_REQUEST_OR_LAN_INVALID');
  await mkdir(dir,{recursive:true,mode:0o700});const ds=await lstat(dir);if(!ds.isDirectory()||ds.isSymbolicLink()||(ds.mode&0o077))throw Error('PRIVATE_DIRECTORY_REQUIRED');
  await json(join(dir,'issuance-attempt.json'),{scope:'SYNTHETIC-ONLY',createdAt:now,enrollmentNonceSHA256:digest(request.enrollmentNonce),publicKeyX963SHA256:request.publicKeyX963SHA256,state:'reserved-before-certificate-issuance'});
  const run=async args=>exec('/usr/bin/openssl',args,{cwd:dir,timeout:30000,maxBuffer:1024*1024});
  const csr=Buffer.from(request.csrDERBase64,'base64');if(csr.toString('base64')!==request.csrDERBase64)throw Error('CSR_BASE64_CANONICAL_REQUIRED');
  await exclusive(join(dir,'device.csr.der'),csr);csr.fill(0);
  const verified=await run(['req','-inform','DER','-in','device.csr.der','-verify','-noout']);
  if(!/verify OK|verify successful/i.test(verified.stdout+'\n'+verified.stderr))throw Error('CSR_SIGNATURE_INVALID');
  const subject=await run(['req','-inform','DER','-in','device.csr.der','-subject','-noout','-nameopt','RFC2253']);
  if(!new RegExp('(?:^|[= ,])CN='+request.enrollmentNonce+'(?:$|[,\r\n])').test(subject.stdout.trim()))throw Error('CSR_NONCE_MISMATCH');
  const pub=await run(['req','-inform','DER','-in','device.csr.der','-pubkey','-noout']);const key=createPublicKey(pub.stdout),jwk=key.export({format:'jwk'});
  if(jwk.kty!=='EC'||jwk.crv!=='P-256')throw Error('DEVICE_P256_REQUIRED');
  const point=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]);
  if(point.length!==65||digest(point)!==request.publicKeyX963SHA256)throw Error('DEVICE_PUBLIC_KEY_MISMATCH');
  // CSR proves key possession, NOT Secure Enclave attestation. Native checks hardware key;
  // owner must match this public fingerprint/nonce/member to the physical phone out-of-band.
  await exclusive(join(dir,'ca.cnf'),'[req]\ndistinguished_name=dn\nx509_extensions=ca\nprompt=no\n[dn]\nCN=SoulGolf Synthetic Device CA\n[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n');
  await run(['ecparam','-name','prime256v1','-genkey','-noout','-out','ca.key']);await chmod(join(dir,'ca.key'),0o600);
  await run(['req','-new','-x509','-key','ca.key','-out','ca.crt','-days',String(certificateDays),'-config','ca.cnf','-sha256']);
  await run(['ecparam','-name','prime256v1','-genkey','-noout','-out','server.key']);await chmod(join(dir,'server.key'),0o600);
  await run(['req','-new','-key','server.key','-out','server.csr','-subj','/CN='+host]);
  await exclusive(join(dir,'server.ext'),'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:'+host+'\n');
  await exclusive(join(dir,'client.ext'),'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\n');
  await run(['x509','-req','-in','server.csr','-CA','ca.crt','-CAkey','ca.key','-set_serial','0x'+randomBytes(16).toString('hex'),'-out','server.crt','-days',String(certificateDays),'-sha256','-extfile','server.ext']);
  await run(['req','-inform','DER','-in','device.csr.der','-out','device.csr.pem']);
  await run(['x509','-req','-in','device.csr.pem','-CA','ca.crt','-CAkey','ca.key','-set_serial','0x'+randomBytes(16).toString('hex'),'-out','client.crt','-days',String(certificateDays),'-sha256','-extfile','client.ext']);
  for(const n of ['ca.crt','server.crt','client.crt','server.csr','device.csr.pem'])await chmod(join(dir,n),0o600);
  const ca=new X509Certificate(await readFile(join(dir,'ca.crt'))),server=new X509Certificate(await readFile(join(dir,'server.crt'))),client=new X509Certificate(await readFile(join(dir,'client.crt')));
  if(!client.verify(ca.publicKey)||!server.verify(ca.publicKey)||!client.publicKey.equals(key)||!server.checkIP(host))throw Error('CERTIFICATE_BINDING_FAILED');
  return {ca,server,client};
}
export async function issueSyntheticDevice({dir,request,host,now=Date.now()}){
  const {ca,server,client}=await prepareDeviceCertificateMaterial({dir,request,host,now,certificateDays:1});
  const end=now+20*60*1000,f=syntheticGPS(),selection={sourceLayoutIndex:0,sourceLayoutId:null,holeId:101,holeNumber:1},grantId='SYNTHETIC-'+request.enrollmentNonce;
  const binding={memberScope:request.memberScope,installationScope:request.installationScope,grantScope:grantId};
  const review={sourceClass:'SCHEMA_FIXTURE',publicId:'SYNTHETIC-OTTERKILL',selection,binding,fetchedAt:now,displayUntil:end,licenseUntil:end,grantUntil:end,hostUntil:end,revision:1,foreground:true,revoked:false,developmentOwnerAllowed:true,attribution:'Fictional synthetic enrollment test; not STRACKA course data',coordinateReview:{fieldOrder:'named-latitude-longitude',crs:'provider-geographic-unconfirmed',evidenceRef:'SYNTHETIC-COORDINATES',bounds:f.scope.bounds,boundsEvidenceRef:'SYNTHETIC-BOUNDS'},evidence:{license:'SYNTHETIC-NO-LICENSED-DATA',coordinates:'SYNTHETIC-COORDINATES',selection:'SYNTHETIC-SELECTION',reviewer:'SYNTHETIC-OWNER'}};
  const profile={origin:'https://'+host+':8449',developmentProjectRef:'rhkaerduobytsmezllpe',enrollmentExpiresAt:end,caDERBase64:ca.raw.toString('base64'),serverCertificateSHA256:digest(server.raw),clientCertificateSHA256:digest(client.raw),review};
  const response={schemaVersion:'soulgolf.gps.provisioning.v1',enrollment:{memberScope:request.memberScope,installationScope:request.installationScope,enrollmentNonce:request.enrollmentNonce,publicKeyX963SHA256:request.publicKeyX963SHA256},clientCertificateDERBase64:client.raw.toString('base64'),serverCertificateDERBase64:server.raw.toString('base64'),profile,createdAt:now,expiresAt:end};
  const grant={ownerApproved:true,maximumRequests:1,maximumCredits:3,publicId:'SYNTHETIC-OTTERKILL',endpoint:SYNTHETIC_GPS,grantId,accountPriceCredits:3,priceSource:'owner-current-account-specific-confirmation',priceConfirmedAt:now,approvedAt:now,expiresAt:end,displayUntil:end,selection,memberScope:request.memberScope,installationScope:request.installationScope,clientCertificateSHA256:profile.clientCertificateSHA256,serverPersistence:false,devicePersistence:false,noAITransfer:true};
  for(const name of ['licenseDisplayEvidence','licenseForwardingEvidence','adapterReadyEvidence','nativeDecodeParityEvidence','transportReviewEvidence','selectionReviewEvidence','coordinateReviewEvidence'])grant[name]='SYNTHETIC-NO-LICENSED-DATA';
  await json(join(dir,'device-provisioning.json'),response);await json(join(dir,'synthetic-server.json'),{schemaVersion:'soulgolf.synthetic-server.v1',listenHost:host,listenPort:8449,tls:{key:join(dir,'server.key'),cert:join(dir,'server.crt'),ca:join(dir,'ca.crt')},grant});
  await json(join(dir,'issuance-result.json'),{scope:'SYNTHETIC-ONLY',createdAt:now,expiresAt:end,caSHA256:digest(ca.raw),clientPublicKeySHA256:request.publicKeyX963SHA256,phonePrivateKeyGeneratedOrExported:false,licensedPayload:false});
  return {packagePath:join(dir,'device-provisioning.json'),serverConfigPath:join(dir,'synthetic-server.json'),caSHA256:digest(ca.raw),expiresAt:end};
}
async function main(){const [action,requestFlag,path,hostFlag,host,...extra]=process.argv.slice(2);if(action!=='--issue'||requestFlag!=='--request'||!path||hostFlag!=='--host'||!host||extra.length||!process.stdin.isTTY)throw Error('OWNER_ISSUANCE_USAGE');const request=JSON.parse((await privateRead(path)).toString('utf8'));console.log(JSON.stringify(await issueSyntheticDevice({dir:enrollmentDirectory,request,host}),null,2));}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Synthetic issuance stopped. Check phone public CSR/nonce/fingerprint, private request mode and existing issuance seal. No phone private key generated; no live API. Sensitive errors withheld.');process.exitCode=1;});
