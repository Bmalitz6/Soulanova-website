import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const mobileRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const suppliedFixture=process.env.SOULGOLF_ENROLLMENT_V3_NATIVE_FIXTURE_IN;

test('actual Session 5 issuer wire response passes the production Swift outer validator and every outer rejection is categorized',
 {skip:!suppliedFixture?'generate a Session 5 fixture and set SOULGOLF_ENROLLMENT_V3_NATIVE_FIXTURE_IN':false},()=>{
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'soulgolf-native-envelope-'));
 try {
  fs.chmodSync(scratch,0o700);
  const fixture=JSON.parse(fs.readFileSync(suppliedFixture,'utf8'));
  assert.equal(fixture.schemaVersion,'soulgolf.device-enrollment-v3.native-validator-fixture.v1');
  assert.ok(fixture.responseBodyBase64&&fixture.context,'issuer test emitted exact response bytes and validation context');
  const helper=fs.readFileSync(path.join(mobileRoot,'native/SoulGolfEnrollmentResponseEnvelope.swift'),'utf8');
  const responsePath=path.join(scratch,'response.json');
  const contextPath=path.join(scratch,'context.json');
  const mainPath=path.join(scratch,'main.swift');
  const binaryPath=path.join(scratch,'validator');
  fs.writeFileSync(responsePath,Buffer.from(fixture.responseBodyBase64,'base64'),{mode:0o600});
  fs.writeFileSync(contextPath,JSON.stringify({installationScope:fixture.context.installationScope,
   publicKeyX963SHA256:fixture.context.publicKeyX963SHA256,trustedCADERBase64:fixture.context.caDERBase64,
   peerLeafSHA256:fixture.context.tlsLeafSHA256,nowMilliseconds:fixture.context.syntheticNowMs}),{mode:0o600});
  const harness=`
import Foundation
func fail(_ s:String)->Never { fputs(s+"\\n",stderr); exit(2) }
let args=CommandLine.arguments
let data=try Data(contentsOf:URL(fileURLWithPath:args[1]))
let contextData=try Data(contentsOf:URL(fileURLWithPath:args[2]))
let ctx=try JSONSerialization.jsonObject(with:contextData) as! [String:Any]
func makeContext(_ source:[String:Any],peer:String? = nil,overridePeer:Bool = false)->SoulGolfEnrollmentResponseEnvelope.Context {
 let ca=Data(base64Encoded:source["trustedCADERBase64"] as! String)!
 return .init(installationScope:source["installationScope"] as! String,
  publicKeyX963SHA256:source["publicKeyX963SHA256"] as! String,trustedCADER:ca,
  peerLeafSHA256:overridePeer ? peer : (source["peerLeafSHA256"] as? String),
  nowMilliseconds:(source["nowMilliseconds"] as! NSNumber).int64Value)
}
let context=makeContext(ctx)
do { _ = try SoulGolfEnrollmentResponseEnvelope.validate(data,context:context) }
catch let e as SoulGolfEnrollmentResponseEnvelope.Failure { fail("valid serializer response rejected: \\(e.category)") }
catch { fail("valid serializer response rejected by unexpected validator error") }
guard var base=try JSONSerialization.jsonObject(with:data) as? [String:Any] else { fail("base fixture object") }
let now=(ctx["nowMilliseconds"] as! NSNumber).int64Value
var cases:[(String,([String:Any])->([String:Any],SoulGolfEnrollmentResponseEnvelope.Context))]=[]
cases.append(("response_top_level_keys_invalid",{var x=$0;x.removeValue(forKey:"schemaVersion");return(x,context)}))
cases.append(("response_schema_version_invalid",{var x=$0;x["schemaVersion"]="bad";return(x,context)}))
cases.append(("response_provider_requests_invalid",{var x=$0;x["providerRequests"]=true;return(x,context)}))
cases.append(("response_paid_requests_authorized_invalid",{var x=$0;x["paidRequestsAuthorized"]=1;return(x,context)}))
cases.append(("response_installation_binding_mismatch",{var x=$0;x["installationScope"]="other";return(x,context)}))
cases.append(("response_public_key_binding_mismatch",{var x=$0;x["publicKeyX963SHA256"]=String(repeating:"0",count:64);return(x,context)}))
cases.append(("response_ca_der_encoding_invalid",{var x=$0;x["caCertificateDERBase64"]="not-base64!";return(x,context)}))
cases.append(("response_ca_binding_mismatch",{var x=$0;x["caCertificateDERBase64"]=Data("different".utf8).base64EncodedString();return(x,context)}))
cases.append(("response_client_certificate_encoding_invalid",{var x=$0;x["clientCertificateDERBase64"]="bad";return(x,context)}))
cases.append(("response_signed_profile_envelope_invalid",{var x=$0;x["signedProfile"]=[];return(x,context)}))
cases.append(("response_signed_profile_keys_invalid",{var x=$0;x["signedProfile"]=[:];return(x,context)}))
cases.append(("response_signed_profile_algorithm_invalid",{var x=$0;var e=x["signedProfile"] as! [String:Any];e["algorithm"]="bad";x["signedProfile"]=e;return(x,context)}))
cases.append(("response_signed_profile_payload_encoding_invalid",{var x=$0;var e=x["signedProfile"] as! [String:Any];e["payloadBase64"]="bad!";x["signedProfile"]=e;return(x,context)}))
cases.append(("response_signed_profile_signature_encoding_invalid",{var x=$0;var e=x["signedProfile"] as! [String:Any];e["signatureBase64"]="bad!";x["signedProfile"]=e;return(x,context)}))
cases.append(("response_client_certificate_hash_mismatch",{var x=$0;x["clientCertificateSHA256"]=String(repeating:"0",count:64);return(x,context)}))
cases.append(("response_profile_payload_hash_mismatch",{var x=$0;x["profileSHA256"]=String(repeating:"0",count:64);return(x,context)}))
cases.append(("response_certificate_expiry_type_invalid",{var x=$0;x["certificateExpiresAt"]=true;return(x,context)}))
cases.append(("response_enrollment_expiry_type_invalid",{var x=$0;x["enrollmentExpiresAt"]="2030";return(x,context)}))
cases.append(("response_certificate_expired",{var x=$0;x["certificateExpiresAt"]=now-1;x["enrollmentExpiresAt"]=now+5000;return(x,context)}))
cases.append(("response_enrollment_expired",{var x=$0;x["enrollmentExpiresAt"]=now-1;x["certificateExpiresAt"]=now-2;return(x,context)}))
cases.append(("response_certificate_outlives_enrollment",{var x=$0;x["certificateExpiresAt"]=now+9000;x["enrollmentExpiresAt"]=now+8000;return(x,context)}))
cases.append(("response_enrollment_id_invalid",{var x=$0;x["enrollmentId"]="bad id";return(x,context)}))
cases.append(("response_server_leaf_binding_unavailable",{($0,makeContext(ctx,peer:nil,overridePeer:true))}))
cases.append(("response_server_leaf_binding_invalid",{($0,makeContext(ctx,peer:"not-a-sha256",overridePeer:true))}))
var rejected:[String]=[]
for (expected,mutate) in cases {
 let (changed,changedContext)=mutate(base)
 let payload=try JSONSerialization.data(withJSONObject:changed,options:[.sortedKeys])
 do { _ = try SoulGolfEnrollmentResponseEnvelope.validate(payload,context:changedContext);fail("\\(expected): mutation accepted") }
 catch let e as SoulGolfEnrollmentResponseEnvelope.Failure { guard e.category==expected else { fail("\\(expected): got \\(e.category)") };rejected.append(e.category) }
}
do { _ = try SoulGolfEnrollmentResponseEnvelope.validate(Data("[]".utf8),context:context);fail("response_payload_not_json_object: array accepted") }
catch let e as SoulGolfEnrollmentResponseEnvelope.Failure { guard e.category=="response_payload_not_json_object" else { fail("array: got \\(e.category)") };rejected.append(e.category) }
print("PASS outer serializer response; \\(rejected.count) categorized rejection cases")
`;
  fs.writeFileSync(mainPath,harness,{mode:0o600});
  execFileSync('swiftc',[path.join(mobileRoot,'native/SoulGolfEnrollmentResponseEnvelope.swift'),mainPath,'-o',binaryPath],{encoding:'utf8',stdio:'pipe'});
  const result=execFileSync(binaryPath,[responsePath,contextPath],{encoding:'utf8',stdio:'pipe'}).trim();
  assert.equal(result,'PASS outer serializer response; 25 categorized rejection cases');
 } finally { fs.rmSync(scratch,{recursive:true,force:true}); }
});
