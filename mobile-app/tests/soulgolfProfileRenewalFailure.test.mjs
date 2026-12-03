import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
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

test('signed enrollment profile failures expose only an allowlisted validation category',()=>{
 const {profileRenewalFailureDetails}=programVisualSource().load('soulgolf/profileRenewalFailure.ts');
 assert.deepEqual(profileRenewalFailureDetails({message:'signed profile body must not escape',userInfo:{
  soulGolfOperation:'enrollment_signed_profile_validation',soulGolfErrorDomain:'SoulGolfDeviceEnrollmentV3.ProfileValidation',
  soulGolfErrorCode:5,soulGolfHTTPStatus:200,soulGolfValidationCategory:'profile_enrollment_id_mismatch',
 }}),{
  operation:'enrollment_signed_profile_validation',errorDomain:'SoulGolfDeviceEnrollmentV3.ProfileValidation',
  errorCode:5,httpStatus:200,validationCategory:'profile_enrollment_id_mismatch',
 });
 assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:'enrollment_signed_profile_validation',
  soulGolfErrorDomain:'SoulGolfDeviceEnrollmentV3.ProfileValidation',soulGolfErrorCode:5,
  soulGolfValidationCategory:'private_payload_value=secret',responseBody:'must not persist',
 }}),{
  operation:'enrollment_signed_profile_validation',errorDomain:'SoulGolfDeviceEnrollmentV3.ProfileValidation',errorCode:5,
 });
});

test('outer enrollment-response predicate categories survive native error extraction',()=>{
 const {profileRenewalFailureDetails}=programVisualSource().load('soulgolf/profileRenewalFailure.ts');
 assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:'enrollment_response_validation',
  soulGolfErrorDomain:'SoulGolfDeviceEnrollmentV3.ResponseValidation',soulGolfErrorCode:109,soulGolfHTTPStatus:200,
  soulGolfValidationCategory:'response_ca_binding_mismatch'}}),{
  operation:'enrollment_response_validation',errorDomain:'SoulGolfDeviceEnrollmentV3.ResponseValidation',
  errorCode:109,httpStatus:200,validationCategory:'response_ca_binding_mismatch',
 });
 assert.deepEqual(profileRenewalFailureDetails({userInfo:{soulGolfOperation:'enrollment_response_validation',
  soulGolfErrorDomain:'SoulGolfDeviceEnrollmentV3.ResponseValidation',soulGolfValidationCategory:'response-secret-value'}}),{
  operation:'enrollment_response_validation',errorDomain:'SoulGolfDeviceEnrollmentV3.ResponseValidation',
 });
});

test('Build 96 native profile validator names each strict signed-profile predicate without exposing values',()=>{
 const native=read('native/SoulGolfDeviceEnrollmentV3.swift');
 const validator=native.slice(native.indexOf('private func successResponse'),native.indexOf('private struct DERReader'));
 for(const category of [
  'profile_payload_not_json','profile_key_set_invalid','profile_schema_invalid','profile_revision_invalid',
  'profile_enrollment_id_mismatch','profile_project_mismatch','profile_member_binding_mismatch',
  'profile_installation_binding_mismatch','profile_public_key_binding_mismatch','profile_certificate_hash_mismatch',
  'profile_ca_binding_mismatch','profile_origin_mismatch','profile_tls_mode_mismatch','profile_server_leaf_pin_mismatch',
  'profile_enrollment_expiry_mismatch','profile_certificate_expiry_mismatch','profile_issued_at_invalid',
  'profile_enrollment_ttl_exceeded','profile_certificate_ttl_exceeded','profile_ca_signature_invalid',
 ]) assert.ok(validator.includes(`"${category}"`),`missing diagnostic category ${category}`);
 assert.match(native,/info\["soulGolfValidationCategory"\]=failure\.category/);
 assert.doesNotMatch(validator,/localizedDescription|debugDescription|responseBody|response\.body|String\(data:|profile\.description/,'diagnostics must not include source values or response contents');
});

test('first-time Secure Enclave proof signing preserves Security.framework error without rotating identity',()=>{
 const enrollment=read('native/SoulGolfDeviceEnrollmentV3.swift');
 const provisioning=read('native/SoulGolfGPSProvisioning.swift');
 const signing=enrollment.slice(enrollment.indexOf('currentOperation="enrollment_device_proof_signing"',enrollment.indexOf('private func challengeResponse')));
 assert.match(signing,/SecKeyIsAlgorithmSupported\(privateKey,\s*\.sign,\s*algorithm\)/);
 assert.match(signing,/var signingError:\s*Unmanaged<CFError>\?/);
 assert.match(signing,/SecKeyCreateSignature\(privateKey,\s*algorithm,[\s\S]*?&signingError\)/);
 assert.match(signing,/CFErrorGetDomain\(error\)[\s\S]*?CFErrorGetCode\(error\)/);
 assert.match(enrollment,/struct SecurityFailure:\s*Error/);
 const failureEnum=enrollment.slice(enrollment.indexOf('enum Failure: Error'),enrollment.indexOf('typealias Completion'));
 assert.doesNotMatch(failureEnum,/case security\(/);
 assert.match(provisioning,/kSecAttrTokenID as String\] as\? String == kSecAttrTokenIDSecureEnclave as String[\s\S]*?kSecAttrKeySizeInBits as String\].*?== 256[\s\S]*?SecKeyIsAlgorithmSupported/);
 assert.match(provisioning,/var creationError:Unmanaged<CFError>\?/);
 assert.match(provisioning,/SecKeyCreateRandomKey\(attributes as CFDictionary,&creationError\)/);
 assert.match(provisioning,/var csrSigningError:Unmanaged<CFError>\?/);
 assert.match(provisioning,/SecKeyCreateSignature\(privateKey,\.ecdsaSignatureMessageX962SHA256,info as CFData,&csrSigningError\)/);
 // The deleted-key path remains confined to the exact, authenticated revoked-enrollment recovery API;
 // a signing failure itself must not delete or replace the member identity.
 const recovery=provisioning.slice(provisioning.indexOf('func resetServerRevokedDevelopmentEnrollment'),provisioning.indexOf('func hasEnrollmentProfile'));
 const enroll=provisioning.slice(provisioning.indexOf('func enrollFirstTime'),provisioning.indexOf('private func pendingOrNil'));
 assert.match(recovery,/SecItemDelete\(keyDeleteQuery as CFDictionary\)/);
 assert.doesNotMatch(enroll,/SecItemDelete|SecKeyCreateRandomKey\([^\n]*replacement/i);
});

test('Build 92 native error code 6 is proof and the commit-recovery verifier uses the public key',()=>{
 const enrollment=read('native/SoulGolfDeviceEnrollmentV3.swift');
 const verifier=enrollment.slice(enrollment.indexOf('var unsignedProof = proof'),enrollment.indexOf('self.signedChallenge = signed'));
 assert.match(verifier,/SecKeyCopyPublicKey\(privateKey\)/);
 assert.match(verifier,/SecKeyVerifySignature\(proofVerifier/);
 assert.doesNotMatch(verifier,/SecKeyVerifySignature\(privateKey/);
 assert.match(enrollment,/case \.proof:actualOperation="enrollment_device_proof_signing"/);
 assert.match(enrollment,/case \.keychain:actualOperation="enrollment_pending_journal_persistence"/);
 assert.match(enrollment,/SecItemUpdate\(q as CFDictionary, attrs as CFDictionary\)[\s\S]*?NSOSStatusErrorDomain,code:Int\(result\)/);
 assert.match(enrollment,/currentOperation="enrollment_challenge_validation"[\s\S]*?try persistPending\(pending\)[\s\S]*?currentOperation="enrollment_commit_transport"/);
 const code=execFileSync('swift',['-e',`import Foundation
struct Native { enum Failure: Error { case closed,response,challenge,proof,profile,certificate,keychain,interrupted; case transport(operation:String,domain:String,code:Int,httpStatus:Int?); case http(operation:String,status:Int); case trust(operation:String,domain:String,code:Int) } }
let error=Native.Failure.proof as NSError
guard error.code == 6 else { fatalError("proof NSError code changed: \\(error.code)") }
print(error.code)`],{encoding:'utf8'}).trim();
 assert.equal(code,'6');
});

test('Build 98 enrollment gate preserves the native exception instead of reducing it to false',()=>{
 const gateway=read('soulgolf/completeCourse/nativeGateway.ts');
 const ensure=gateway.slice(gateway.indexOf('const ensureEnrollmentProfile='),gateway.indexOf('const clear='));
 assert.match(ensure,/profileRenewalFailureDetails\(error\)/);
 assert.match(ensure,/diagnostic\?\.\([\s\S]*?native_transport_failed/);
 assert.match(ensure,/throw error/);
 assert.doesNotMatch(ensure,/catch\s*\{\s*return false/);
 assert.match(gateway,/import type \{WatchV3DiagnosticFailure,WatchV3DiagnosticStage,WatchV3DiagnosticRoute\}/);
 assert.doesNotMatch(gateway,/import \{recordWatchV3Diagnostic\}/,'the logic module stays runnable in native-free integration tests');
 const details=programVisualSource().load('soulgolf/profileRenewalFailure.ts').profileRenewalFailureDetails;
 assert.deepEqual(details({userInfo:{soulGolfOperation:'enrollment_challenge_transport',soulGolfErrorDomain:'NSURLErrorDomain',soulGolfErrorCode:-1004}}),{operation:'enrollment_challenge_transport',errorDomain:'NSURLErrorDomain',errorCode:-1004});
});

test('Build 98 persistent owner diagnostics cover course selection, bridge/profile state, TLS and HTTP dispatch without payload fields',()=>{
 const js=read('soulgolf/watchV3RequestDiagnostics.ts'),swift=read('native/SoulGolfDirectCacheWatchV3.swift'),enrollment=read('native/SoulGolfDeviceEnrollmentV3.swift'),cache=read('native/SoulGolfDeviceCacheAccess.swift');
 for(const stage of ['course_selection_started','course_selection_completed','native_bridge_availability_checked','profile_state_check_started','profile_state_check_completed','enrollment_initiation_started','native_tls_challenge','native_tls_verified','native_tls_rejected','native_http_dispatch_started','native_request_sent','native_http_response','native_http_rejected','native_transport_failed']){
  assert.ok(js.includes(`'${stage}'`),`JS diagnostic allowlist missing ${stage}`);
  assert.ok(swift.includes(`"${stage}"`),`persistent native stage allowlist missing ${stage}`);
 }
 assert.match(swift,/UserDefaults\.standard\.set\(events,forKey:key\)/);
 assert.match(swift,/events\.count>32/);
 assert.match(swift,/timestamp-24\*60\*60\*1000/);
 assert.match(swift,/static func recordOwner\(member:String[\s\S]*?owner\.caseInsensitiveCompare\(member\)/);
 assert.match(enrollment,/Diagnostics\.recordOwner\(member:member/);
 assert.match(cache,/Diagnostics\.recordOwner\(member:member/);
 assert.match(enrollment,/task\?\.resume\(\)/);
 assert.match(enrollment,/native_http_dispatch_started/);
 assert.match(enrollment,/native_tls_challenge/);
 assert.match(enrollment,/native_http_response/);
 assert.match(enrollment,/native_transport_failed/);
 assert.match(cache,/native_http_dispatch_started/);
 assert.match(cache,/native_tls_challenge/);
 assert.match(cache,/native_http_response/);
 assert.match(cache,/native_transport_failed/);
 assert.doesNotMatch(swift,/"accessToken"\s*:/);
 assert.doesNotMatch(swift,/"responseBody"\s*:/);
 const eventConstruction=swift.slice(swift.indexOf('var event:[String:Any]'),swift.indexOf('events.append(event)'));
 assert.doesNotMatch(eventConstruction,/courseId|teeId|memberId|accessToken|responseBody/i);
});

test('persisted device proof is verified with the public key returned by the signing key',()=>{
 const result=execFileSync('swift',['-e',`import Foundation
import Security
let attrs:[String:Any]=[kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom,kSecAttrKeySizeInBits as String:256]
var createError:Unmanaged<CFError>?
guard let privateKey=SecKeyCreateRandomKey(attrs as CFDictionary,&createError),let publicKey=SecKeyCopyPublicKey(privateKey) else { fatalError("key fixture") }
let algorithm=SecKeyAlgorithm.ecdsaSignatureMessageX962SHA256,payload=Data("persisted-enrollment-proof".utf8)
var signError:Unmanaged<CFError>?
guard let signature=SecKeyCreateSignature(privateKey,algorithm,payload as CFData,&signError) else { fatalError("sign fixture") }
var privateVerifyError:Unmanaged<CFError>?
let privateVerification=SecKeyVerifySignature(privateKey,algorithm,payload as CFData,signature,&privateVerifyError)
var publicVerifyError:Unmanaged<CFError>?
let publicVerification=SecKeyVerifySignature(publicKey,algorithm,payload as CFData,signature,&publicVerifyError)
guard !privateVerification && publicVerification else { fatalError("expected private-key verification failure and public-key verification success") }
print("private=false public=true")`],{encoding:'utf8'}).trim();
 assert.equal(result,'private=false public=true');
});

test('expired pending enrollment proof resumes once with a fresh challenge and preserves the same device identity',()=>{
 const enrollment=read('native/SoulGolfDeviceEnrollmentV3.swift');
 assert.match(enrollment,/safeServerCodes:[\s\S]*?"CHALLENGE_EXPIRED"/);
 assert.match(enrollment,/phase == "commit",serverCode == "CHALLENGE_EXPIRED",!didRefreshExpiredChallenge[\s\S]*?submitFreshChallengeAfterExpiredProof\(\)/);
 const start=enrollment.indexOf('private func submitFreshChallengeAfterExpiredProof');
 const end=enrollment.indexOf('\n    }\n}',start);
 const retry=enrollment.slice(start,end);
 for(const identity of ['installationScope','point.base64EncodedString()','csrDERBase64','csrSHA256','memberScope']) assert.ok(retry.includes(identity),`fresh challenge retains ${identity}`);
 assert.match(retry,/idempotencyKey=base64URL\(try random\(24\)\)/);
 assert.match(retry,/"commitAttempted":false/);
 assert.match(enrollment,/didRefreshExpiredChallenge=true/);
 assert.doesNotMatch(retry,/SecItemDelete|deviceCacheClear|logout|reset/i,'expiry recovery replaces only pending challenge metadata');
 assert.match(enrollment,/soulGolfServerCode/,'allowlisted issuer errors remain available to sanitized diagnostics');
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
 assert.match(native,/Self\.validationCategories\.contains\(validationCategory\)/);
 assert.match(bridge,/config\["validationCategory"\]/);
 assert.match(types,/validationCategory\?:string/);
 assert.match(ui,/event\.validationCategory/);
 assert.match(ui,/event\.errorDomain/);
 assert.doesNotMatch(host,/recordWatchV3Diagnostic\([^\n]*localizedDescription/);
});
