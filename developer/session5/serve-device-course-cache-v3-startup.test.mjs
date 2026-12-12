import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createDeviceCachePermission,signDeviceCachePermission} from './course-device-cache-authority.mjs';
import {prepareDeviceCacheCourseSlots,validateWatchDirectV3OnlyMode} from './serve-device-course-cache-access.mjs';

test('V3-only course startup validates signed permission and never reads legacy local account state',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'session5-v3-only-course-startup-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const run=args=>execFileSync('/usr/bin/openssl',args,{cwd:dir,stdio:'ignore'});
 run(['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','ca.key','-out','ca.crt','-days','1','-subj','/CN=SESSION5-V3-ONLY-STARTUP']);
 const ca=new (await import('node:crypto')).X509Certificate(await readFile(join(dir,'ca.crt'))),key=await readFile(join(dir,'ca.key')),now=Date.now();
 const permission=signDeviceCachePermission(createDeviceCachePermission({publicId:'2XS4FGGP',memberScope:'SYNTHETIC-MEMBER',installationScope:'SYNTHETIC-INSTALL',
   acquisitionPolicySHA256:'a'.repeat(64),associationSourceSHA256:'b'.repeat(64),nativeIntegrationCommit:'c'.repeat(40),issuedAt:now-1000,
   requestNotBefore:now-1000,requestNotAfter:now+600000}),key);key.fill(0);
 const reads=[];const config={watchDirectV3Only:true,courses:[{publicId:'2XS4FGGP',permissionPath:'/synthetic/signed-permission.json'}]};
 const slots=await prepareDeviceCacheCourseSlots(config,{ca,profile:{memberScope:'SYNTHETIC-MEMBER',installationScope:'SYNTHETIC-INSTALL',clientCertificateSHA256:'d'.repeat(64)},now,
   readPrivate:async path=>{reads.push(path);if(path==='/synthetic/signed-permission.json')return Buffer.from(JSON.stringify(permission));throw Error('unexpected local status file access');}});
 assert.equal(slots.size,1);assert.equal(typeof slots.get('2XS4FGGP').signedPermission.signatureBase64,'string');
 assert.deepEqual(reads,['/synthetic/signed-permission.json']);
});

test('legacy local status bypass is only available in isolated V3-only mode and never authorizes listener start',()=>{
 assert.equal(validateWatchDirectV3OnlyMode({}),false);
 assert.equal(validateWatchDirectV3OnlyMode({watchDirectV3Only:true,scorecardWatchDirectV3:{enabled:false,ownerApproved:false}}),true);
 assert.throws(()=>validateWatchDirectV3OnlyMode({watchDirectV3Only:true,scorecardWatchV2:{enabled:true}}),/WATCH_V3_ONLY_LEGACY_ISSUER_MUST_BE_DISABLED/);
 assert.throws(()=>validateWatchDirectV3OnlyMode({watchDirectV3Only:true,scorecardWatchDirectV3:{enabled:false,ownerApproved:false}},{forServe:true}),/WATCH_V3_ONLY_LISTENER_ACTIVATION_REQUIRED/);
 assert.equal(validateWatchDirectV3OnlyMode({watchDirectV3Only:true,scorecardWatchDirectV3:{enabled:true,ownerApproved:true}},{forServe:true}),true);
});

test('first-course slot may start without a stale permission file when runtime issuance is explicit',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'session5-dynamic-course-slot-'));try{
  const run=args=>execFileSync('/usr/bin/openssl',args,{cwd:dir,stdio:'ignore'});
  run(['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','ca.key','-out','ca.crt','-days','1','-subj','/CN=SESSION5-DYNAMIC-SLOT']);
  const ca=new (await import('node:crypto')).X509Certificate(await readFile(join(dir,'ca.crt'))),now=Date.now(),reads=[];
  const publicId='COURSE-UNRELATED-91';
  const state={schemaVersion:'soulgolf.course-cache-account-state.v1',publicId,memberScope:'SYNTHETIC-MEMBER',installationScope:'SYNTHETIC-INSTALL',reviewedAt:now-1,validUntil:now+60000,sequence:1,providerUpdateSequence:0,subscriptionActive:true,accountActive:true,memberActive:true,evidenceRef:'SYNTHETIC-ACCOUNT'};
  const slots=await prepareDeviceCacheCourseSlots({courses:[{publicId,dynamicInitialPermission:true,accountStatePath:'/synthetic/account.json'}]},
   {ca,profile:{memberScope:'SYNTHETIC-MEMBER',installationScope:'SYNTHETIC-INSTALL',clientCertificateSHA256:'d'.repeat(64)},now,
    readPrivate:async path=>{reads.push(path);if(path==='/synthetic/account.json')return Buffer.from(JSON.stringify(state));throw Error('stale permission file must not be read');}});
  assert.equal(slots.size,1);assert.equal(slots.get(publicId).signedPermission,undefined);assert.equal(slots.get(publicId).dynamicInitialPermission,true);assert.deepEqual(reads,['/synthetic/account.json']);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('dynamic enrollment can start with no course allowlist; registration is request driven',async()=>{
 const slots=await prepareDeviceCacheCourseSlots({courses:[]},{ca:{raw:Buffer.alloc(0)},profile:null,dynamicEnrollment:true});
 assert.equal(slots.size,0);
});

test('default listener still requires the legacy account-state path',async()=>{
 assert.equal(validateWatchDirectV3OnlyMode({}),false); // documents the default mode remains unchanged
 const config={courses:[{publicId:'2XS4FGGP',permissionPath:'/permission.json'}]};
 await assert.rejects(prepareDeviceCacheCourseSlots(config,{ca:{raw:Buffer.alloc(0)},profile:{},readPrivate:async()=>{throw Error('must not read without a valid course config');}}),/CACHE_ACCESS_COURSE_METADATA_REQUIRED/);
});
