import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {X509Certificate} from 'node:crypto';
import {signedMetadata} from '../session5/development-enrollment-v2.mjs';
import {createPinnedExistingProfileVerifier} from './profile-endpoint-migration-runtime.mjs';

async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'soulgolf-profile-verifier-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',join(dir,'ca.key')],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',join(dir,'ca.key'),'-out',join(dir,'ca.crt'),'-days','2','-sha256','-subj','/CN=SESSION5-SYNTHETIC-ENROLLMENT-CA'],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',join(dir,'other.key')],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',join(dir,'other.key'),'-out',join(dir,'other.crt'),'-days','2','-sha256','-subj','/CN=SESSION5-SYNTHETIC-OTHER-CA'],{stdio:'ignore'});
 const ca=new X509Certificate(await readFile(join(dir,'ca.crt'))),other=new X509Certificate(await readFile(join(dir,'other.crt')));
 const key=await readFile(join(dir,'ca.key'));
 const profile={schemaVersion:'soulgolf.gps.enrollment.v2',enrollmentId:'SYNTHETIC-ENROLLMENT',memberScope:'SYNTHETIC-MEMBER',
  installationScope:'SYNTHETIC-PHONE',enrollmentExpiresAt:Date.now()+60000,caDERBase64:ca.raw.toString('base64')};
 return{ca,other,key,profile};
}

test('pinned profile verifier accepts a valid synthetic signed profile',async t=>{
 const f=await fixture(t),verify=createPinnedExistingProfileVerifier(f.ca.raw);
 assert.deepEqual(verify(signedMetadata(f.profile,f.key)),f.profile);
});

test('pinned profile verifier distinguishes malformed envelope from invalid signature',async t=>{
 const f=await fixture(t),verify=createPinnedExistingProfileVerifier(f.ca.raw),valid=signedMetadata(f.profile,f.key);
 assert.throws(()=>verify({...valid,algorithm:'unknown'}),e=>e.message==='PROFILE_ENVELOPE_FORMAT_INVALID'&&e.status===403);
 assert.throws(()=>verify({...valid,signatureBase64:Buffer.alloc(72,7).toString('base64')}),
  e=>e.message==='PROFILE_ENVELOPE_SIGNATURE_INVALID'&&e.status===403);
});

test('pinned profile verifier rejects malformed CA but repairs a signed stale embedded CA to the independent pin',async t=>{
 const f=await fixture(t),verify=createPinnedExistingProfileVerifier(f.ca.raw);
 const malformed=signedMetadata({...f.profile,caDERBase64:'%%%'},f.key);
 const mismatched=signedMetadata({...f.profile,caDERBase64:f.other.raw.toString('base64')},f.key);
 assert.throws(()=>verify(malformed),e=>e.message==='PROFILE_EMBEDDED_CA_MALFORMED'&&e.status===403);
 const repaired=verify(mismatched);
 assert.equal(repaired.caDERBase64,f.ca.raw.toString('base64'));
 assert.equal(repaired.memberScope,f.profile.memberScope);
 assert.equal(repaired.installationScope,f.profile.installationScope);
 assert.equal(repaired.enrollmentId,f.profile.enrollmentId);
 assert.equal(repaired.enrollmentExpiresAt,f.profile.enrollmentExpiresAt);
});

test('unexpected verifier implementation errors return a fixed server failure code',async t=>{
 const f=await fixture(t),verify=createPinnedExistingProfileVerifier(f.ca.raw,{verify(){throw Error('sensitive internal exception');}});
 assert.throws(()=>verify({}),e=>e.message==='PROFILE_ENVELOPE_VERIFIER_FAILURE'&&e.status===503);
});
