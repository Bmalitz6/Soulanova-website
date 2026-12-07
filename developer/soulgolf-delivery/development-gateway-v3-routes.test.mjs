import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createDevelopmentGateway,prepareDevelopmentMemberGolfStartup} from './development-gateway.mjs';
import {createDevelopmentTLSMetadataTrust,prepareOptionalWatchV3Handlers} from './development-gateway.mjs';
import {verifySignedMetadata} from '../session5/development-enrollment-v2.mjs';
import {DEVICE_PROFILE_RENEWAL_V3_PATH} from '../session5/device-profile-renewal-v3.mjs';
import {WATCH_DIRECT_V3_HOSTED_PATH} from '../session5/scorecard-watch-direct-v3-hosted.mjs';
import {MEMBER_COURSE_PATHS} from './member-course-routes.mjs';
import {ENDPOINT_PROFILE_MIGRATION_PATH} from '../session5/device-profile-endpoint-migration-v1.mjs';
import {DEVICE_ENROLLMENT_V3_PATH} from '../session5/device-enrollment-v3.mjs';
import {prepareIndependentEndpointProfileMigration} from './profile-endpoint-migration-runtime.mjs';
import {FAIRWAYMAPPER_HOLE_ONE_PATH} from './fairwaymapper-hole-one.mjs';

const fixture=JSON.parse(await readFile(new URL('./synthetic-course.json',import.meta.url),'utf8'));
function req(path,method='POST'){const r=Readable.from([]);r.method=method;r.url=path;r.headers={};r.socket={encrypted:true};return r;}
function res(){return{headersSent:false,writeHead(code,h={}){this.statusCode=code;this.headers=h;this.headersSent=true;},end(body=''){this.body=String(body);this.writableEnded=true;}};}
function gateway(handlers={},memberGolfRuntime=null){return createDevelopmentGateway({mode:'synthetic-connection-only',liveProviderDeliveryEnabled:false,ownerId:'SYNTHETIC-OWNER',pairingCodeHash:'a'.repeat(64),pairingUntil:Date.now()+60_000,directory:'/tmp/soulgolf-renewal-test',developmentMemberGolfRuntime:memberGolfRuntime},
 {fixture,verifyMember:async()=>null,...handlers});}

test('stable startup keeps routes mounted when handler configuration is absent',async()=>{
 const missing=await prepareDevelopmentMemberGolfStartup({});
 assert.equal(missing.runtime.schemaVersion,'soulgolf.development-member-golf-service.v3');
 assert.equal(missing.runtime.serviceAvailable,true);
 assert.equal(typeof missing.handlers.courseOnceHandler,'function');
 const runtime={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:false,
  routes:{courseOnce:false,courseStatus:false,cacheAccess:false,directWatchV3:false}};
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/runtime.json'},
  {readConfig:async path=>{assert.equal(path,'/runtime.json');return JSON.stringify(runtime);}});
 assert.equal(result.runtime.schemaVersion,'soulgolf.development-member-golf-service.v3');
 assert.equal(result.runtime.serviceAvailable,true);
 for(const name of ['courseOnceHandler','courseStatusHandler','cacheAccessHandler','scorecardWatchV3Handler'])assert.equal(typeof result.handlers[name],'function');
});

test('disabled or malformed Watch V3 config never initializes V3 telemetry as a V2 startup dependency',async()=>{
 let prepareCalls=0;
 for(const value of [
  {schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:false,ownerApproved:false},
  {schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:true,ownerApproved:false},
  {schemaVersion:'wrong',environment:'development',enabled:true,ownerApproved:true},
 ]){
  const result=await prepareOptionalWatchV3Handlers('/runtime/watch-v3.json',{readConfig:async()=>JSON.stringify(value),prepare:async()=>{prepareCalls++;throw Error('V3 telemetry must not initialize');}});
  assert.deepEqual(result,{});
 }
 assert.equal(await prepareOptionalWatchV3Handlers(undefined,{readConfig:async()=>{throw Error('no descriptor');}}).then(x=>Object.keys(x).length),0);
 assert.equal(prepareCalls,0);
 const active={schemaVersion:'soulgolf.stable-watch-v3-runtime.v1',environment:'development',enabled:true,ownerApproved:true};
 const handler=()=>{};
 assert.deepEqual(await prepareOptionalWatchV3Handlers('/runtime/watch-v3.json',{readConfig:async()=>JSON.stringify(active),prepare:async config=>{prepareCalls++;assert.deepEqual(config,active);return{scorecardWatchV3Handler:handler};}}),{scorecardWatchV3Handler:handler});
 assert.equal(prepareCalls,1);
});

test('V2 receipt signing is bound to the current matching Development TLS leaf key',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'soulgolf-development-tls-trust-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out','tls.key'],{cwd:dir,stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-x509','-key','tls.key','-out','tls.crt','-days','1','-sha256','-subj','/CN=golf-dev.soulanova.com','-addext','subjectAltName=DNS:golf-dev.soulanova.com'],{cwd:dir,stdio:'ignore'});
 const cert=await readFile(join(dir,'tls.crt')),key=await readFile(join(dir,'tls.key'));
 const trust=createDevelopmentTLSMetadataTrust(cert,key);
 const payload={schemaVersion:'soulgolf.member-course-discovery.v2',environment:'development',memberId:'123e4567-e89b-42d3-a456-426614174000',publicId:'PROVIDER:COURSE-204',expiresAt:Date.now()+60_000};
 const signed=trust.signMetadata(payload);
 assert.deepEqual(verifySignedMetadata(signed,trust.certificateDER),payload);
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out','other.key'],{cwd:dir,stdio:'ignore'});
 await assert.rejects(async()=>createDevelopmentTLSMetadataTrust(cert,await readFile(join(dir,'other.key'))),/DEVELOPMENT_TLS_METADATA_TRUST_INVALID/);
});

test('enrollment endpoint migration prepares independently when course-acquisition runtime is absent',async()=>{
 const handler=()=>{};let calls=0;const wrapped=[];const telemetry={wrapNode:(route,value)=>{wrapped.push(route);return value;}};
 const result=await prepareDevelopmentMemberGolfStartup({profileMigrationOnly:true}, {
  telemetry,prepareIndependentProfileMigration:async config=>{calls++;assert.equal(config.profileMigrationOnly,true);return{handler,clientCA:'SYNTHETIC-ENROLLMENT-CA'};}
 });
 assert.equal(calls,1);
 assert.equal(result.runtime.schemaVersion,'soulgolf.development-member-golf-service.v3');
 assert.equal(result.handlers.profileEndpointMigrationHandler,handler);
 assert.deepEqual(wrapped,['profile_endpoint_migration']);
 // Course paths stay mounted; their own missing runtime returns 503.
 assert.equal(typeof result.handlers.courseOnceHandler,'function');
});

test('first-time enrollment handler is prepared independently and only when a trusted Development runtime supplies it',async()=>{
 const handler=()=>{};let calls=0;
 const result=await prepareDevelopmentMemberGolfStartup({enrollmentOnly:true},{
  verifyMember:async()=>null,prepareDeviceEnrollmentV3:async(config,context)=>{calls++;assert.equal(config.enrollmentOnly,true);assert.equal(typeof context.verifyMember,'function');return{handler};}
 });
 assert.equal(calls,1);assert.equal(result.handlers.deviceEnrollmentV3Handler,handler);
 const absent=await prepareDevelopmentMemberGolfStartup({});assert.equal(absent.handlers.deviceEnrollmentV3Handler,undefined);
});

test('CLI profile migration composition remains absent when no protected descriptor is configured',async()=>{
 assert.equal(await prepareIndependentEndpointProfileMigration({},{}),null);
 let secretReads=0,storeLoads=0;
 const config={profileEndpointMigrationRuntimeConfigFile:'/protected/profile-migration.json'};
 const descriptor={schemaVersion:'soulgolf.endpoint-profile-migration-runtime.v1',environment:'development',enabled:false,ownerApproved:false,
  credentialsFile:null,enrollmentCACertificateFile:null,enrollmentCAPrivateKeyFile:null,
  enrollmentCASHA256:'82fa8b1d49949f0c07898f8bef6096232b4bf0cc67a4e94b74b116390f3d768b',stableServerCertificateSHA256:null};
 const result=await prepareIndependentEndpointProfileMigration(config,{verifyMember:()=>{},tlsLeafCertificateDER:Buffer.from('unused'),
  readPrivate:async path=>{if(path===config.profileEndpointMigrationRuntimeConfigFile)return JSON.stringify(descriptor);secretReads++;throw Error('unexpected secret read');},
  loadStoreModule:async()=>{storeLoads++;throw Error('unexpected store load');}});
 assert.equal(result,null);assert.equal(secretReads,0);assert.equal(storeLoads,0);
});

test('profile migration startup rejects mismatched enable/owner flags before loading credentials',async()=>{
 const config={profileEndpointMigrationRuntimeConfigFile:'/protected/profile-migration.json'};
 const descriptor={schemaVersion:'soulgolf.endpoint-profile-migration-runtime.v1',environment:'development',enabled:true,ownerApproved:false,
  credentialsFile:'/protected/credentials.json',enrollmentCACertificateFile:'/protected/ca.crt',enrollmentCAPrivateKeyFile:'/protected/ca.key',
  enrollmentCASHA256:'82fa8b1d49949f0c07898f8bef6096232b4bf0cc67a4e94b74b116390f3d768b',stableServerCertificateSHA256:'a'.repeat(64)};
 let reads=0;
 await assert.rejects(()=>prepareIndependentEndpointProfileMigration(config,{verifyMember:()=>{},tlsLeafCertificateDER:Buffer.from('unused'),
  readPrivate:async path=>{reads++;if(path===config.profileEndpointMigrationRuntimeConfigFile)return JSON.stringify(descriptor);throw Error('secret read not expected');}}),/ROUTE_APPROVAL_PAIR_REQUIRED/);
 assert.equal(reads,1);
});

test('stable startup injects exact prepared handlers only when all protected inputs agree',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:true,
  routes:{courseOnce:true,courseStatus:true,cacheAccess:true,directWatchV3:false}};
 const courseConfig={transportMode:'stable-development-gateway',stableOrigin:'https://golf-dev.soulanova.com',serviceOrigin:'https://golf-dev.soulanova.com',
  stableServerCertificateFile:'/protected/server.pem',developmentMemberGolfRuntime:runtime};
 const inputs={'/protected/runtime.json':JSON.stringify(runtime),'/protected/course.json':JSON.stringify(courseConfig)};
 const tlsLeafCertificateDER=Buffer.from('SYNTHETIC-TLS-CERTIFICATE'),tlsLeafPrivateKey=Buffer.from('SYNTHETIC-TLS-PRIVATE-KEY');
 let prepared=0;
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/protected/runtime.json',
  completeCourseRuntimeConfigFile:'/protected/course.json',tlsCertificateFile:'/protected/server.pem'},
  {readConfig:async path=>inputs[path],tlsLeafCertificateDER,tlsLeafPrivateKey,prepareHandlers:async(c,signing)=>{prepared++;assert.deepEqual(c,courseConfig);assert.deepEqual(signing,{tlsLeafCertificateDER,tlsLeafPrivateKey});return{
    clientCA:'-----BEGIN CERTIFICATE-----\nsynthetic\n-----END CERTIFICATE-----',
    courseOnceHandler:()=>{},courseStatusHandler:()=>{},cacheAccessHandler:()=>{}};}});
 assert.equal(prepared,1);assert.equal(result.runtime.schemaVersion,'soulgolf.development-member-golf-service.v3');assert.equal(result.handlers.courseOnceHandler instanceof Function,true);
 assert.equal(result.handlers.cacheAccessHandler instanceof Function,true);assert.equal(result.scorecardWatchV3Handler,undefined);
 assert.match(result.clientCA,/BEGIN CERTIFICATE/);
 for(const mutate of [c=>c.stableOrigin='https://other.invalid',c=>c.stableServerCertificateFile='/other/cert.pem']){
  const changed=structuredClone(courseConfig);mutate(changed);inputs['/protected/course.json']=JSON.stringify(changed);
  const isolated=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/protected/runtime.json',completeCourseRuntimeConfigFile:'/protected/course.json',tlsCertificateFile:'/protected/server.pem'},
   {readConfig:async path=>inputs[path],prepareHandlers:async()=>{throw Error('must-not-prepare')}});
  assert.equal(isolated.runtime.serviceAvailable,true);
  assert.equal(typeof isolated.handlers.courseOnceHandler,'function');
 }
});

test('stable startup wires the request-scoped Session 4 resolver and configured public key into acquisition',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:true,
  routes:{courseOnce:true,courseStatus:true,cacheAccess:true,directWatchV3:false}};
 const courseConfig={transportMode:'stable-development-gateway',stableOrigin:'https://golf-dev.soulanova.com',serviceOrigin:'https://golf-dev.soulanova.com',
  stableServerCertificateFile:'/protected/server.pem',developmentMemberGolfRuntime:runtime};
 const inputs={'/protected/runtime.json':JSON.stringify(runtime),'/protected/course.json':JSON.stringify(courseConfig)},resolver=async()=>null;
 const publicKey='sb_publishable_SYNTHETIC_RUNTIME_KEY';
 let captured;
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/protected/runtime.json',
  completeCourseRuntimeConfigFile:'/protected/course.json',tlsCertificateFile:'/protected/server.pem',developmentPublishableKey:publicKey},
  {readConfig:async path=>inputs[path],tlsLeafCertificateDER:Buffer.from('SYNTHETIC-TLS-CERTIFICATE'),tlsLeafPrivateKey:Buffer.from('SYNTHETIC-TLS-PRIVATE-KEY'),
   resolveActiveEnrollment:resolver,prepareDeviceEnrollmentV3:null,
   prepareHandlers:async(_config,context)=>{captured=context;return{courseOnceHandler:()=>{},courseStatusHandler:()=>{},cacheAccessHandler:()=>{},clientCA:'SYNTHETIC-CA'};}});
 assert.equal(captured.resolveActiveEnrollment,resolver);assert.equal(await captured.loadPublicKey(),publicKey);assert.equal(result.resolveActiveEnrollment,resolver);
});

test('startup wires authenticated discovery with the same authoritative member verifier and entitlement resolver',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-service.v3',environment:'development',serviceAvailable:true};
 const discoveryHandler=(request,response)=>{response.writeHead(200);response.end('discovery-ready');};
 const memberVerifier=async()=>({id:'123e4567-e89b-42d3-a456-426614174000'}),entitlement=async()=>({active:true});
 let received;
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/runtime/member.json'}, {
  readConfig:async()=>JSON.stringify(runtime),verifyMember:memberVerifier,
  prepareDeviceEnrollmentV3:async()=>({handler:()=>{},resolveMemberEntitlement:entitlement}),
  prepareMemberCourseDiscoveryV2:async(_config,context)=>{received=context;return{ready:true,handler:discoveryHandler};}
 });
 assert.ok(received,JSON.stringify({ready:result.handlerReadiness,discovery:result.handlers.memberCourseDiscoveryV2Handler?.toString()}));
 assert.equal(received.verifyMember,memberVerifier);assert.equal(received.resolveEntitlement,entitlement);
 assert.equal(result.handlerReadiness.memberCourseDiscoveryV2,true);
 const g=gateway({memberCourseDiscoveryV2Handler:result.handlers.memberCourseDiscoveryV2Handler},result.runtime),out=res();
 await g(req(MEMBER_COURSE_PATHS.memberCourseDiscoveryV2),out);assert.equal(out.statusCode,200);assert.equal(out.body,'discovery-ready');
});

test('candidate cache handler mounts independently of stale course descriptor and keeps acquisition fail-closed',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-service.v3',environment:'development',serviceAvailable:true};
 const candidateConfig={schemaVersion:'SYNTHETIC-CANDIDATE-CACHE'};let resolverSeen,receiptVerifierSeen;
 const resolver=async()=>null,cache=async(_request,response)=>{response.writeHead(401);response.end('denied');};
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/protected/member-golf.json',
  candidateServiceCacheAccessConfigFile:'/protected/cache-candidate.json'},
  {readConfig:async path=>path==='/protected/member-golf.json'?JSON.stringify(runtime):JSON.stringify(candidateConfig),
   resolveActiveEnrollment:resolver,prepareDeviceEnrollmentV3:null,
   prepareCandidateCache:async(config,options)=>{assert.deepEqual(config,candidateConfig);resolverSeen=options.resolveActiveEnrollment;
    receiptVerifierSeen=options.verifyHostedReceipt;assert.equal(typeof receiptVerifierSeen,'function');
    // The protected JSON reader returns text. Binary X.509/PKCS#8 artifacts
    // must use candidate-service-cache-access's privateRead default instead.
    assert.equal(options.readPrivateFile,undefined);return{handlerPrepared:true,handler:cache,runtime:{ca:{raw:null}}};}});
 assert.equal(resolverSeen,resolver);assert.equal(result.handlers.cacheAccessHandler,cache);
 assert.equal(typeof result.handlers.courseOnceHandler,'function');
 const g=gateway({...result.handlers},result.runtime),cacheResponse=res();
 await g(req(MEMBER_COURSE_PATHS.cacheAccess),cacheResponse);assert.equal(cacheResponse.statusCode,401);
 const acquisitionResponse=res();await g(req(MEMBER_COURSE_PATHS.courseOnce),acquisitionResponse);
 assert.equal(acquisitionResponse.statusCode,503);
});

test('Build cache permission registry is prepared before acquisition and its digest registrar is shared',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-service.v3',environment:'development',serviceAvailable:true};
 const course={transportMode:'stable-development-gateway',stableOrigin:'https://golf-dev.soulanova.com',serviceOrigin:'https://golf-dev.soulanova.com',stableServerCertificateFile:'/tls/server.pem'};
 const candidateConfig={schemaVersion:'synthetic-cache-candidate'},resolver=async()=>({}),cacheHandler=()=>{},registrations=[];
 const runtimeCache={ca:{raw:Buffer.from('synthetic-ca')},registerPermission:entry=>{registrations.push(entry);return 'a'.repeat(64);}};
 let acquisitionContext,cachePreparedBeforeAcquisition=false;
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/runtime/member.json',
  completeCourseRuntimeConfigFile:'/runtime/course.json',candidateServiceCacheAccessConfigFile:'/runtime/cache.json',
  tlsCertificateFile:'/tls/server.pem',developmentPublishableKey:'sb_publishable_SYNTHETIC'},
  {readConfig:async path=>path==='/runtime/member.json'?JSON.stringify(runtime):path==='/runtime/course.json'?JSON.stringify(course):JSON.stringify(candidateConfig),
   resolveActiveEnrollment:resolver,prepareDeviceEnrollmentV3:null,tlsLeafCertificateDER:Buffer.from('cert'),tlsLeafPrivateKey:Buffer.from('key'),
   prepareCandidateCache:async(config,options)=>{assert.deepEqual(config,candidateConfig);assert.equal(options.resolveActiveEnrollment,resolver);cachePreparedBeforeAcquisition=true;
    return{handlerPrepared:true,handler:cacheHandler,runtime:runtimeCache};},
   prepareHandlers:async(_config,context)=>{acquisitionContext=context;assert.equal(cachePreparedBeforeAcquisition,true);
    return{courseOnceHandler:()=>{},courseStatusHandler:()=>{},clientCA:'SYNTHETIC-CA'};}});
 assert.equal(typeof acquisitionContext.registerCachePermission,'function');
 assert.equal(acquisitionContext.registerCachePermission,runtimeCache.registerPermission);
 assert.equal(result.handlers.cacheAccessHandler,cacheHandler);assert.equal(result.handlerReadiness.cacheAccess,true);
 acquisitionContext.registerCachePermission({publicId:'2XS4FGGP'});assert.equal(registrations.length,1);
});

test('authenticated course acquisition startup does not require a cache-access handler',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:true,
  routes:{courseOnce:true,courseStatus:true,cacheAccess:false,directWatchV3:false}};
 const courseConfig={transportMode:'stable-development-gateway',stableOrigin:'https://golf-dev.soulanova.com',serviceOrigin:'https://golf-dev.soulanova.com',
  stableServerCertificateFile:'/protected/server.pem',developmentMemberGolfRuntime:runtime};
 const inputs={'/protected/runtime.json':JSON.stringify(runtime),'/protected/course.json':JSON.stringify(courseConfig)};
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/protected/runtime.json',completeCourseRuntimeConfigFile:'/protected/course.json',tlsCertificateFile:'/protected/server.pem'},
  {readConfig:async path=>inputs[path],tlsLeafCertificateDER:Buffer.from('SYNTHETIC-TLS-CERTIFICATE'),tlsLeafPrivateKey:Buffer.from('SYNTHETIC-TLS-PRIVATE-KEY'),
   prepareHandlers:async()=>({clientCA:'SYNTHETIC-CA',courseOnceHandler:()=>{},courseStatusHandler:()=>{},cacheAccessHandler:null})});
 assert.equal(typeof result.handlers.courseOnceHandler,'function');
 assert.equal(typeof result.handlers.courseStatusHandler,'function');
 assert.equal(typeof result.handlers.cacheAccessHandler,'function');
 assert.equal(typeof result.handlers.scorecardWatchV3Handler,'function');
});

test('missing Watch adapter returns an endpoint-local 503 handler without blocking sibling handlers',async()=>{
 const runtime={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:true,
  routes:{courseOnce:true,courseStatus:true,cacheAccess:true,directWatchV3:true}};
 const courseConfig={transportMode:'stable-development-gateway',stableOrigin:'https://golf-dev.soulanova.com',serviceOrigin:'https://golf-dev.soulanova.com',
  stableServerCertificateFile:'/protected/server.pem',developmentMemberGolfRuntime:runtime};
 const inputs={'/protected/runtime.json':JSON.stringify(runtime),'/protected/course.json':JSON.stringify(courseConfig)};
 const result=await prepareDevelopmentMemberGolfStartup({developmentMemberGolfRuntimeConfigFile:'/protected/runtime.json',completeCourseRuntimeConfigFile:'/protected/course.json',tlsCertificateFile:'/protected/server.pem'},
  {readConfig:async path=>inputs[path],tlsLeafCertificateDER:Buffer.from('CERT'),tlsLeafPrivateKey:Buffer.from('KEY'),prepareHandlers:async()=>({clientCA:'cert',courseOnceHandler:()=>{},courseStatusHandler:()=>{},cacheAccessHandler:()=>{}})});
 assert.equal(result.runtime.serviceAvailable,true);
 assert.equal(typeof result.handlers.courseOnceHandler,'function');
 assert.equal(typeof result.handlers.scorecardWatchV3Handler,'function');
});

test('stable Development gateway exposes route paths and reports only missing handler requests unavailable',async()=>{
 const g=gateway();
 for(const path of [DEVICE_PROFILE_RENEWAL_V3_PATH,ENDPOINT_PROFILE_MIGRATION_PATH]){
  const out=res();await g(req(path),out);assert.equal(out.statusCode,503);assert.match(out.headers['Cache-Control'],/no-store/);
 }
 const enrollment=res();await g(req(DEVICE_ENROLLMENT_V3_PATH),enrollment);assert.equal(enrollment.statusCode,423);assert.equal(JSON.parse(enrollment.body).code,'DEVICE_ENROLLMENT_V3_DISABLED');
 const watch=res();await g(req(WATCH_DIRECT_V3_HOSTED_PATH),watch);assert.equal(watch.statusCode,503);
 const health=res();await g(req('/health','GET'),health);const readiness=JSON.parse(health.body);
 assert.equal(readiness.profileEndpointMigrationMounted,false);assert.equal(readiness.deviceEnrollmentV3Mounted,false);assert.equal(readiness.providerCallsEnabled,false);
 assert.equal(readiness.fairwayMapperGeometryMounted,false);
});

test('FairwayMapper geometry route is mounted independently and fails closed without its protected runtime',async()=>{
 const absent=gateway(),unavailable=res();await absent(req(FAIRWAYMAPPER_HOLE_ONE_PATH),unavailable);
 assert.equal(unavailable.statusCode,503);assert.equal(JSON.parse(unavailable.body).error,'FAIRWAYMAPPER_GEOMETRY_UNAVAILABLE');
 const calls=[],handler=(request,response)=>{calls.push(request.url);response.writeHead(200,{'Cache-Control':'private, no-store'});response.end('{"ok":true}');};
 const mounted=gateway({fairwayMapperHoleOneHandler:handler}),out=res();await mounted(req(FAIRWAYMAPPER_HOLE_ONE_PATH),out);
 assert.equal(out.statusCode,200);assert.deepEqual(calls,[FAIRWAYMAPPER_HOLE_ONE_PATH]);
});

test('health reports only prepared member handler families without implying course authorization',async()=>{
 const g=gateway({memberCourseReadiness:{courseAcquisition:false,courseStatus:false,cacheAccess:true,directWatchV3:false}}),out=res();
 await g(req('/health','GET'),out);const body=JSON.parse(out.body);
 assert.deepEqual(body.memberCourseHandlerReadiness,{courseAcquisition:false,memberCourseAcquisitionV2:false,courseDiscoveryV2:false,requestTimeAcquisition:false,coursePolicy:false,courseStatus:false,cacheAccess:true,watchAuthorization:false});
 assert.equal(body.providerCallsEnabled,false);
});

test('existing stable gateway dispatches only to explicitly supplied migration, renewal and Watch handlers',async()=>{
 const seen=[];const handler=(name)=>(request,response)=>{seen.push(request.url);response.writeHead(200,{'Cache-Control':'private, no-store'});response.end(name);};
 const runtime={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:true,routes:{courseOnce:true,courseStatus:true,cacheAccess:true,directWatchV3:true}};
 const g=gateway({profileRenewalHandler:handler('renew'),profileEndpointMigrationHandler:handler('migration'),deviceEnrollmentV3Handler:handler('enrollment'),scorecardWatchV3Handler:handler('watch'),courseOnceHandler:handler('course'),courseStatusHandler:handler('status'),cacheAccessHandler:handler('cache')},runtime);
 for(const [path,label] of [[DEVICE_PROFILE_RENEWAL_V3_PATH,'renew'],[ENDPOINT_PROFILE_MIGRATION_PATH,'migration'],[DEVICE_ENROLLMENT_V3_PATH,'enrollment'],[WATCH_DIRECT_V3_HOSTED_PATH,'watch']]){
  const out=res();await g(req(path),out);assert.equal(out.statusCode,200);assert.equal(out.body,label);
 }
 assert.deepEqual(seen,[DEVICE_PROFILE_RENEWAL_V3_PATH,ENDPOINT_PROFILE_MIGRATION_PATH,DEVICE_ENROLLMENT_V3_PATH,WATCH_DIRECT_V3_HOSTED_PATH]);
});

test('stable gateway mounts member course routes and isolates missing handler dependencies',async()=>{
 const g=gateway();
 for(const path of [MEMBER_COURSE_PATHS.courseOnce,MEMBER_COURSE_PATHS.memberCourseDiscoveryV2,MEMBER_COURSE_PATHS.memberCourseOnceV2,MEMBER_COURSE_PATHS.coursePolicy,MEMBER_COURSE_PATHS.courseStatus,MEMBER_COURSE_PATHS.cacheAccess,MEMBER_COURSE_PATHS.directWatchV3]){
  const out=res();await g(req(path),out);assert.equal(out.statusCode,503,path);assert.match(out.headers['Cache-Control'],/no-store/);
  assert.equal(JSON.parse(out.body).providerRequests,0);
 }
});

test('stable member route map dispatches only the explicitly approved exact endpoints',async()=>{
 const calls=[],wrapped=[];const handler=name=>(request,response)=>{calls.push(request.url);response.writeHead(200,{'Cache-Control':'private, no-store'});response.end(name);};
 const telemetry={wrapNode:(route,value,options)=>{wrapped.push({route,options});return value;}};
 const config={schemaVersion:'soulgolf.development-member-golf-runtime.v2',environment:'development',enabled:true,
  routes:{courseOnce:true,courseStatus:true,cacheAccess:true,directWatchV3:true}};
 const g=gateway({telemetry,courseOnceHandler:handler('course'),memberCourseDiscoveryV2Handler:handler('discovery'),memberCourseOnceV2Handler:handler('acquisition-v2'),coursePolicyHandler:handler('policy'),courseStatusHandler:handler('status'),cacheAccessHandler:handler('cache'),scorecardWatchV3Handler:handler('watch')},config);
 for(const [path,label] of [[MEMBER_COURSE_PATHS.courseOnce,'course'],[MEMBER_COURSE_PATHS.memberCourseDiscoveryV2,'discovery'],[MEMBER_COURSE_PATHS.memberCourseOnceV2,'acquisition-v2'],[MEMBER_COURSE_PATHS.coursePolicy,'policy'],[MEMBER_COURSE_PATHS.courseStatus,'status'],[MEMBER_COURSE_PATHS.cacheAccess,'cache'],[MEMBER_COURSE_PATHS.directWatchV3,'watch']]){
  const out=res();await g(req(path),out);assert.equal(out.statusCode,200,path);assert.equal(out.body,label);
 }
 assert.deepEqual(calls,[MEMBER_COURSE_PATHS.courseOnce,MEMBER_COURSE_PATHS.memberCourseDiscoveryV2,MEMBER_COURSE_PATHS.memberCourseOnceV2,MEMBER_COURSE_PATHS.coursePolicy,MEMBER_COURSE_PATHS.courseStatus,MEMBER_COURSE_PATHS.cacheAccess,MEMBER_COURSE_PATHS.directWatchV3]);
 assert.deepEqual(wrapped,[
  {route:'course_acquisition',options:{blockOnTelemetryError:false,inspectResponseBody:false}},
  {route:'course_policy',options:{blockOnTelemetryError:false,inspectResponseBody:false}},
  {route:'course_status',options:{blockOnTelemetryError:false,inspectResponseBody:false}},
  {route:'cache_access',options:{blockOnTelemetryError:false,inspectResponseBody:false}},
 ]);
 for(const [method,path] of [['GET',MEMBER_COURSE_PATHS.courseOnce],['POST',MEMBER_COURSE_PATHS.courseOnce+'/extra']]){
  const out=res();await g(req(path,method),out);assert.notEqual(out.statusCode,200);
 }
});
