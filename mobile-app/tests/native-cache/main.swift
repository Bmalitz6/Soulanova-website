import Foundation
import Security
import CryptoKit
do {
let root=URL(fileURLWithPath:CommandLine.arguments[1]),service="com.soulanova.synthetic-cache-test."+UUID().uuidString
// Only this new test namespace is removed; never enrollment/member production services.
defer { SecItemDelete([kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service] as CFDictionary) }
let der=try Data(contentsOf:root.appendingPathComponent("certificate.der")),ca=SecCertificateCreateWithData(nil,der as CFData)!
let appInfo=try PropertyListSerialization.propertyList(from:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[2])),options:[],format:nil) as! [String:Any]
let configuredPins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(appInfo["SoulGolfCacheAccessSignerPins"],environment:appInfo["SoulGolfCacheAccessSignerEnvironment"])
#if SOULGOLF_OWNER_FIELD_TEST
try check(configuredPins.count==1 && configuredPins[0].keyId=="1e9be7bb2fe0ab8175f904948b2b59dc8c73301c29101bace303dc53dcbe8109","DEVELOPMENT_SIGNER_PIN_CONFIG")
try check(SoulGolfDeviceCourseCache.trustedCloudSignerPins(appInfo["SoulGolfCacheAccessSignerPins"],environment:"production").isEmpty,"WRONG_SIGNER_ENVIRONMENT_FAILS_CLOSED")
try check(SoulGolfDeviceCourseCache.trustedCloudSignerPins([["keyId":String(repeating:"0",count:64),"publicKeyX963Base64":"BC9rzVg+T0RYidzJ7HbXSa+dR/F1TVez8tAtPeHHedNj+za6qQ5/YJ7P68awsHc3KqvCVavWWXFH9SZRorJTwow="]],environment:appInfo["SoulGolfCacheAccessSignerEnvironment"]).isEmpty,"MISMATCHED_SIGNER_FAILS_CLOSED")
#else
try check(configuredPins.isEmpty,"RELEASE_EXCLUDES_DEVELOPMENT_SIGNER")
#endif
let signing=try P256.Signing.PrivateKey(pemRepresentation:String(contentsOf:root.appendingPathComponent("signer.pem"),encoding:.utf8))
func sha(_ d:Data)->String{SHA256.hash(data:d).map{String(format:"%02x",$0)}.joined()}
func sign(_ value:[String:Any])throws->SoulGolfDeviceCourseCache.Signed{let data=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys]);return SoulGolfDeviceCourseCache.Signed(algorithm:"ECDSA-SHA256",payloadBase64:data.base64EncodedString(),signatureBase64:try signing.signature(for:data).derRepresentation.base64EncodedString())}
func signCloud(_ value:[String:Any])throws->SoulGolfDeviceCourseCache.Signed{try sign(value)}
func check(_ v:Bool,_ message:String)throws{if !v{throw NSError(domain:"SYNTHETIC_TEST_"+message,code:1)}}
func rejects(_ body:()throws->Void)throws{do{try body()}catch{return};throw NSError(domain:"SYNTHETIC_EXPECTED_REJECTION",code:1)}
let localSnapshotEnabled=appInfo["SoulGolfLocalSnapshotValidationEnabled"] as? String == "YES"
let watchV3Enabled=appInfo["SoulGolfDirectCacheWatchV3Enabled"] as? String == "YES"
let acquisitionEnabled=appInfo["SoulGolfCourseCacheReplacementEnabled"] as? String == "YES"
#if SOULGOLF_OWNER_FIELD_TEST
try check(localSnapshotEnabled && !watchV3Enabled && !acquisitionEnabled,"BUILD_CONFIG_LOCAL_VALIDATION_ON_WATCH_AND_ACQUISITION_OFF")
try check(SoulGolfLocalSnapshotGatePolicy.permitsOwnerLocalValidation(ownerFieldBuild:true,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER"),"OWNER_LOCAL_VALIDATION_INDEPENDENT_OF_WATCH_AND_ACQUISITION")
try check(SoulGolfLocalSnapshotGatePolicy.permitsCacheRead(ownerFieldBuild:true,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER",ownerDiagnosticReadOnly:true,directWatchV3Enabled:watchV3Enabled),"NATIVE_READER_ALLOWS_LOCAL_READ_WITH_V3_DISABLED")
try check(!SoulGolfLocalSnapshotGatePolicy.permitsCacheRead(ownerFieldBuild:true,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER",ownerDiagnosticReadOnly:false,directWatchV3Enabled:watchV3Enabled),"NATIVE_NON_DIAGNOSTIC_CACHE_READ_STILL_REQUIRES_V3")
try check(SoulGolfLocalSnapshotGatePolicy.permitsCacheRead(ownerFieldBuild:true,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER",ownerDiagnosticReadOnly:false,directWatchV3Enabled:false,profileRenewalEnabled:true),"PROFILE_RENEWAL_CACHE_READ_IS_INDEPENDENT_OF_WATCH_GATE")
try check(!SoulGolfLocalSnapshotGatePolicy.permitsCacheRead(ownerFieldBuild:true,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER",ownerDiagnosticReadOnly:false,directWatchV3Enabled:false,profileRenewalEnabled:false),"PROFILE_RENEWAL_CACHE_READ_REMAINS_CLOSED_WITHOUT_ITS_GATE")
try check(!SoulGolfLocalSnapshotGatePolicy.permitsWatchDelivery(ownerFieldBuild:true,projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,
 signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,
 member:"SYNTHETIC-MEMBER",directWatchV3Enabled:watchV3Enabled),"WATCH_DELIVERY_REMAINS_CLOSED")
try check(!SoulGolfLocalSnapshotGatePolicy.permitsOwnerLocalValidation(ownerFieldBuild:true,localValidationEnabled:false,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER"),"LOCAL_VALIDATION_FLAG_FAILS_CLOSED")
try check(!SoulGolfLocalSnapshotGatePolicy.permitsOwnerLocalValidation(ownerFieldBuild:true,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"OTHER-MEMBER"),"LOCAL_VALIDATION_MEMBER_BINDING_FAILS_CLOSED")
print("PASS native Build 79 gate separation: local signed-cache validation runs with Watch V3 and acquisition disabled; Watch delivery remains closed")
#else
try check(!SoulGolfLocalSnapshotGatePolicy.permitsOwnerLocalValidation(ownerFieldBuild:false,localValidationEnabled:localSnapshotEnabled,
 projectRef:appInfo["SoulGolfDevelopmentProjectRef"] as? String,signerEnvironment:appInfo["SoulGolfCacheAccessSignerEnvironment"] as? String,
 configuredOwner:appInfo["SoulGolfFieldOwnerUUID"] as? String,member:"SYNTHETIC-MEMBER"),"RELEASE_DOES_NOT_ENABLE_OWNER_DIAGNOSTIC")
#endif
var now:Int64=1800000000000
let course="SYNTHETIC-COURSE",member="SYNTHETIC-MEMBER",device="SYNTHETIC-DEVICE",h=String(repeating:"a",count:64),commit=String(repeating:"b",count:40),fetched=now-500
let permit:[String:Any] = ["schemaVersion":"soulgolf.device-course-cache-permission.v1","publicId":course,"memberScope":member,"installationScope":device,"acquisitionPolicySHA256":h,"associationSourceSHA256":h,"nativeIntegrationCommit":commit,"sourceClass":"STRACKA_INTERNAL","endpoint":"/courses/getCourseGroupDetail","issuedAt":now-1000,"requestNotBefore":now-1000,"requestNotAfter":now+6000,"maximumRetentionMs":SoulGolfDeviceCourseCache.year,"ownerEvidenceRef":"OWNER-DEVICE-CACHE-SECTION1-20261119","termsURL":"https://golfintelligence.com/terms-of-use/","permittedRepresentation":"soulgolf.complete-course-normalized.v1","devicePersistence":true,"serverPersistence":false,"deviceBackup":false,"noAITransfer":true,"paidRequestsAuthorized":0]
let permission=try sign(permit),payload=Data("{\"schemaVersion\":\"soulgolf.complete-course-normalized.v1\",\"publicId\":\"SYNTHETIC-COURSE\",\"name\":\"SYNTHETIC SECRET\",\"holes\":[{\"holeNumber\":1},{\"holeNumber\":2}],\"teeCards\":[{\"courseId\":1,\"teeId\":2},{\"courseId\":1,\"teeId\":3}]}".utf8)
var access:[String:Any] = ["schemaVersion":"soulgolf.course-cache-access.v1","publicId":course,"memberScope":member,"installationScope":device,"sequence":0,"providerUpdateSequence":0,"checkedAt":now-100,"validUntil":now+5000,"subscriptionActive":true,"accountActive":true,"memberActive":true]
let proof=try sign(access)
let receipt:[String:Any] = ["schemaVersion":"soulgolf.device-course-cache-acquisition.v1","publicId":course,"memberScope":member,"installationScope":device,"acquisitionPolicySHA256":h,"associationSourceSHA256":h,"nativeIntegrationCommit":commit,"fetchedAt":fetched,"expiresAt":fetched+SoulGolfDeviceCourseCache.year,"providerUpdateSequence":0,"issuedAt":now-100,"normalizedSHA256":sha(payload),"representation":"soulgolf.complete-course-normalized.v1","permissionSHA256":sha(Data(base64Encoded:permission.payloadBase64)!),"rawBodySHA256":h,"normalizedPayloadBytes":payload.count]
let acquisition=try sign(receipt)
let pinnedCloudKey=SoulGolfDeviceCourseCache.cloudSignerKey(x963Base64: signing.publicKey.x963Representation.base64EncodedString())!
let pinnedCloud=SoulGolfDeviceCourseCache.CloudSignerPin(keyId:try SoulGolfDeviceCourseCache.signerKeyId(pinnedCloudKey),key:pinnedCloudKey)
let syntheticPairingChallenge=try sign(["schemaVersion":"soulgolf.watch-pair-enrollment.challenge.v1","challengeId":"synthetic-challenge-0123456789","memberScope":"SYNTHETIC-MEMBER"])
try check(SoulGolfDeviceCourseCache.verifyPinnedServerSignature(syntheticPairingChallenge,pins:[pinnedCloud]),"WATCH_CHALLENGE_SERVER_PIN")
let unrelatedPairingKey=P256.Signing.PrivateKey()
let unrelatedPairingPublicKey=SoulGolfDeviceCourseCache.cloudSignerKey(x963Base64:unrelatedPairingKey.publicKey.x963Representation.base64EncodedString())!
let unrelatedPairingPin=SoulGolfDeviceCourseCache.CloudSignerPin(keyId:try SoulGolfDeviceCourseCache.signerKeyId(unrelatedPairingPublicKey),key:unrelatedPairingPublicKey)
try check(!SoulGolfDeviceCourseCache.verifyPinnedServerSignature(syntheticPairingChallenge,pins:[unrelatedPairingPin]),"WATCH_CHALLENGE_WRONG_PIN_REJECTED")
try check(!SoulGolfDeviceCourseCache.verifyPinnedServerSignature(syntheticPairingChallenge,pins:[]),"WATCH_CHALLENGE_EMPTY_PINS_FAIL_CLOSED")
func store(_ m:String=member)throws->SoulGolfDeviceCourseCache{try SoulGolfDeviceCourseCache(ca:ca,member:m,installation:device,directory:root.appendingPathComponent("encrypted",isDirectory:true),keychainService:service,now:{now})}
let first=try store();try first.commit(permission:permission,access:proof,signedAcquisition:acquisition,normalized:payload)
let second=try store();let savedProof=try second.restoreAccess(publicId:course);try check(savedProof != nil,"SIGNED_PROOF_RESTART");try check(try second.restore(publicId:course,access:savedProof!)?.normalized==payload,"RESTART")
let files=try FileManager.default.contentsOfDirectory(at:root.appendingPathComponent("encrypted"),includingPropertiesForKeys:nil).filter{$0.pathExtension=="sealed"}
try check(files.count==1,"ONE_FILE");let encrypted=try Data(contentsOf:files[0]);try check(encrypted.range(of:Data("SYNTHETIC SECRET".utf8))==nil,"NO_PLAINTEXT")
let selection=SoulGolfDeviceCourseCache.Selection(courseIdJSON:"1",teeIdJSON:"3",holeNumber:2)
try second.select(publicId:course,access:proof,selection:selection)
try check(try store().restore(publicId:course,access:proof)?.selection?.teeIdJSON == "3","TEE_SELECTION_RESTART")
try check(try Data(contentsOf:files[0]) == encrypted,"SOURCE_HASH_UNCHANGED")
try rejects{try second.select(publicId:course,access:proof,selection:SoulGolfDeviceCourseCache.Selection(courseIdJSON:"1",teeIdJSON:"999",holeNumber:2))}
try rejects{try first.commit(permission:permission,access:proof,signedAcquisition:acquisition,normalized:Data("tampered".utf8))}
let badSignature=SoulGolfDeviceCourseCache.Signed(algorithm:acquisition.algorithm,payloadBase64:acquisition.payloadBase64,signatureBase64:Data(repeating:0,count:70).base64EncodedString())
try rejects{try first.commit(permission:permission,access:proof,signedAcquisition:badSignature,normalized:payload)}
try check(try Data(contentsOf:files[0])==encrypted,"FAILED_CANDIDATE_PRESERVES_EXISTING_ENCRYPTED_CACHE")
first.logout();try rejects{_ = try first.restore(publicId:course,access:proof)}
try check(try store().restore(publicId:course,access:proof)?.normalized==payload,"LOGOUT_RETAINED")
try rejects{_ = try store("OTHER-MEMBER").restore(publicId:course,access:proof)}
now+=5001;try rejects{_ = try second.restore(publicId:course,access:proof)};try check(FileManager.default.fileExists(atPath:files[0].path),"EXPIRED_PROOF_RETAINS")
access["sequence"]=1;access["checkedAt"]=now-1;access["validUntil"]=now+5000;let renewed=try sign(access)
try check(try second.restore(publicId:course,access:renewed)?.normalized==payload,"PROOF_RENEWAL")
var tampered=encrypted;tampered[tampered.count-1]^=1;try tampered.write(to:files[0]);try rejects{_ = try second.restore(publicId:course,access:renewed)};try encrypted.write(to:files[0])
access["sequence"]=2;access["providerUpdateSequence"]=1;try check(try second.restore(publicId:course,access:sign(access)) == nil,"UPDATE_INVALIDATES");try check(!FileManager.default.fileExists(atPath:files[0].path),"UPDATE_PURGE")
func isolated(_ label:String,_ operation:(SoulGolfDeviceCourseCache,()->SoulGolfDeviceCourseCache.Signed)throws->Void)throws{
 let scoped=service+"."+label;defer{SecItemDelete([kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:scoped] as CFDictionary)}
 now=1800000000000
 let value=try SoulGolfDeviceCourseCache(ca:ca,member:member,installation:device,directory:root.appendingPathComponent(label),keychainService:scoped,now:{now})
 try value.commit(permission:permission,access:proof,signedAcquisition:acquisition,normalized:payload)
 try operation(value,{proof})
}
try isolated("retention"){value,_ in now=fetched+SoulGolfDeviceCourseCache.year;var a=access;a["providerUpdateSequence"]=0;a["sequence"]=10;a["checkedAt"]=now-1;a["validUntil"]=now+1000;try rejects{_ = try value.restore(publicId:course,access:sign(a))}}
try isolated("termination"){value,_ in var a=access;a["providerUpdateSequence"]=0;a["sequence"]=10;a["subscriptionActive"]=false;try rejects{_ = try value.restore(publicId:course,access:sign(a))};a["subscriptionActive"]=true;a["sequence"]=11;try rejects{_ = try value.restore(publicId:course,access:sign(a))}}
try isolated("clock"){value,_ in now-=1;try rejects{_ = try value.restore(publicId:course,access:proof)}}

func stonyNormalized(schemaVersion:String="soulgolf.complete-course-normalized.v1")->Data{
 let ids=Array(9_001...9_018)
 let holes=(1...18).map{["holeNumber":$0,"holeId":ids[$0-1]] as [String:Any]}
 let teeHoles:[[String:Any]]=(1...18).map{n in
  let parValue=n%4==0 ? 5:4
  let par:[String:Any]=["providedBy":"STRACKA_GI","value":parValue]
  let distance:[String:Any]=["providedBy":"STRACKA_GI","unit":"yards","value":320+n]
  let facts:[String:Any]=["par":par,"publishedDistance":distance]
  return ["canonicalHoleNumber":n,"holeId":ids[n-1],"facts":facts]
 }
 let teeDistance:[String:Any]=["providedBy":"STRACKA_GI","unit":"yards","value":6500]
 let card:[String:Any]=["courseId":3182,"teeId":497961,"teeName":"White","teeColorType":"White","publishedDistance":teeDistance,"holes":teeHoles]
 let course:[String:Any]=["schemaVersion":schemaVersion,"publicId":"2XS4FGGP","name":"STONY SYNTHETIC","scorecardUnit":["unit":"yards"],"holes":holes,"teeCards":[card]]
 return try! JSONSerialization.data(withJSONObject:course,options:[.sortedKeys])
}
var cloudFixtureAcquisitionHash=String(repeating:"0",count:64)
func cloudFixture(_ label:String,normalized override:Data?=nil)throws->(SoulGolfDeviceCourseCache,SoulGolfDeviceCourseCache.Signed,String,String,Int64,Int64){
 let scoped=service+".cloud."+label;now=1800000000000
 let cache=try SoulGolfDeviceCourseCache(ca:ca,member:member,installation:device,directory:root.appendingPathComponent("cloud-"+label),keychainService:scoped,now:{now})
 var p=permit;p["publicId"]="2XS4FGGP";let pp=try sign(p)
 let stonyPayload=override ?? stonyNormalized()
 let fetched=now-500
 var r=receipt;r["publicId"]="2XS4FGGP";r["fetchedAt"]=fetched;r["expiresAt"]=fetched+SoulGolfDeviceCourseCache.year;r["normalizedSHA256"]=sha(stonyPayload);r["normalizedPayloadBytes"]=stonyPayload.count;r["permissionSHA256"]=sha(Data(base64Encoded:pp.payloadBase64)!)
 let acq=try sign(r);cloudFixtureAcquisitionHash=sha(Data(base64Encoded:acq.payloadBase64)!);var old=access;old["publicId"]="2XS4FGGP";old["sequence"]=0;old["providerUpdateSequence"]=0;old["subscriptionActive"]=true;old["accountActive"]=true;old["memberActive"]=true;old["checkedAt"]=now-100;old["validUntil"]=now+5000
 try cache.commit(permission:pp,access:sign(old),signedAcquisition:acq,normalized:stonyPayload)
 return(cache,pp,sha(Data(base64Encoded:pp.payloadBase64)!),sha(stonyPayload),fetched,fetched+SoulGolfDeviceCourseCache.year)
}
func cloudPayload(_ source:String,_ normalized:String,_ fetched:Int64,_ expires:Int64,_ overrides:[String:Any]=[:])->[String:Any]{
 var v:[String:Any] = ["schemaVersion":"soulgolf.course-cache-access.v2","decision":"allow","purge":false,"signerKeyId":pinnedCloud.keyId,"decisionSequence":10,"bindingRevision":1,"publicId":"2XS4FGGP","memberScope":member,"installationScope":device,"devicePublicKeyX963SHA256":h,"clientCertificateSHA256":h,"sourcePermissionSHA256":source,"normalizedSHA256":normalized,"providerUpdateSequence":0,"checkedAt":now,"courseFetchedAt":fetched,"courseExpiresAt":expires,"providerStatusActive":true,"providerStatusRevision":3,"memberActive":true,"accountActive":true,"deviceActive":true,"memberEntitlementRevision":7,"validUntil":now+2_592_000_000,"renewal":"on-authenticated-foreground-or-online-refresh","providerRequests":0,"serverCoursePayloadPersistence":false]
 overrides.forEach{v[$0.key]=$0.value};return v
}
let (cloudCache,_,sourceHash,stonyHash,stonyFetched,stonyExpiry)=try cloudFixture("allow")
let cloudAllow=try signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["sourceAcquisitionSHA256":cloudFixtureAcquisitionHash]))
try check(try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:cloudAllow,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h),"CLOUD_ALLOW")
let cloudRead=try cloudCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(cloudRead?.record.fetchedAt==stonyFetched && cloudRead?.record.expiresAt==stonyExpiry && cloudRead?.accessValidUntil==now+2_592_000_000,"CLOUD_ALLOW_BINDINGS")
let stonySelection=SoulGolfDeviceCourseCache.Selection(courseIdJSON:"3182",teeIdJSON:"497961",holeNumber:1)
try cloudCache.selectCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h,selection:stonySelection)
// Replacement staging is isolated in a separately encrypted file. It does not
// replace the active cache or advance its existing signed V2 binding.
now=stonyFetched+1000
var replacementPermission:[String:Any]=permit;replacementPermission["publicId"]="2XS4FGGP"
let replacementSignedPermission=try sign(replacementPermission),replacementNormalized=stonyNormalized()
var replacementReceipt=receipt;replacementReceipt["publicId"]="2XS4FGGP";replacementReceipt["fetchedAt"]=now
replacementReceipt["expiresAt"]=now+SoulGolfDeviceCourseCache.year;let replacementExpires=now+SoulGolfDeviceCourseCache.year;replacementReceipt["providerUpdateSequence"]=1
replacementReceipt["normalizedSHA256"]=sha(replacementNormalized);replacementReceipt["normalizedPayloadBytes"]=replacementNormalized.count
replacementReceipt["permissionSHA256"]=sha(Data(base64Encoded:replacementSignedPermission.payloadBase64)!)
replacementReceipt["issuedAt"]=now;replacementReceipt["rawBodySHA256"]=sha(Data("SYNTHETIC RAW SOURCE".utf8))
let replacementAcquisition=try sign(replacementReceipt)
var replacementAccess=access;replacementAccess["publicId"]="2XS4FGGP";replacementAccess["sequence"]=1
replacementAccess["providerUpdateSequence"]=1;replacementAccess["checkedAt"]=now-1;replacementAccess["validUntil"]=now+5000
let replacementSignedAccess=try sign(replacementAccess)
let staged=try cloudCache.stageReplacement(permission:replacementSignedPermission,access:replacementSignedAccess,
 signedAcquisition:replacementAcquisition,normalized:replacementNormalized,pinnedSigners:[pinnedCloud],
 devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(staged["status"] as? String=="candidate-readback-verified" && staged["expectedBindingRevision"] as? Int64==1,"STAGE_READBACK_METADATA")
try check(staged["candidateReadback"] != nil && staged["idempotencyKey"] != nil,"STAGE_SIGNED_CAS_INPUTS")
let pendingStage=cloudCache.pendingReplacement()
try check(pendingStage?["stageId"] as? String==staged["stageId"] as? String && pendingStage?["phase"] as? String=="staged","STAGED_JOURNAL_RESTORES")
let pendingJSON=String(data:try JSONSerialization.data(withJSONObject:pendingStage ?? [:],options:[.sortedKeys]),encoding:.utf8) ?? ""
try check(!pendingJSON.contains("normalizedJSON") && !pendingJSON.contains("courseRows") && !pendingJSON.contains("teeCards") && !pendingJSON.contains("holeId"),"JOURNAL_CONTAINS_NO_COURSE_FACTS")
let unchangedActive=try cloudCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(unchangedActive?.record.normalizedSHA256==stonyHash && unchangedActive?.record.providerUpdateSequence==0,"STAGING_PRESERVES_OLD_CACHE")
try cloudCache.discardReplacement(stageId:staged["stageId"] as! String)
try check(try cloudCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)?.record.normalizedSHA256==stonyHash,"DISCARD_PRESERVES_OLD_CACHE")
let stagedForActivation=try cloudCache.stageReplacement(permission:replacementSignedPermission,access:replacementSignedAccess,
 signedAcquisition:replacementAcquisition,normalized:replacementNormalized,pinnedSigners:[pinnedCloud],
 devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
let nextBindingRevision:Int64=2
let acquisitionDigest=sha(Data(base64Encoded:replacementAcquisition.payloadBase64)!)
let nextDecision=try signCloud(cloudPayload(sha(Data(base64Encoded:replacementSignedPermission.payloadBase64)!),sha(replacementNormalized),now,now+SoulGolfDeviceCourseCache.year,
 ["decisionSequence":11,"bindingRevision":nextBindingRevision,"sourceAcquisitionSHA256":acquisitionDigest,"providerUpdateSequence":1]))
let candidateReadback=try cloudCache.verifyReplacementReadback(stageId:stagedForActivation["stageId"] as! String,signedDecision:nextDecision,
 pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(candidateReadback["status"] as? String=="verified" && candidateReadback["bindingRevision"] as? Int64==nextBindingRevision,"SERVER_V2_CANDIDATE_READBACK")
try check(try cloudCache.activateReplacement(stageId:stagedForActivation["stageId"] as! String,signedDecision:nextDecision,
 pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h),"ACTIVATE_AFTER_SIGNED_READBACK")
let activated=try cloudCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(activated?.record.normalizedSHA256==sha(replacementNormalized) && activated?.record.providerUpdateSequence==1,"ACTIVATED_CACHE_REOPEN")
// First-time member acquisition starts with no encrypted cache file and no V2 binding.
// It uses the distinct create-only registration mode and activates only after signed V2 readback.
let registrationService=service+".first-registration"
defer { SecItemDelete([kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:registrationService] as CFDictionary) }
now=1800000000000
let registrationCache=try SoulGolfDeviceCourseCache(ca:ca,member:member,installation:device,directory:root.appendingPathComponent("first-registration-"+UUID().uuidString),keychainService:registrationService,now:{now})
try check(try !registrationCache.hasLocalCourseFile(publicId:"2XS4FGGP"),"FIRST_REGISTRATION_STARTS_WITHOUT_CACHE")
var registrationPermission=permit;registrationPermission["publicId"]="2XS4FGGP"
registrationPermission["issuedAt"]=now-1000;registrationPermission["requestNotBefore"]=now-1000;registrationPermission["requestNotAfter"]=now+6000
let registrationSignedPermission=try sign(registrationPermission),registrationNormalized=stonyNormalized(),registrationFetched=now-100
var registrationReceipt=receipt;registrationReceipt["publicId"]="2XS4FGGP";registrationReceipt["fetchedAt"]=registrationFetched
registrationReceipt["expiresAt"]=registrationFetched+SoulGolfDeviceCourseCache.year;registrationReceipt["providerUpdateSequence"]=0
registrationReceipt["issuedAt"]=now-50;registrationReceipt["normalizedSHA256"]=sha(registrationNormalized)
registrationReceipt["normalizedPayloadBytes"]=registrationNormalized.count;registrationReceipt["permissionSHA256"]=sha(Data(base64Encoded:registrationSignedPermission.payloadBase64)!)
let registrationAcquisition=try sign(registrationReceipt)
var registrationAccess=access;registrationAccess["publicId"]="2XS4FGGP";registrationAccess["sequence"]=0
registrationAccess["providerUpdateSequence"]=0;registrationAccess["checkedAt"]=now-10;registrationAccess["validUntil"]=now+5000
let registrationSignedAccess=try sign(registrationAccess)
let registrationStage=try registrationCache.stageInitialRegistration(permission:registrationSignedPermission,access:registrationSignedAccess,
 signedAcquisition:registrationAcquisition,normalized:registrationNormalized,pinnedSigners:[pinnedCloud],
 devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(registrationStage["transactionMode"] as? String=="register" && registrationStage["expectedBindingRevision"] as? Int64==0,"FIRST_REGISTRATION_CREATE_ONLY_STAGE")
try check(try !registrationCache.hasLocalCourseFile(publicId:"2XS4FGGP"),"FIRST_REGISTRATION_STAGE_PRESERVES_EMPTY_ACTIVE_CACHE")
let registrationStageId=registrationStage["stageId"] as! String
let registrationPermissionHash=sha(Data(base64Encoded:registrationSignedPermission.payloadBase64)!)
let registrationAcquisitionHash=sha(Data(base64Encoded:registrationAcquisition.payloadBase64)!)
let registrationDecision=try signCloud(cloudPayload(registrationPermissionHash,sha(registrationNormalized),registrationFetched,
 registrationFetched+SoulGolfDeviceCourseCache.year,["bindingRevision":1,"sourceAcquisitionSHA256":registrationAcquisitionHash,"providerUpdateSequence":0]))
let registrationReadback=try registrationCache.verifyReplacementReadback(stageId:registrationStageId,signedDecision:registrationDecision,
 pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(registrationReadback["bindingRevision"] as? Int64==1,"FIRST_REGISTRATION_SIGNED_V2_REVISION_ONE_READBACK")
try check(try registrationCache.activateReplacement(stageId:registrationStageId,signedDecision:registrationDecision,
 pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h),"FIRST_REGISTRATION_ACTIVATES_AFTER_READBACK")
try check(try registrationCache.hasLocalCourseFile(publicId:"2XS4FGGP"),"FIRST_REGISTRATION_ACTIVE_ENCRYPTED_CACHE_EXISTS")
try registrationCache.selectCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h,selection:stonySelection)
let registrationActivated=try registrationCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
try check(registrationActivated?.record.normalizedSHA256==sha(registrationNormalized) && registrationActivated?.normalized==registrationNormalized,"FIRST_REGISTRATION_RESTORES_MATCHING_CANDIDATE")
try rejects{_ = try registrationCache.stageInitialRegistration(permission:registrationSignedPermission,access:registrationSignedAccess,
 signedAcquisition:registrationAcquisition,normalized:registrationNormalized,pinnedSigners:[pinnedCloud],
 devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
let firstRegistrationSnapshot:SoulGolfDirectCacheWatchV3.Snapshot
do { firstRegistrationSnapshot=try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:registrationCache,pinnedSigners:[pinnedCloud],
 memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now) }
catch { throw error }
try check((firstRegistrationSnapshot.courseData["holes"] as? [[String:Any]])?.count==18,"FIRST_REGISTRATION_VALIDATES_ALL_18_HOLES")
now=stonyFetched+1000
for state in ["watch-disconnected","watch-unreachable","watch-powered-off"] {
 let local=try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)
 try check((local.courseData["holes"] as? [[String:Any]])?.count==18,"LOCAL_VALIDATION_INDEPENDENT_OF_\(state.uppercased())")
}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[unrelatedPairingPin],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:"OTHER-MEMBER",installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:"OTHER-DEVICE",phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:String(repeating:"e",count:64),clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now+2_592_000_001)}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3183",teeId:"497961",now:now)}
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cloudCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497962",now:now)}
let malformedPayload=stonyNormalized(schemaVersion:"unrecognized")
let (malformedCache,_,malformedPermissionHash,malformedNormalizedHash,malformedFetched,malformedExpires)=try cloudFixture("malformed",normalized:malformedPayload)
let malformedDecision=try signCloud(cloudPayload(malformedPermissionHash,malformedNormalizedHash,malformedFetched,malformedExpires))
try check(try malformedCache.applyCloudDecision(publicId:"2XS4FGGP",signed:malformedDecision,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h),"MALFORMED_CACHE_ACCESS")
try malformedCache.selectCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h,selection:stonySelection)
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:malformedCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
var malformedFactsObject=try JSONSerialization.jsonObject(with:stonyNormalized()) as! [String:Any]
var malformedCards=malformedFactsObject["teeCards"] as! [[String:Any]],malformedCard=malformedCards[0]
var malformedTeeHoles=malformedCard["holes"] as! [[String:Any]]
malformedTeeHoles.removeLast();malformedCard["holes"]=malformedTeeHoles;malformedCards[0]=malformedCard;malformedFactsObject["teeCards"]=malformedCards
let malformedFactsPayload=try JSONSerialization.data(withJSONObject:malformedFactsObject,options:[.sortedKeys])
let (malformedFactsCache,_,malformedFactsPermission,malformedFactsNormalized,malformedFactsFetched,malformedFactsExpires)=try cloudFixture("malformed-facts",normalized:malformedFactsPayload)
let malformedFactsDecision=try signCloud(cloudPayload(malformedFactsPermission,malformedFactsNormalized,malformedFactsFetched,malformedFactsExpires))
try check(try malformedFactsCache.applyCloudDecision(publicId:"2XS4FGGP",signed:malformedFactsDecision,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h),"MALFORMED_FACTS_CACHE_ACCESS")
try malformedFactsCache.selectCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h,selection:stonySelection)
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:malformedFactsCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
let (expiredCourseCache,_,expiredSource,expiredNormalized,expiredFetched,expiredCourseExpiry)=try cloudFixture("source-expired")
let expiredCourseDecision=try signCloud(cloudPayload(expiredSource,expiredNormalized,expiredFetched,expiredCourseExpiry))
try check(try expiredCourseCache.applyCloudDecision(publicId:"2XS4FGGP",signed:expiredCourseDecision,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h),"EXPIRED_SOURCE_FIXTURE_DECISION")
now=expiredCourseExpiry+1
do {
 _ = try SoulGolfLocalCourseSnapshotValidator.restoreReadOnlyForOwnerDiagnostic(cache:expiredCourseCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,now:now)
 fatalError("READ_ONLY_DIAGNOSTIC_MUST_REJECT_EXPIRED_CACHE")
} catch SoulGolfDeviceCourseCache.Failure.expired { }
do {
 _ = try expiredCourseCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)
 fatalError("READ_ONLY_DIAGNOSTIC_MUST_PRESERVE_EXPIRED_CACHE_RECORD")
} catch SoulGolfDeviceCourseCache.Failure.expired { }
// The normal restoration path is intentionally destructive for an expired
// entitlement. Run it only after proving the owner diagnostic itself preserved
// the encrypted record above.
try rejects{_ = try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:expiredCourseCache,pinnedSigners:[pinnedCloud],memberScope:member,installationScope:device,phonePublicKeySHA256:h,clientCertificateSHA256:h,courseId:"3182",teeId:"497961",now:now)}
now=1800000000000
print("PASS native direct-cache snapshot validator: disconnected, unreachable, powered-off, signed binding, expiry and schema checks")
#if SOULGOLF_OWNER_FIELD_TEST
let receiptMetadata=try cloudCache.ownerEnrollmentReceiptMetadata(now:now)
let ownerUUID="71b11ff0-98a1-4150-8635-af480f17a307",exportKey=P256.Signing.PrivateKey(),exportPoint=exportKey.publicKey.x963Representation
let exportProfile:[String:Any] = ["memberScope":ownerUUID,"installationScope":device,"publicKeyX963SHA256":sha(exportPoint),"clientCertificateSHA256":h,"enrollmentExpiresAt":now+30_000,"caDERBase64":der.base64EncodedString(),"unrelatedPrivateKeyLabel":"MUST_NOT_EXPORT"]
func makeOwnerExport(_ owner:String,_ profile:[String:Any],_ cacheValue:[String:Any])throws->[String:Any]{
 let signed=try sign(profile),signedProfile:[String:Any]=["algorithm":signed.algorithm,"payloadBase64":signed.payloadBase64,"signatureBase64":signed.signatureBase64]
 let envelope=try JSONSerialization.data(withJSONObject:signedProfile,options:[.sortedKeys])
 return try SoulGolfDeviceCourseCache.ownerEnrollmentExportPayload(ownerUUID:owner,profile:profile,x963Point:exportPoint,certificateSHA256:h,certificateNotAfter:now+40_000,provisioningEvidenceSHA256:sha(envelope),enrollmentCADER:der,signedEnrollmentProfile:signedProfile,cache:cacheValue,generatedAt:now)
}
let exportSignedProfile=try sign(exportProfile)
let exportPayload=try makeOwnerExport(ownerUUID,exportProfile,receiptMetadata)
let allowedExportKeys:Set<String>=["schemaVersion","environment","generatedAt","fieldStatus","memberUUID","installationScope","devicePublicKeyX963Base64","devicePublicKeySHA256","clientCertificateSHA256","certificateNotAfter","enrollmentExpiresAt","provisioningEvidenceSHA256","enrollmentCA_DERBase64","enrollmentCA_SHA256","signedEnrollmentProfile","signedEnrollmentProfilePayloadSHA256","publicId","permissionReference","signedPermissionPayloadSHA256","providerAcquisitionSequence","normalizedCacheSHA256","originalFetchedAt","originalExpiresAt"]
try check(Set(exportPayload.keys)==allowedExportKeys,"EXPORT_ALLOWLIST_EXACT")
let exportJSON=String(data:try JSONSerialization.data(withJSONObject:exportPayload,options:[.sortedKeys]),encoding:.utf8)!
try check(!exportJSON.contains("MUST_NOT_EXPORT") && !exportJSON.contains("STONY SYNTHETIC") && !exportJSON.contains("accessToken") && !exportJSON.contains("privateKey"),"EXPORT_FORBIDDEN_FIELDS_ABSENT")
try check(exportPayload["enrollmentCA_DERBase64"] as? String == der.base64EncodedString() && exportPayload["enrollmentCA_SHA256"] as? String == sha(der),"EXPORT_PUBLIC_ENROLLMENT_CA_HASH_BOUND")
try check(exportPayload["signedEnrollmentProfilePayloadSHA256"] as? String == sha(Data(base64Encoded:exportSignedProfile.payloadBase64)!),"EXPORT_SIGNED_PROFILE_PAYLOAD_HASH_BOUND")
try check((exportPayload["fieldStatus"] as? [String:String])?.values.allSatisfy{$0=="verified"}==true,"EXPORT_STATUS_VERIFIED")
try rejects{_ = try makeOwnerExport("a1b2c3d4-e5f6-4789-8123-123456789abc",exportProfile,receiptMetadata)}
var missingProfile=exportProfile;missingProfile.removeValue(forKey:"memberScope")
try rejects{_ = try makeOwnerExport(ownerUUID,missingProfile,receiptMetadata)}
var mismatchedProfile=exportProfile;mismatchedProfile["clientCertificateSHA256"]=String(repeating:"c",count:64)
try rejects{_ = try makeOwnerExport(ownerUUID,mismatchedProfile,receiptMetadata)}
var missingCache=receiptMetadata;missingCache.removeValue(forKey:"signedPermissionPayloadSHA256")
try rejects{_ = try makeOwnerExport(ownerUUID,exportProfile,missingCache)}
var alteredCache=receiptMetadata;alteredCache["originalExpiresAt"]=stonyFetched+SoulGolfDeviceCourseCache.year-1
try rejects{_ = try makeOwnerExport(ownerUUID,exportProfile,alteredCache)}
try check(try cloudCache.ownerEnrollmentReceiptMetadata(now:now)["normalizedCacheSHA256"] as? String==stonyHash,"EXPORT_READ_ONLY_CACHE_REMAINS_VALID")
#endif
now+=1000
try check(try cloudCache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)?.record.expiresAt==replacementExpires,"CLOUD_OFFLINE_LEASE")
try rejects{_ = try cloudCache.restore(publicId:"2XS4FGGP",access:proof)}
let cloudBad=SoulGolfDeviceCourseCache.Signed(algorithm:cloudAllow.algorithm,payloadBase64:cloudAllow.payloadBase64,signatureBase64:Data(repeating:0,count:70).base64EncodedString())
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:cloudBad,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["installationScope":"OTHER-DEVICE"])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(String(repeating:"0",count:64),stonyHash,stonyFetched,stonyExpiry)),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"OTHER-COURSE",signed:cloudAllow,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["validUntil":now+2_592_000_001])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["providerRequests":1])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["memberScope":"OTHER-MEMBER"])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["memberEntitlementRevision":6])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["providerStatusRevision":2])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["decisionSequence":9])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["devicePublicKeyX963SHA256":"0"])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["clientCertificateSHA256":"0"])),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(sourceHash,String(repeating:"1",count:64),stonyFetched,stonyExpiry)),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
let expiredCloud=try signCloud(cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["validUntil":now-1,"checkedAt":now-100,"decisionSequence":11]))
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:expiredCloud,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
let (purgeCache,_,purgeSource,purgeNormalized,purgeFetched,purgeExpiry)=try cloudFixture("purge")
let signedPurge=try signCloud(cloudPayload(purgeSource,purgeNormalized,purgeFetched,purgeExpiry,["decision":"purge","purge":true,"decisionSequence":11,"providerStatusActive":false,"memberActive":false,"validUntil":NSNull(),"reason":"provider-inactive"]))
try check(!(try purgeCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signedPurge,pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)),"SIGNED_PURGE")
try rejects{_ = try purgeCache.restore(publicId:"2XS4FGGP",access:proof)}
let (wrongSignerCache,_,wrongSource,wrongNormalized,wrongFetched,wrongExpiry)=try cloudFixture("wrong-signer")
let otherSigner=P256.Signing.PrivateKey()
let badPin=SoulGolfDeviceCourseCache.cloudSignerKey(x963Base64:otherSigner.publicKey.x963Representation.base64EncodedString())!
let wrongKeyPin=SoulGolfDeviceCourseCache.CloudSignerPin(keyId:try SoulGolfDeviceCourseCache.signerKeyId(badPin),key:badPin)
try rejects{_ = try wrongSignerCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(cloudPayload(wrongSource,wrongNormalized,wrongFetched,wrongExpiry)),pinnedSigners:[wrongKeyPin],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
let wrongClaimedKey=cloudPayload(sourceHash,stonyHash,stonyFetched,stonyExpiry,["signerKeyId":String(repeating:"0",count:64)])
try rejects{_ = try cloudCache.applyCloudDecision(publicId:"2XS4FGGP",signed:signCloud(wrongClaimedKey),pinnedSigners:[pinnedCloud],devicePublicKeyX963SHA256:h,clientCertificateSHA256:h)}
let nonce=String(repeating:"A",count:43),memberUUID="a1b2c3d4-e5f6-4789-8123-123456789abc",message=try SoulGolfDeviceCourseCache.challengeMessage(nonce:nonce,member:memberUUID,installation:device,publicId:"2XS4FGGP",issuedAt:now)
try check(String(data:message,encoding:.utf8)=="soulgolf.device-cache-access-proof.v1\n\(nonce)\n\(memberUUID)\n\(device)\n2XS4FGGP\n\(now)","CHALLENGE_CANONICAL_BYTES")
let privateAttributes:[String:Any]=[kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom,kSecAttrKeySizeInBits as String:256,kSecPrivateKeyAttrs as String:[kSecAttrIsPermanent as String:false]]
let challengePrivate=SecKeyCreateRandomKey(privateAttributes as CFDictionary,nil)!
let challengePublic=SecKeyCopyPublicKey(challengePrivate)!
let deviceSignature=Data(base64Encoded:try SoulGolfDeviceCourseCache.signChallengeMessage(message,privateKey:challengePrivate))!
try check(SecKeyVerifySignature(challengePublic,.ecdsaSignatureMessageX962SHA256,message as CFData,deviceSignature as CFData,nil),"DEVICE_CHALLENGE_SIGNATURE")
try rejects{_ = try SoulGolfDeviceCourseCache.challengeMessage(nonce:"bad",member:member,installation:device,publicId:"2XS4FGGP",issuedAt:now)}
try rejects{_ = try SoulGolfDeviceCourseCache.challengeMessage(nonce:nonce,member:"NOT-A-UUID",installation:device,publicId:"2XS4FGGP",issuedAt:now)}
try check(SoulGolfDeviceCourseCache.cloudSignerKey(x963Base64:nil)==nil,"MISSING_PIN_FAILS_CLOSED")
print("PASS cache restart/encryption/member isolation; V1 proof renew/retention; V2 exact challenge signing, pin and signature verification, binding/revision/high-water checks, bounded lease/offline restore, signed purge and missing-pin fail-closed")

} catch { print("FAIL native synthetic cache: \(String(reflecting:error))"); exit(1) }
