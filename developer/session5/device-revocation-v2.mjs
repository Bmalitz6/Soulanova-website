// Independent owner-private authority. Immutable records/confirmations/revocations.
import {mkdir,lstat,open,readFile} from 'node:fs/promises';
import {join} from 'node:path';
const id=x=>typeof x==='string'&&/^DEV-[a-f0-9]{64}$/.test(x);
const fp=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function directory(path){await mkdir(path,{recursive:true,mode:0o700});const s=await lstat(path);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077))throw Error('PRIVATE_AUTHORITY_REQUIRED');}
async function write(path,value){const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify(value)+'\n');await f.sync();}finally{await f.close();}}
async function json(path){const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)||s.size>8192)throw Error('PRIVATE_AUTHORITY_RECORD_REQUIRED');return JSON.parse(await readFile(path,'utf8'));}
async function exists(path){try{await lstat(path);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
export async function registerPendingEnrollment(root,record){
  if(record?.schemaVersion!=='soulgolf.gps.enrollment-record.v2'||record.state!=='pending-owner-confirmation'||!id(record.enrollmentId)||!fp(record.clientCertificateSHA256)||!fp(record.publicKeyX963SHA256)||!record.memberScope||!record.installationScope||!Number.isSafeInteger(record.issuedAt)||!Number.isSafeInteger(record.expiresAt)||record.expiresAt<=record.issuedAt)throw Error('ENROLLMENT_RECORD_INVALID');
  await directory(root);if(await exists(join(root,record.enrollmentId+'.revoked.json'))||await exists(join(root,'key-'+record.publicKeyX963SHA256+'.revoked.json')))throw Error('DEVICE_IDENTITY_REVOKED');
  const identity={enrollmentId:record.enrollmentId,memberScope:record.memberScope,installationScope:record.installationScope,publicKeyX963SHA256:record.publicKeyX963SHA256};
  try{await write(join(root,record.enrollmentId+'.identity.json'),identity);}catch(e){if(e.code!=='EEXIST')throw e;const prior=await json(join(root,record.enrollmentId+'.identity.json'));if(Object.keys(identity).some(k=>identity[k]!==prior[k]))throw Error('IDENTITY_BINDING_CHANGED');}
  const dir=join(root,record.enrollmentId);await directory(dir);await write(join(dir,record.clientCertificateSHA256+'.pending.json'),record);
}
export async function confirmEnrollmentAfterOwnerReview(root,{enrollmentId,clientCertificateSHA256,ownerConfirmed,evidenceRef,now=Date.now()}){
  if(!id(enrollmentId)||!fp(clientCertificateSHA256)||ownerConfirmed!==true||typeof evidenceRef!=='string'||!evidenceRef.trim())throw Error('EXPLICIT_OWNER_CONFIRMATION_REQUIRED');
  if(await exists(join(root,enrollmentId+'.revoked.json')))throw Error('DEVICE_IDENTITY_REVOKED');
  const dir=join(root,enrollmentId),record=await json(join(dir,clientCertificateSHA256+'.pending.json'));
  if(await exists(join(root,'key-'+record.publicKeyX963SHA256+'.revoked.json')))throw Error('DEVICE_KEY_REVOKED');
  if(record.enrollmentId!==enrollmentId||record.clientCertificateSHA256!==clientCertificateSHA256||now<record.issuedAt||now>=record.expiresAt)throw Error('ENROLLMENT_EXPIRED_OR_MISMATCHED');
  await write(join(dir,clientCertificateSHA256+'.confirmed.json'),{ownerConfirmed:true,evidenceRef,confirmedAt:now,expiresAt:record.expiresAt});
}
export async function revokeDeviceEnrollment(root,{enrollmentId,ownerConfirmed,evidenceRef,now=Date.now()}){
  if(!id(enrollmentId)||ownerConfirmed!==true||typeof evidenceRef!=='string'||!evidenceRef.trim())throw Error('EXPLICIT_REVOCATION_REQUIRED');
  await directory(root);
  if(await exists(join(root,enrollmentId+'.identity.json'))){const identity=await json(join(root,enrollmentId+'.identity.json'));if(!fp(identity.publicKeyX963SHA256))throw Error('IDENTITY_RECORD_INVALID');const marker=join(root,'key-'+identity.publicKeyX963SHA256+'.revoked.json');if(!await exists(marker))await write(marker,{schemaVersion:1,publicKeyX963SHA256:identity.publicKeyX963SHA256,revoked:true,at:now,evidenceRef});}
  await write(join(root,enrollmentId+'.revoked.json'),{schemaVersion:1,enrollmentId,revoked:true,at:now,evidenceRef});
}
export async function deviceEnrollmentCurrent(root,grant,now=Date.now()){
  try{
    if(!id(grant?.enrollmentId)||!fp(grant?.clientCertificateSHA256))return false;
    if(await exists(join(root,grant.enrollmentId+'.revoked.json')))return false;
    const dir=join(root,grant.enrollmentId),record=await json(join(dir,grant.clientCertificateSHA256+'.pending.json')),confirmation=await json(join(dir,grant.clientCertificateSHA256+'.confirmed.json'));
    if(!fp(record.publicKeyX963SHA256)||await exists(join(root,'key-'+record.publicKeyX963SHA256+'.revoked.json')))return false;
    return record.schemaVersion==='soulgolf.gps.enrollment-record.v2'&&record.state==='pending-owner-confirmation'&&Number.isSafeInteger(record.issuedAt)&&Number.isSafeInteger(record.expiresAt)&&record.enrollmentId===grant.enrollmentId&&record.clientCertificateSHA256===grant.clientCertificateSHA256&&record.memberScope===grant.memberScope&&record.installationScope===grant.installationScope&&confirmation.ownerConfirmed===true&&confirmation.expiresAt===record.expiresAt&&now>=record.issuedAt&&now>=confirmation.confirmedAt&&now<record.expiresAt;
  }catch{return false;}
}
