import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {programVisualSource} from './support/programVisualSource.mjs';

const root=new URL('..',import.meta.url);
const read=path=>fs.readFileSync(new URL(path,root),'utf8');

test('profile migration failure extractor preserves native domain/code/status and operation without message text',()=>{
 const {profileRenewalFailureDetails}=programVisualSource().load('soulgolf/profileRenewalFailure.ts');
 assert.deepEqual(profileRenewalFailureDetails({message:'secret bearer/photo must not persist',userInfo:{soulGolfOperation:'challenge_request',soulGolfErrorDomain:'NSURLErrorDomain',soulGolfErrorCode:-1004,soulGolfHTTPStatus:403}}),{
  operation:'challenge_request',errorDomain:'NSURLErrorDomain',errorCode:-1004,httpStatus:403,
 });
});

test('profile migration diagnostics discard unknown operations, unsafe domains, and arbitrary error descriptions',()=>{
 const {profileRenewalFailureDetails}=programVisualSource().load('soulgolf/profileRenewalFailure.ts');
 assert.deepEqual(profileRenewalFailureDetails({message:'PRIVATE RESPONSE BODY',userInfo:{soulGolfOperation:'request_body',soulGolfErrorDomain:'https://host/path?token=bad',soulGolfErrorCode:'bad',soulGolfHTTPStatus:799}}),{});
});

test('native gate, URLSession, HTTP, and local-response failures retain distinct sanitized identities',()=>{
 const {profileRenewalFailureDetails}=programVisualSource().load('soulgolf/profileRenewalFailure.ts');
 assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:'native_development_project_binding',soulGolfErrorDomain:'SoulGolfProfileMigration.NativeGate',soulGolfErrorCode:2003}}),{operation:'native_development_project_binding',errorDomain:'SoulGolfProfileMigration.NativeGate',errorCode:2003});
 assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:'http_status_rejected',soulGolfErrorDomain:'SoulGolfProfileMigration.HTTP',soulGolfErrorCode:401,soulGolfHTTPStatus:401}}),{operation:'http_status_rejected',errorDomain:'SoulGolfProfileMigration.HTTP',errorCode:401,httpStatus:401});
 assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:'http_cache_policy_rejected',soulGolfErrorDomain:'SoulGolfProfileMigration.Response',soulGolfErrorCode:1008,soulGolfHTTPStatus:200}}),{operation:'http_cache_policy_rejected',errorDomain:'SoulGolfProfileMigration.Response',errorCode:1008,httpStatus:200});
});

test('first-time enrollment diagnostics preserve exact TLS, CSR, proof, import and profile operations',()=>{
 const {profileRenewalFailureDetails}=programVisualSource().load('soulgolf/profileRenewalFailure.ts');
 for(const operation of ['enrollment_tls_server_trust','enrollment_challenge_transport','enrollment_challenge_http',
   'enrollment_csr_creation','enrollment_device_proof_signing','enrollment_certificate_import','enrollment_profile_persistence']){
  assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:operation,soulGolfErrorDomain:'NSURLErrorDomain',soulGolfErrorCode:-1200,soulGolfHTTPStatus:200}}),
   {operation,errorDomain:'NSURLErrorDomain',errorCode:-1200,httpStatus:200});
 }
});

test('Build 89 migration request and response contract matches the deployed Session 5 V1 endpoint',()=>{
 const mobile=read('native/SoulGolfDeviceCacheAccess.swift');
 const gateway=fs.readFileSync('/private/tmp/SoulGolf-Session5-STRACKA-GPS/developer/session5/device-profile-endpoint-migration-v1.mjs','utf8');
 const transport=mobile.slice(mobile.indexOf('private final class SoulGolfEndpointProfileMigrationTransport'));
 assert.match(transport,/origin\+"\/device\/profile-endpoint-renewal-v1"/);
 assert.match(transport,/"schemaVersion":"soulgolf\.gps\.endpoint-profile-renewal\.v1","action":"challenge","installationScope":installation,"signedProfile":signedProfile/);
 assert.match(transport,/"action":"renew"[\s\S]*"signedProfile":signedProfile,"signedChallenge":signedChallenge,"deviceProof":proof/);
 assert.match(gateway,/mode === 'challenge'[\s\S]*\['schemaVersion','action','installationScope','signedProfile'\]/);
 assert.match(gateway,/\['schemaVersion','action','installationScope','signedProfile','signedChallenge','deviceProof'\]/);
 assert.match(gateway,/challenge-response\.v1[\s\S]*providerRequests:0,paidRequestsAuthorized:0/);
 assert.match(transport,/challenge-response\.v1/);
 assert.match(transport,/response\["providerRequests"\][\s\S]*response\["paidRequestsAuthorized"\]/);
});

test('URLSession keeps HTTP response status and URLSession NSError domain/code instead of flattening to unavailable',()=>{
 const mobile=read('native/SoulGolfDeviceCacheAccess.swift');
 const module=read('ios/mobileapp/SoulGolfTransientModule.swift');
 const transport=mobile.slice(mobile.indexOf('private final class SoulGolfEndpointProfileMigrationTransport'));
 assert.match(transport,/status=http\.statusCode/);
 assert.match(transport,/"http_status_rejected"/);
 assert.match(transport,/SoulGolfProfileMigrationFailure\(operation:operation,errorDomain:"SoulGolfProfileMigration\.HTTP",errorCode:responseStatus,httpStatus:responseStatus,serverCode:serverCode\)/);
 assert.match(transport,/failure\(operation,"SoulGolfProfileMigration\.Response",1008,responseStatus\)/);
 assert.match(transport,/SoulGolfProfileMigrationFailure\.wrapping\(error,operation:operation,httpStatus:responseStatus>0 \? responseStatus:nil\)/);
 assert.doesNotMatch(transport,/guard ok,let leaf else\{callback\(\.failure\(Failure\.unavailable\)\)/);
 assert.match(module,/reject\("GOLF_PROFILE_MIGRATION_FAILED","Secure device profile renewal failed\."[\s\S]*failure\.bridgeError\)/);
});

test('native failure metadata is bounded, owner-only, persisted and surfaced in existing diagnostics',()=>{
 const types=read('soulgolf/watchV3RequestDiagnostics.ts');
 const native=read('native/SoulGolfDirectCacheWatchV3.swift');
 const bridge=read('ios/mobileapp/SoulGolfTransientModule.swift');
 const host=read('soulgolf/SoulGolfHostScreen.tsx');
 const ui=read('soulgolf/OwnerWatchV3RequestDiagnostic.tsx');
 assert.match(host,/profileRenewalFailureDetails\(error\)/);
 assert.match(types,/operation\?:string;errorDomain\?:string;errorCode\?:number/);
 assert.match(bridge,/let errorDomain=config\["errorDomain"\]/);
 assert.match(native,/errorDomain\.range\(of:"\^\[A-Za-z0-9\._-\]\{1,96\}\$"/);
 assert.match(native,/errorCode >= Int32\.min,errorCode <= Int32\.max/);
 assert.match(ui,/event\.errorDomain/);
 assert.doesNotMatch(host,/recordWatchV3Diagnostic\([^\n]*localizedDescription/);
});
