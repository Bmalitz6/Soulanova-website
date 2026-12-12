import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');
const moduleSource=read('../ios/mobileapp/SoulGolfTransientModule.swift');
const bridge=read('../ios/mobileapp/SoulGolfTransientBridge.m');
const access=read('../native/SoulGolfDeviceCacheAccess.swift');
const screen=read('../soulgolf/OwnerDeviceMetadataExport.tsx');

test('V2 diagnostics are available only in the owner-field iOS binary and verify the bundled owner identity',()=>{
 assert.match(moduleSource,/#if SOULGOLF_OWNER_FIELD_TEST && canImport\(UIKit\)[\s\S]*config\["diagnostic"\] as\? Bool == true/);
 assert.match(moduleSource,/member == ownerUUID/);
 assert.match(moduleSource,/deviceCache\.diagnose\(member:member,token:token,apiKey:publishableKey/);
 assert.match(bridge,/#if defined\(SOULGOLF_OWNER_FIELD_TEST\)[\s\S]*?RCT_EXTERN_METHOD\(deviceCacheExportOwnerMetadata/);
 assert.match(screen,/EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST!=='true'/);
});

test('diagnostic captures V2 challenge, signature, decision, signer, authorization, cache and field mapping stages',()=>{
 for(const field of ['challengeHTTPStatus','secureEnclaveSignature','authorizeHTTPStatus','signedDecision','developmentPinVerification','deviceCourseAuthorization','encryptedCache','courseFieldMapping','parFieldCount','distanceFieldCount']) assert.ok(access.includes(field),field);
 assert.match(access,/trace\[stage == "challenge" \? "challengeHTTPStatus" : "authorizeHTTPStatus"\] = http\.statusCode/);
 assert.match(access,/verifyCloudDecisionSignature\(signed,pins:pins\)/);
 assert.ok(access.includes('self.lastDiagnostic["signedDecision"] as? String != "received"'));
 assert.ok(access.includes('self.lastDiagnostic["developmentPinVerification"]="rejected"'));
 assert.ok(access.includes('self.lastDiagnostic["deviceCourseAuthorization"]="rejected"'));
 assert.match(access,/"opened_with_existing_lease"/);
 assert.match(access,/private func verifyCloudDecisionSignature/);
});

test('visible Development panel displays only safe stages and aggregate counts',()=>{
 for(const text of ['Check Stony Ford authorization','Signed-in member session','Enrolled device profile','Signed authorization request','Development signing pin','Encrypted Stony Ford cache','Course field values available to screen mapping','Holes with par','Holes with distance']) assert.ok(screen.includes(text),text);
 assert.doesNotMatch(screen,/console\.(log|info|warn)|print\(|NSLog\(/);
 assert.doesNotMatch(screen,/signedDecision\.payload|signatureBase64|access_token\}\s*</);
 assert.match(screen,/setDiagnostic\(value\)/);
});
