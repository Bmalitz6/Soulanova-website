import Foundation
import Security
import CryptoKit
do {
let root=URL(fileURLWithPath:CommandLine.arguments[1]),service="com.soulanova.synthetic-cache-test."+UUID().uuidString
// Only this new test namespace is removed; never enrollment/member production services.
defer { SecItemDelete([kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service] as CFDictionary) }
let der=try Data(contentsOf:root.appendingPathComponent("certificate.der")),ca=SecCertificateCreateWithData(nil,der as CFData)!
let signing=try P256.Signing.PrivateKey(pemRepresentation:String(contentsOf:root.appendingPathComponent("signer.pem"),encoding:.utf8))
func sha(_ d:Data)->String{SHA256.hash(data:d).map{String(format:"%02x",$0)}.joined()}
func sign(_ value:[String:Any])throws->SoulGolfDeviceCourseCache.Signed{let data=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys]);return SoulGolfDeviceCourseCache.Signed(algorithm:"ECDSA-SHA256",payloadBase64:data.base64EncodedString(),signatureBase64:try signing.signature(for:data).derRepresentation.base64EncodedString())}
func check(_ v:Bool,_ message:String)throws{if !v{throw NSError(domain:"SYNTHETIC_TEST_"+message,code:1)}}
func rejects(_ body:()throws->Void)throws{do{try body()}catch{return};throw NSError(domain:"SYNTHETIC_EXPECTED_REJECTION",code:1)}
var now:Int64=1800000000000
let course="SYNTHETIC-COURSE",member="SYNTHETIC-MEMBER",device="SYNTHETIC-DEVICE",h=String(repeating:"a",count:64),commit=String(repeating:"b",count:40),fetched=now-500
let permit:[String:Any] = ["schemaVersion":"soulgolf.device-course-cache-permission.v1","publicId":course,"memberScope":member,"installationScope":device,"acquisitionPolicySHA256":h,"associationSourceSHA256":h,"nativeIntegrationCommit":commit,"sourceClass":"STRACKA_INTERNAL","endpoint":"/courses/getCourseGroupDetail","issuedAt":now-1000,"requestNotBefore":now-1000,"requestNotAfter":now+6000,"maximumRetentionMs":SoulGolfDeviceCourseCache.year,"ownerEvidenceRef":"OWNER-DEVICE-CACHE-SECTION1-20261119","termsURL":"https://golfintelligence.com/terms-of-use/","permittedRepresentation":"soulgolf.complete-course-normalized.v1","devicePersistence":true,"serverPersistence":false,"deviceBackup":false,"noAITransfer":true,"paidRequestsAuthorized":0]
let permission=try sign(permit),payload=Data("{\"schemaVersion\":\"soulgolf.complete-course-normalized.v1\",\"publicId\":\"SYNTHETIC-COURSE\",\"name\":\"SYNTHETIC SECRET\",\"holes\":[{\"holeNumber\":1},{\"holeNumber\":2}],\"teeCards\":[{\"courseId\":1,\"teeId\":2},{\"courseId\":1,\"teeId\":3}]}".utf8)
var access:[String:Any] = ["schemaVersion":"soulgolf.course-cache-access.v1","publicId":course,"memberScope":member,"installationScope":device,"sequence":0,"providerUpdateSequence":0,"checkedAt":now-100,"validUntil":now+5000,"subscriptionActive":true,"accountActive":true,"memberActive":true]
let proof=try sign(access)
let receipt:[String:Any] = ["schemaVersion":"soulgolf.device-course-cache-acquisition.v1","publicId":course,"memberScope":member,"installationScope":device,"acquisitionPolicySHA256":h,"associationSourceSHA256":h,"nativeIntegrationCommit":commit,"fetchedAt":fetched,"expiresAt":fetched+SoulGolfDeviceCourseCache.year,"providerUpdateSequence":0,"issuedAt":now-100,"normalizedSHA256":sha(payload),"representation":"soulgolf.complete-course-normalized.v1","permissionSHA256":sha(Data(base64Encoded:permission.payloadBase64)!),"rawBodySHA256":h,"normalizedPayloadBytes":payload.count]
let acquisition=try sign(receipt)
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
print("PASS native encrypted restart/selection, digest/signature/AES tamper, isolation/logout, proof suspend/renewal, retention/termination/update/clock")

} catch { print("FAIL native synthetic cache: \(error)"); exit(1) }
