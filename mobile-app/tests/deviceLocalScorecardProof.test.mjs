import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';

const root=path.resolve(new URL('../..',import.meta.url).pathname);

test('native synthetic proof covers signing, tampering, identity/source mismatch, expiry and challenge replay',()=>{
 const binary=path.join(tmpdir(),`soulgolf-device-scorecard-proof-${process.pid}`);
 try{
  execFileSync('/usr/bin/swiftc',['mobile-app/native/SoulGolfDeviceLocalScorecardProof.swift','mobile-app/tests/native-device-scorecard-proof/main.swift','-o',binary],{cwd:root,stdio:'pipe'});
  const output=execFileSync(binary,[],{cwd:root,encoding:'utf8'});
  assert.match(output,/PASS signed device-local proof/);
  for(const item of ['tampered issuer challenge','member mismatch','source hash mismatch','phone installation mismatch','Watch installation mismatch','round mismatch','certificate mismatch','expired source authorization','mismatched signed challenge identity','expired challenge','replayed challenge','tampered phone proof','wrong device signing identity'])assert.match(output,new RegExp(`PASS reject ${item}`));
 }finally{fs.rmSync(binary,{force:true});}
});

test('production proof source is cache-derived, uses the enrolled Secure Enclave identity, and has no provider request path',()=>{
 const native=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 const section=native.slice(native.indexOf('func createDeviceLocalScorecardProof'),native.indexOf('\n /// Signs the staged-candidate readback proof'));
 assert.match(section,/restoreCloud\(/);assert.match(section,/initial\.normalized/);assert.match(section,/initial\.record\.normalizedSHA256/);
 assert.match(section,/initial\.signedAcquisition/);assert.match(section,/SecIdentityCopyPrivateKey|SoulGolfDeviceLocalScorecardProof\.sign/);
 assert.match(section,/finalRead\.record\.normalizedSHA256==initial\.record\.normalizedSHA256/);
 assert.doesNotMatch(section,/URLSession|URLRequest|STRACKA.*request|providerRequest/);
 const module=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
 assert.match(module,/#if SOULGOLF_OWNER_FIELD_TEST && canImport\(UIKit\)[\s\S]*?deviceCacheCreateScorecardProof/);
 const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientBridge.m',import.meta.url),'utf8');assert.match(bridge,/deviceCacheCreateScorecardProof/);
});
