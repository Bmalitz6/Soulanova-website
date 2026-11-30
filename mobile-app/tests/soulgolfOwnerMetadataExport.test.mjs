import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');
const native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
const bridge=read('../ios/mobileapp/SoulGolfTransientBridge.m');
const access=read('../native/SoulGolfDeviceCacheAccess.swift');
const cache=read('../native/SoulGolfDeviceCourseCache.swift');
const nativeTests=read('../tests/native-cache/main.swift');
const host=read('../soulgolf/SoulGolfHostScreen.tsx');
const exportComponent=read('../soulgolf/OwnerDeviceMetadataExport.tsx');

test('owner metadata native method and Objective-C bridge are compile-time gated',()=>{
 assert.match(native,/#if SOULGOLF_OWNER_FIELD_TEST && canImport\(UIKit\)[\s\S]*deviceCacheExportOwnerMetadata/);
 assert.match(bridge,/#if defined\(SOULGOLF_OWNER_FIELD_TEST\)[\s\S]*?RCT_EXTERN_METHOD\(deviceCacheExportOwnerMetadata/);
 assert.match(host,/(?:ownerFieldTestEnabled|!__DEV__&&process\.env\.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST==='true')&&<OwnerDeviceMetadataExport/);
});

test('native exporter verifies the bearer with Development Auth and derives identity from verified response',()=>{
 assert.match(access,/https:\/\/\\\(project\)\.supabase\.co\/auth\/v1\/user/);
 assert.match(access,/authenticatedMember == ownerUUID/);
 assert.match(access,/self\.load\(authenticatedMember\)/);
 assert.match(access,/signedProfile as\? \[String: Any\]/);
 assert.doesNotMatch(access,/completion\(\.success\(.*accessToken/);
});

test('export output is built from a strict allowlist and requires original one-year cache timing',()=>{
 assert.match(cache,/soulgolf\.owner-device-enrollment-export\.v2/);
 assert.match(cache,/enrollmentCA_DERBase64/);
 assert.match(cache,/signedEnrollmentProfilePayloadSHA256/);
 assert.match(cache,/record\.expiresAt == record\.fetchedAt \+ Self\.year/);
 assert.match(nativeTests,/Set\(exportPayload\.keys\)==allowedExportKeys/);
 assert.match(cache,/ownerEnrollmentReceiptMetadata\(now:/);
});

test('shared export is owner initiated, protected locally, and removed on completion or cancellation',()=>{
 assert.match(native,/completeFileProtection/);
 assert.match(native,/posixPermissions:0o600/);
 assert.match(native,/isExcludedFromBackup=true/);
 assert.match(native,/completionWithItemsHandler[\s\S]*removeItem/);
 assert.match(native,/deviceCacheExportOwnerMetadata/);
});

test('real-record path uses the signed existing profile and requires an explicit non-anonymous Development owner identity',()=>{
 assert.match(access,/SoulGolfGPSV2\.signed\(signed, expected: p, ca: ca/);
 assert.match(access,/auth\["id"\] as\? String, authenticatedMember == ownerUUID/);
 assert.match(access,/auth\["is_anonymous"\] as\? Bool == false/);
 assert.match(access,/project = "rhkaerduobytsmezllpe"/);
 assert.match(access,/willPerformHTTPRedirection[\s\S]*completionHandler\(nil\)/);
});

test('Development export carries only the already-verified public enrollment CA and signed profile',()=>{
 assert.match(access,/let enrollmentCA = self\.anchor/);
 assert.match(access,/storedCA == enrollmentCADER/);
 assert.match(access,/SoulGolfGPSV2\.signed\(signedProfile, expected: self\.profile, ca: enrollmentCA, limit: 16384\)/);
 assert.match(cache,/enrollmentCA_DERBase64/);
 assert.match(cache,/signedEnrollmentProfilePayloadSHA256/);
 assert.match(native,/data\.count<=65536/);
 assert.match(exportComponent,/Export Stony Ford device trust evidence/);
 assert.doesNotMatch(access,/"accessToken"\s*:/);
});

test('export failure creates no partial document and no enrollment data is uploaded or logged',()=>{
 assert.match(native,/case \.failure: reject\([\s\S]*No file was created/);
 assert.doesNotMatch(access,/URLSession.*(uploadTask|httpBody)/);
 assert.doesNotMatch(access,/print\(|NSLog\(|os_log\(/);
});
