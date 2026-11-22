import Foundation
import Security
import CryptoKit

func keyPair() throws -> (SecKey, SecKey) {
    var error: Unmanaged<CFError>?
    let privateKey = SecKeyCreateRandomKey([kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
        kSecAttrKeySizeInBits as String: 256, kSecAttrIsPermanent as String: false] as CFDictionary, &error)
    guard let privateKey, let publicKey = SecKeyCopyPublicKey(privateKey) else { throw error!.takeRetainedValue() as Error }
    return (privateKey, publicKey)
}
func sign(_ payload: Data, with key: SecKey) throws -> [String: String] {
    var error: Unmanaged<CFError>?
    guard let signature = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, &error) as Data? else { throw error!.takeRetainedValue() as Error }
    return ["algorithm":"ECDSA-SHA256", "payloadBase64":payload.base64EncodedString(), "signatureBase64":signature.base64EncodedString()]
}
func digest(_ data: Data) -> String { SHA256.hash(data: data).map { String(format:"%02x", $0) }.joined() }
func challengeValue(now: Int64, member:String="member-synthetic", phone:String="phone-synthetic", certificate:String=String(repeating:"f",count:64), watch:String="watch-synthetic", round:String="round-synthetic-1") -> [String: Any] {
    ["schemaVersion":"soulgolf.device-local-scorecard-proof-challenge.v1", "challengeId":"challenge-synthetic-0123456789",
     "nonceBase64":Data(repeating:0x21,count:32).base64EncodedString(), "memberScope":member,
     "phoneInstallationScope":phone, "phoneCertificateSHA256":certificate, "watchInstallationScope":watch,
     "pairingBindingSHA256":String(repeating:"a",count:64), "roundId":round, "publicId":"2XS4FGGP",
     "courseId":"2XS4FGGP", "teeId":"blue", "holeId":"hole-1", "sourceNormalizedSHA256":String(repeating:"b",count:64),
     "sourceAccessValidUntil":9_999_999_999_999, "issuedAt":now, "expiresAt":now+30_000]
}
func source(member:String="member-synthetic",normalized:String=String(repeating:"b",count:64),phone:String="phone-synthetic",watch:String="watch-synthetic",round:String="round-synthetic-1",certificate:String=String(repeating:"f",count:64),sourceExpiry:Int64=9_999_999_999_999) -> SoulGolfDeviceLocalScorecardProof.Source {
    .init(memberScope:member, phoneInstallationScope:phone, watchInstallationScope:watch,
          pairingBindingSHA256:String(repeating:"a",count:64), roundId:round, publicId:"2XS4FGGP",
          sourceNormalizedSHA256:normalized, sourcePermissionSHA256:String(repeating:"c",count:64),
          sourceAcquisitionSHA256:String(repeating:"d",count:64), phoneCertificateSHA256:certificate,
          phonePublicKeyX963SHA256:String(repeating:"9",count:64), sourceFetchedAt:1_000, sourceExpiresAt:sourceExpiry,
          accessValidUntil:9_999_999_999_999, courseId:"2XS4FGGP", courseName:"Synthetic Course", teeId:"blue", teeName:"Blue",
          holeId:"hole-1", holeNumber:1, par:4, scorecardDistance:355, distanceUnit:"yd")
}

let now: Int64 = 1_800_000_000_000
let (issuerPrivate,issuerPublic)=try keyPair(),(phonePrivate,phonePublic)=try keyPair()
let challengeBytes=try JSONSerialization.data(withJSONObject:challengeValue(now:now),options:[.sortedKeys])
let signedChallenge=try sign(challengeBytes,with:issuerPrivate)
func issueChallenge(member:String="member-synthetic",phone:String="phone-synthetic",certificate:String=String(repeating:"f",count:64),watch:String="watch-synthetic",round:String="round-synthetic-1") throws -> [String:String] {
    try sign(JSONSerialization.data(withJSONObject:challengeValue(now:now,member:member,phone:phone,certificate:certificate,watch:watch,round:round),options:[.sortedKeys]),with:issuerPrivate)
}
let prepared=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[])
var signingError:Unmanaged<CFError>?
let proofSignature=SecKeyCreateSignature(phonePrivate,.ecdsaSignatureMessageX962SHA256,prepared.payload as CFData,&signingError)! as Data
let envelope:[String:Any] = ["algorithm":"ECDSA-SHA256","payloadBase64":prepared.payload.base64EncodedString(),"signatureBase64":proofSignature.base64EncodedString()]
guard let decoded=SoulGolfDeviceLocalScorecardProof.verify(envelope,phoneKey:phonePublic),
      decoded["sourceNormalizedSHA256"] as? String==source().sourceNormalizedSHA256,
      decoded["serverPersistence"] as? Bool==false,
      decoded["watchPersistence"] as? Bool==false,
      (decoded["expiresAt"] as? Int64 ?? Int64.max)<=source().sourceExpiresAt else { fatalError("valid proof not verified") }

func rejected(_ name:String,_ body:() throws -> Void) {
    do { try body(); fputs("FAIL \(name) accepted\n",stderr); exit(1) }
    catch { print("PASS reject \(name)") }
}
rejected("tampered issuer challenge") {
    var tampered=signedChallenge;tampered["payloadBase64"]=Data(challengeBytes.dropLast()).base64EncodedString()
    _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(),signedChallenge:tampered,issuerKey:issuerPublic,now:now,consumedChallenges:[])
}
rejected("member mismatch") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(member:"member-other"),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("source hash mismatch") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(normalized:String(repeating:"e",count:64)),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("phone installation mismatch") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(phone:"phone-other"),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("Watch installation mismatch") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(watch:"watch-other"),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("round mismatch") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(round:"round-other"),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("certificate mismatch") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(certificate:String(repeating:"0",count:64)),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("expired source authorization") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(sourceExpiry:now-1),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("mismatched signed challenge identity") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(),signedChallenge:try issueChallenge(member:"member-other"),issuerKey:issuerPublic,now:now,consumedChallenges:[]) }
rejected("expired challenge") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now+31_000,consumedChallenges:[]) }
rejected("replayed challenge") { _=try SoulGolfDeviceLocalScorecardProof.prepare(source:source(),signedChallenge:signedChallenge,issuerKey:issuerPublic,now:now,consumedChallenges:[digest(challengeBytes)]) }
var tampered=envelope;tampered["payloadBase64"]=Data(prepared.payload.dropLast()).base64EncodedString()
guard SoulGolfDeviceLocalScorecardProof.verify(tampered,phoneKey:phonePublic)==nil else { fatalError("tampered phone proof verified") }
print("PASS reject tampered phone proof")
guard SoulGolfDeviceLocalScorecardProof.verify(envelope,phoneKey:issuerPublic)==nil else { fatalError("wrong device identity verified") }
print("PASS reject wrong device signing identity")
print("PASS signed device-local proof and no-persistence/expiry claims")
