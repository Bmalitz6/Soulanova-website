import Foundation
import Security
import CryptoKit

// Additive native-only cache. Not exported to JS or mounted by the legacy e66 receiver.
// The host supplies an independently pinned certificate and authenticated member/device scope.
// No API, acquisition, background refresh or logging is implemented here.
final class SoulGolfDeviceCourseCache {
 enum Failure: Error { case closed, suspended, expired, clock, storage }
 struct Signed: Codable {
  let algorithm: String
  let payloadBase64: String
  let signatureBase64: String
  // V2 acquisition receipts are signed by the stable gateway TLS leaf. This
  // optional field keeps existing CA-signed V1 records decodable as-is.
  let signerCertificateChainDERBase64: [String]?
  private enum CodingKeys: String, CodingKey { case algorithm, payloadBase64, signatureBase64, signerCertificateChainDERBase64 }
  init(algorithm: String, payloadBase64: String, signatureBase64: String, signerCertificateChainDERBase64: [String]? = nil) {
   self.algorithm=algorithm;self.payloadBase64=payloadBase64;self.signatureBase64=signatureBase64;self.signerCertificateChainDERBase64=signerCertificateChainDERBase64
  }
  init(from decoder: Decoder) throws {
   let c=try decoder.container(keyedBy:CodingKeys.self)
   algorithm=try c.decode(String.self,forKey:.algorithm);payloadBase64=try c.decode(String.self,forKey:.payloadBase64)
   signatureBase64=try c.decode(String.self,forKey:.signatureBase64);signerCertificateChainDERBase64=try c.decodeIfPresent([String].self,forKey:.signerCertificateChainDERBase64)
  }
 }
 struct Permission: Codable {
  let schemaVersion, publicId, memberScope, installationScope: String
  let acquisitionPolicySHA256, associationSourceSHA256, nativeIntegrationCommit: String
  let sourceClass, endpoint: String
  let issuedAt, requestNotBefore, requestNotAfter, maximumRetentionMs: Int64
  let ownerEvidenceRef, termsURL, permittedRepresentation: String
  let devicePersistence, serverPersistence, deviceBackup, noAITransfer: Bool
  let paidRequestsAuthorized: Int
 }
 struct Access: Codable {
  let schemaVersion, publicId, memberScope, installationScope: String
  let sequence, checkedAt, validUntil, providerUpdateSequence: Int64
  let subscriptionActive, accountActive, memberActive: Bool
 }
 struct CloudDecision: Codable {
  let schemaVersion, decision: String
  let purge: Bool
  let signerKeyId, publicId, memberScope, installationScope, sourcePermissionSHA256: String
  let devicePublicKeyX963SHA256, clientCertificateSHA256, normalizedSHA256: String
  let checkedAt, courseFetchedAt, courseExpiresAt: Int64
  let providerUpdateSequence: Int64
  let providerStatusActive, memberActive, accountActive, deviceActive: Bool
  let providerStatusRevision, memberEntitlementRevision, decisionSequence: Int64
  // Present on signed Development V2 decisions after the metadata-CAS contract
  // extension. Optional decoding preserves compatibility for ordinary reads;
  // replacement operations require a positive value.
  let bindingRevision: Int64?
  let sourceAcquisitionSHA256: String?
  let validUntil: Int64?
  let providerRequests: Int
  let serverCoursePayloadPersistence: Bool
 }
 struct Acquisition: Codable {
  let schemaVersion, publicId, memberScope, installationScope: String
  let acquisitionPolicySHA256, associationSourceSHA256, nativeIntegrationCommit: String
  let fetchedAt, expiresAt, providerUpdateSequence, issuedAt: Int64
  let normalizedSHA256, representation, permissionSHA256, rawBodySHA256: String
  let signerCertificateSHA256: String?
  let normalizedPayloadBytes: Int
 }
 struct Record: Codable {
  let schemaVersion, publicId, memberScope, installationScope: String
  let acquisitionPolicySHA256, associationSourceSHA256: String
  let fetchedAt, expiresAt: Int64
  let normalizedSHA256: String
  let providerUpdateSequence: Int64
  let representation: String
 }
 private struct Stored: Codable { let permission: Signed; let acquisition: Signed; let record: Record; let normalized: Data }
 struct CandidateReadback: Codable {
  let schemaVersion: String
  let fetchedAt, expiresAt, providerUpdateSequence: Int64
  let normalizedSHA256: String
 }
 struct ReplacementCandidate: Codable {
  let schemaVersion: String
  /// `register` is the create-only first binding; `replace` requires an active V2 binding.
  let mode: String
  let stageId, publicId, memberScope, installationScope: String
  let expectedBindingRevision: Int64
  let idempotencyKey: String
  let permission, access, acquisition: Signed
  let record: Record
  let normalized: Data
  private enum CodingKeys:String,CodingKey {case schemaVersion,mode,stageId,publicId,memberScope,installationScope,expectedBindingRevision,idempotencyKey,permission,access,acquisition,record,normalized}
  init(schemaVersion:String,mode:String,stageId:String,publicId:String,memberScope:String,installationScope:String,
       expectedBindingRevision:Int64,idempotencyKey:String,permission:Signed,access:Signed,acquisition:Signed,record:Record,normalized:Data){
   self.schemaVersion=schemaVersion;self.mode=mode;self.stageId=stageId;self.publicId=publicId;self.memberScope=memberScope;self.installationScope=installationScope
   self.expectedBindingRevision=expectedBindingRevision;self.idempotencyKey=idempotencyKey;self.permission=permission;self.access=access;self.acquisition=acquisition;self.record=record;self.normalized=normalized
  }
  init(from decoder:Decoder)throws{
   let c=try decoder.container(keyedBy:CodingKeys.self)
   schemaVersion=try c.decode(String.self,forKey:.schemaVersion);mode=try c.decodeIfPresent(String.self,forKey:.mode) ?? "replace"
   stageId=try c.decode(String.self,forKey:.stageId);publicId=try c.decode(String.self,forKey:.publicId);memberScope=try c.decode(String.self,forKey:.memberScope)
   installationScope=try c.decode(String.self,forKey:.installationScope);expectedBindingRevision=try c.decode(Int64.self,forKey:.expectedBindingRevision)
   idempotencyKey=try c.decode(String.self,forKey:.idempotencyKey);permission=try c.decode(Signed.self,forKey:.permission);access=try c.decode(Signed.self,forKey:.access)
   acquisition=try c.decode(Signed.self,forKey:.acquisition);record=try c.decode(Record.self,forKey:.record);normalized=try c.decode(Data.self,forKey:.normalized)
  }
 }
 struct ReplacementJournal: Codable {
  let schemaVersion: String
  let stageId: String
  var phase: String
  var challengeId: String?
  var signedChallenge: Signed?
  var deviceProof: Signed?
 }
 private struct State: Codable {
  var minimumEntitlementSequence: Int64 = 0
  var minimumUpdateSequence: Int64 = 0
  var minimumMemberEntitlementRevision: Int64 = 0
  var minimumProviderStatusRevision: Int64 = 0
  var minimumCloudDecisionSequence: Int64 = 0
  var lastCloudCheckedAt: Int64 = 0
  var lastTrustedTime: Int64 = 0
  var terminated = false
  init() {}
  private enum CodingKeys: String, CodingKey { case minimumEntitlementSequence, minimumUpdateSequence, minimumMemberEntitlementRevision, minimumProviderStatusRevision, minimumCloudDecisionSequence, lastCloudCheckedAt, lastTrustedTime, terminated }
  init(from decoder: Decoder) throws {
   let values = try decoder.container(keyedBy: CodingKeys.self)
   minimumEntitlementSequence = try values.decodeIfPresent(Int64.self, forKey: .minimumEntitlementSequence) ?? 0
   minimumUpdateSequence = try values.decodeIfPresent(Int64.self, forKey: .minimumUpdateSequence) ?? 0
   minimumMemberEntitlementRevision = try values.decodeIfPresent(Int64.self, forKey: .minimumMemberEntitlementRevision) ?? 0
   minimumProviderStatusRevision = try values.decodeIfPresent(Int64.self, forKey: .minimumProviderStatusRevision) ?? 0
   minimumCloudDecisionSequence = try values.decodeIfPresent(Int64.self, forKey: .minimumCloudDecisionSequence) ?? 0
   lastCloudCheckedAt = try values.decodeIfPresent(Int64.self, forKey: .lastCloudCheckedAt) ?? 0
   lastTrustedTime = try values.decodeIfPresent(Int64.self, forKey: .lastTrustedTime) ?? 0
   terminated = try values.decodeIfPresent(Bool.self, forKey: .terminated) ?? false
  }
 }
 static let year: Int64 = 31_536_000_000
#if SOULGOLF_OWNER_FIELD_TEST
 static func ownerEnrollmentExportPayload(ownerUUID: String, profile: [String: Any], x963Point: Data,
  certificateSHA256: String, certificateNotAfter: Int64, provisioningEvidenceSHA256: String,
  enrollmentCADER: Data, signedEnrollmentProfile: [String: Any],
  cache: [String: Any], generatedAt: Int64) throws -> [String: Any] {
  func hashString(_ value: Any?) -> String? { guard let value = value as? String, sha(value) else { return nil }; return value }
  func integer(_ value: Any?) -> Int64? { (value as? NSNumber)?.int64Value }
  guard uuid(ownerUUID), profile["memberScope"] as? String == ownerUUID,
   let installation = profile["installationScope"] as? String, id(installation),
   let encodedPoint = profile["publicKeyX963SHA256"] as? String, sha(encodedPoint),
   x963Point.count == 65, x963Point.first == 0x04, hash(Data(x963Point)) == encodedPoint,
   hashString(profile["clientCertificateSHA256"]) == certificateSHA256, sha(certificateSHA256),
   let enrollmentExpiresAt = integer(profile["enrollmentExpiresAt"]), enrollmentExpiresAt > generatedAt,
   certificateNotAfter > generatedAt, sha(provisioningEvidenceSHA256),
   !enrollmentCADER.isEmpty, enrollmentCADER.count <= 16384,
   profile["caDERBase64"] as? String == enrollmentCADER.base64EncodedString(),
   let caCertificate = SecCertificateCreateWithData(nil, enrollmentCADER as CFData),
   hash(SecCertificateCopyData(caCertificate) as Data) == hash(enrollmentCADER),
   Set(signedEnrollmentProfile.keys) == Set(["algorithm", "payloadBase64", "signatureBase64"]),
   signedEnrollmentProfile["algorithm"] as? String == "ECDSA-SHA256",
   let signedPayloadBase64 = signedEnrollmentProfile["payloadBase64"] as? String,
   let signedPayload = Data(base64Encoded: signedPayloadBase64), !signedPayload.isEmpty, signedPayload.count <= 16384,
   let signedSignatureBase64 = signedEnrollmentProfile["signatureBase64"] as? String,
   let signedSignature = Data(base64Encoded: signedSignatureBase64), !signedSignature.isEmpty, signedSignature.count <= 256,
   let signedProfileBytes = try? JSONSerialization.data(withJSONObject: signedEnrollmentProfile, options: [.sortedKeys]),
   hash(signedProfileBytes) == provisioningEvidenceSHA256,
   cache["publicId"] as? String == "2XS4FGGP",
   let permissionReference = cache["permissionReference"] as? String, permissionReference == "OWNER-DEVICE-CACHE-SECTION1-20261119",
   let permissionSHA = hashString(cache["signedPermissionPayloadSHA256"]),
   let sequence = integer(cache["providerAcquisitionSequence"]), sequence >= 0,
   let normalizedSHA = hashString(cache["normalizedCacheSHA256"]),
   let fetchedAt = integer(cache["originalFetchedAt"]), fetchedAt >= 0,
   fetchedAt <= Int64.max - year,
   let expiresAt = integer(cache["originalExpiresAt"]), expiresAt == fetchedAt + year, expiresAt > generatedAt else { throw Failure.closed }
  let fields = ["memberUUID", "installationScope", "devicePublicKeyX963Base64", "devicePublicKeySHA256", "clientCertificateSHA256", "certificateNotAfter", "enrollmentExpiresAt", "provisioningEvidenceSHA256", "enrollmentCA_DERBase64", "enrollmentCA_SHA256", "signedEnrollmentProfile", "signedEnrollmentProfilePayloadSHA256", "publicId", "permissionReference", "signedPermissionPayloadSHA256", "providerAcquisitionSequence", "normalizedCacheSHA256", "originalFetchedAt", "originalExpiresAt"]
  return [
   "schemaVersion": "soulgolf.owner-device-enrollment-export.v2",
   "environment": "development-owner-field-test",
   "generatedAt": generatedAt,
   "fieldStatus": Dictionary(uniqueKeysWithValues: fields.map { ($0, "verified") }),
   "memberUUID": ownerUUID,
   "installationScope": installation,
   "devicePublicKeyX963Base64": x963Point.base64EncodedString(),
   "devicePublicKeySHA256": encodedPoint,
   "clientCertificateSHA256": certificateSHA256,
   "certificateNotAfter": certificateNotAfter,
   "enrollmentExpiresAt": enrollmentExpiresAt,
   "provisioningEvidenceSHA256": provisioningEvidenceSHA256,
   "enrollmentCA_DERBase64": enrollmentCADER.base64EncodedString(),
   "enrollmentCA_SHA256": hash(enrollmentCADER),
   "signedEnrollmentProfile": signedEnrollmentProfile,
   "signedEnrollmentProfilePayloadSHA256": hash(signedPayload),
   "publicId": "2XS4FGGP",
   "permissionReference": permissionReference,
   "signedPermissionPayloadSHA256": permissionSHA,
   "providerAcquisitionSequence": sequence,
   "normalizedCacheSHA256": normalizedSHA,
   "originalFetchedAt": fetchedAt,
   "originalExpiresAt": expiresAt,
  ]
 }
#endif
 private let ca: SecCertificate, member: String, installation: String, directory: URL, service: String
 private let sourceHost: String?, sourceLeafSHA256: String?
 private let sourceTrustRootForTest: SecCertificate?
 private static let sharedMutex = NSRecursiveLock()
 private let mutex = SoulGolfDeviceCourseCache.sharedMutex
 private var locked = false
 private let currentTime: () -> Int64
 init(ca: SecCertificate, member: String, installation: String, directory: URL, keychainService: String,
      sourceOrigin: String? = nil, sourceLeafSHA256: String? = nil, sourceTrustRootForTest: SecCertificate? = nil,
      now: @escaping () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }) throws {
  guard Self.id(member), Self.id(installation), directory.isFileURL, !keychainService.isEmpty else { throw Failure.closed }
  #if !SOULGOLF_OWNER_FIELD_TEST
  guard sourceTrustRootForTest == nil else { throw Failure.closed }
  #endif
  self.ca = ca; self.member = member; self.installation = installation; self.directory = directory; self.service = keychainService; self.currentTime = now
  self.sourceTrustRootForTest = sourceTrustRootForTest
  if let sourceOrigin, let url = URL(string: sourceOrigin), url.scheme == "https", url.host == "golf-dev.soulanova.com", url.port == nil || url.port == 443,
     url.path.isEmpty || url.path == "/", url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
     let sourceLeafSHA256, Self.sha(sourceLeafSHA256) {
   self.sourceHost = url.host; self.sourceLeafSHA256 = sourceLeafSHA256
  } else { self.sourceHost = nil; self.sourceLeafSHA256 = nil }
  #if os(iOS)
  let directoryAttributes: [FileAttributeKey: Any] = [.protectionKey: FileProtectionType.complete, .posixPermissions: 0o700]
  #else
  // NSFileProtection is an iOS data-protection feature. Keep host-side
  // synthetic cache tests private without asking macOS to apply that flag.
  let directoryAttributes: [FileAttributeKey: Any] = [.posixPermissions: 0o700]
  #endif
  try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: directoryAttributes)
  var root = directory; var values = URLResourceValues(); values.isExcludedFromBackup = true; try root.setResourceValues(values)
 }
 private static func id(_ value: String) -> Bool { value.range(of: "^[-A-Za-z0-9_]{1,150}$", options: .regularExpression) != nil }
 private static func uuid(_ value:String)->Bool { value.range(of:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$",options:.regularExpression) != nil }
 private static func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
 /// Validate the gateway-signed acquisition receipt. The CA-signed profile
 /// pins the leaf; platform PKI validates its chain and hostname. During the
 /// HTTP response, `expectedPeerLeafDER` additionally binds this receipt to
 /// the actual TLS peer that delivered the course.
 static func verifyTLSLeafAcquisition(_ signed: Signed, host: String, expectedLeafSHA256: String,
                                      expectedPeerLeafDER: Data? = nil,
                                      now: Int64 = Int64(Date().timeIntervalSince1970 * 1000),
                                      trustedRootForTest: SecCertificate? = nil) throws -> Acquisition {
  guard signed.algorithm == "ECDSA-SHA256-TLS-LEAF-V2", host == "golf-dev.soulanova.com",
        Self.sha(expectedLeafSHA256), let encodedChain = signed.signerCertificateChainDERBase64,
        (1...5).contains(encodedChain.count), encodedChain.allSatisfy({ $0.utf8.count <= 24_000 }) else { throw Failure.closed }
  var chainDER = [Data](); chainDER.reserveCapacity(encodedChain.count)
  for item in encodedChain { guard let der = Data(base64Encoded: item), !der.isEmpty, der.count <= 16_384 else { throw Failure.closed }; chainDER.append(der) }
  guard let leafDER = chainDER.first, Self.hash(leafDER) == expectedLeafSHA256,
        expectedPeerLeafDER == nil || expectedPeerLeafDER == leafDER,
        let payload = Data(base64Encoded: signed.payloadBase64), !payload.isEmpty, payload.count <= 16_384,
        let signature = Data(base64Encoded: signed.signatureBase64), !signature.isEmpty, signature.count <= 256,
        let leaf = SecCertificateCreateWithData(nil, leafDER as CFData), let key = SecCertificateCopyKey(leaf) else { throw Failure.closed }
  let attributes = SecKeyCopyAttributes(key) as? [String: Any] ?? [:]
  guard attributes[kSecAttrKeyType as String] as? String == (kSecAttrKeyTypeECSECPrimeRandom as String),
        (attributes[kSecAttrKeySizeInBits as String] as? NSNumber)?.intValue == 256,
        SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil) else { throw Failure.closed }
  let certificates = try chainDER.map { der -> SecCertificate in
   guard let certificate = SecCertificateCreateWithData(nil, der as CFData) else { throw Failure.closed }
   return certificate
  }
  var trust: SecTrust?
  guard SecTrustCreateWithCertificates(certificates as CFArray, SecPolicyCreateSSL(true, host as CFString), &trust) == errSecSuccess,
        let trust else { throw Failure.closed }
  #if SOULGOLF_OWNER_FIELD_TEST
  if let trustedRootForTest {
   guard SecTrustSetAnchorCertificates(trust, [trustedRootForTest] as CFArray) == errSecSuccess,
         SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess else { throw Failure.closed }
  }
  #else
  guard trustedRootForTest == nil else { throw Failure.closed }
  #endif
  guard SecTrustEvaluateWithError(trust, nil) else { throw Failure.closed }
  guard let object = try JSONSerialization.jsonObject(with: payload) as? [String: Any],
        Set(object.keys) == Set(["schemaVersion","publicId","memberScope","installationScope","acquisitionPolicySHA256","associationSourceSHA256","fetchedAt","expiresAt","normalizedSHA256","providerUpdateSequence","representation","issuedAt","permissionSHA256","rawBodySHA256","normalizedPayloadBytes","nativeIntegrationCommit","signerCertificateSHA256"]) else { throw Failure.closed }
  let value = try JSONDecoder().decode(Acquisition.self, from: payload)
  guard value.schemaVersion == "soulgolf.course-device-cache-acquisition.v2",
        value.signerCertificateSHA256 == expectedLeafSHA256,
        value.issuedAt >= value.fetchedAt, value.issuedAt <= now else { throw Failure.closed }
  return value
 }
 private static func sha(_ value: String) -> Bool { value.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil }
 private func name(_ publicId: String) throws -> String {
  guard Self.id(publicId) else { throw Failure.closed }
  return Self.hash(Data([member, installation, publicId].joined(separator: "\n").utf8))
 }
 private func url(_ id: String) throws -> URL { directory.appendingPathComponent(try name(id)).appendingPathExtension("sealed") }
 func hasLocalCourseFile(publicId:String)throws->Bool{
  mutex.lock();defer{mutex.unlock()};guard !locked else{throw Failure.closed}
  return FileManager.default.fileExists(atPath:try url(publicId).path)
 }
 private func replacementURL(_ stageId:String)throws->URL{
  guard UUID(uuidString:stageId) != nil else{throw Failure.closed}
  return directory.appendingPathComponent("replacement-"+Self.hash(Data(stageId.utf8))).appendingPathExtension("candidate")
 }
 private func replacementBackupURL(_ stageId:String)throws->URL{
  guard UUID(uuidString:stageId) != nil else{throw Failure.closed}
  return directory.appendingPathComponent("replacement-backup-"+Self.hash(Data(stageId.utf8))).appendingPathExtension("sealed")
 }
 private func replacementKeyAccount(_ stageId:String)throws->String{"replacement-key-"+Self.hash(Data((try name("2XS4FGGP")+"\n"+stageId).utf8))}
 private func replacementJournalAccount()throws->String{"replacement-journal-"+Self.hash(Data(try name("2XS4FGGP").utf8))}
 private func readReplacementJournal()throws->ReplacementJournal?{
  guard let data=try readKeychain(try replacementJournalAccount()) else{return nil}
  let value=try JSONDecoder().decode(ReplacementJournal.self,from:data)
  guard value.schemaVersion=="soulgolf.device-course-cache-replacement-journal.v1",UUID(uuidString:value.stageId) != nil,
        ["staged","proof-ready","commit-uncertain"].contains(value.phase) else{throw Failure.closed}
  return value
 }
 private func writeReplacementJournal(_ value:ReplacementJournal)throws{
  guard try JSONEncoder().encode(value).count<=8192 else{throw Failure.storage}
  try writeKeychain(try JSONEncoder().encode(value),try replacementJournalAccount())
 }
 private func replacementKey(_ stageId:String,create:Bool)throws->SymmetricKey{
  let account=try replacementKeyAccount(stageId)
  if let bytes=try readKeychain(account){guard bytes.count==32 else{throw Failure.storage};return SymmetricKey(data:bytes)}
  guard create else{throw Failure.storage};let value=SymmetricKey(size:.bits256)
  try writeKeychain(value.withUnsafeBytes{Data($0)},account);return value
 }
 private func query(_ account: String) -> [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account, kSecAttrSynchronizable as String: false] }
 private func readKeychain(_ account: String) throws -> Data? {
  var q = query(account); q[kSecReturnData as String] = true; q[kSecMatchLimit as String] = kSecMatchLimitOne
  var result: CFTypeRef?; let status = SecItemCopyMatching(q as CFDictionary, &result)
  if status == errSecItemNotFound { return nil }
  guard status == errSecSuccess, let data = result as? Data else { throw Failure.storage }; return data
 }
 private func deleteKeychain(_ account:String)throws{
  let status=SecItemDelete(query(account) as CFDictionary)
  guard status==errSecSuccess || status==errSecItemNotFound else{throw Failure.storage}
 }
 private func writeKeychain(_ data: Data, _ account: String) throws {
  let attributes: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
  let status = SecItemUpdate(query(account) as CFDictionary, attributes as CFDictionary)
  if status == errSecItemNotFound { guard SecItemAdd(query(account).merging(attributes) { _, b in b } as CFDictionary, nil) == errSecSuccess else { throw Failure.storage } }
  else if status != errSecSuccess { throw Failure.storage }
 }
 static func cloudSignerKey(x963Base64: String?) -> SecKey? {
  guard let value = x963Base64, let data = Data(base64Encoded: value), data.count == 65, data.first == 0x04 else { return nil }
  let attributes: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeyClass as String: kSecAttrKeyClassPublic, kSecAttrKeySizeInBits as String: 256]
  return SecKeyCreateWithData(data as CFData, attributes as CFDictionary, nil)
 }
 struct CloudSignerPin { let keyId:String; let key:SecKey }
 /// Verifies a signed Development server envelope against the explicitly
 /// configured environment pin set. This is intentionally separate from the
 /// enrollment CA, which authenticates the device profile and provider path.
 static func verifyPinnedServerSignature(_ signed:Signed,pins:[CloudSignerPin])->Bool {
  guard signed.algorithm=="ECDSA-SHA256",!pins.isEmpty,
        let payload=Data(base64Encoded:signed.payloadBase64),!payload.isEmpty,payload.count<=32768,
        let signature=Data(base64Encoded:signed.signatureBase64),!signature.isEmpty,signature.count<=256 else{return false}
  return pins.contains{SecKeyVerifySignature($0.key,.ecdsaSignatureMessageX962SHA256,payload as CFData,signature as CFData,nil)}
 }
 static func trustedCloudSignerPins(_ entries:Any?, environment:Any?) -> [CloudSignerPin] {
  #if SOULGOLF_OWNER_FIELD_TEST
  guard environment as? String == "development-owner-field-test" else { return [] }
  return cloudSignerPins(entries)
  #else
  return []
  #endif
 }
 static func cloudSignerPins(_ entries:Any?) -> [CloudSignerPin] {
  guard let entries=entries as? [[String:Any]],entries.count<=4 else{return []}
  return entries.compactMap { entry in
   guard let id=entry["keyId"] as? String,id.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
    let key=cloudSignerKey(x963Base64:entry["publicKeyX963Base64"] as? String), (try? signerKeyId(key))==id else{return nil}
   return CloudSignerPin(keyId:id,key:key)
  }
 }
 static func signerKeyId(_ key:SecKey)throws->String {
  guard let point=SecKeyCopyExternalRepresentation(key,nil) as Data?,point.count==65,point.first==0x04 else{throw Failure.closed}
  // DER SubjectPublicKeyInfo prefix for id-ecPublicKey / prime256v1.
  let prefix=Data([0x30,0x59,0x30,0x13,0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07,0x03,0x42,0x00])
  return hash(prefix+point)
 }
 static func challengeMessage(nonce: String, member: String, installation: String, publicId: String, issuedAt: Int64) throws -> Data {
  let base64=nonce.replacingOccurrences(of:"-",with:"+").replacingOccurrences(of:"_",with:"/")
  guard nonce.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil,
   let nonceBytes=Data(base64Encoded:base64+"="),nonceBytes.count==32,
   uuid(member), id(installation), publicId == "2XS4FGGP", issuedAt >= 0 else { throw Failure.closed }
  return Data("soulgolf.device-cache-access-proof.v1\n\(nonce)\n\(member)\n\(installation)\n\(publicId)\n\(issuedAt)".utf8)
 }
 static func signChallenge(nonce: String, member: String, installation: String, publicId: String, issuedAt: Int64, identity: SecIdentity) throws -> String {
  let message = try challengeMessage(nonce: nonce, member: member, installation: installation, publicId: publicId, issuedAt: issuedAt)
  var privateKey: SecKey?
  guard SecIdentityCopyPrivateKey(identity, &privateKey) == errSecSuccess, let privateKey else { throw Failure.closed }
  return try signChallengeMessage(message,privateKey:privateKey)
 }
 static func signChallengeMessage(_ message:Data,privateKey:SecKey)throws->String{
  guard SecKeyIsAlgorithmSupported(privateKey, .sign, .ecdsaSignatureMessageX962SHA256),
   let signature = SecKeyCreateSignature(privateKey, .ecdsaSignatureMessageX962SHA256, message as CFData, nil) as Data? else { throw Failure.closed }
  return signature.base64EncodedString()
 }
 private func key(_ id: String, create: Bool) throws -> SymmetricKey {
  let account = "key-" + (try name(id))
  if let data = try readKeychain(account) { guard data.count == 32 else { throw Failure.storage }; return SymmetricKey(data: data) }
  guard create else { throw Failure.storage }; let key = SymmetricKey(size: .bits256)
  try writeKeychain(key.withUnsafeBytes { Data($0) }, account); return key
 }
 private func state(_ id: String) throws -> State {
  guard let bytes = try readKeychain("state-" + name(id)) else { return State() }
  return try JSONDecoder().decode(State.self, from: bytes)
 }
 private func save(_ value: State, _ id: String) throws { try writeKeychain(JSONEncoder().encode(value), "state-" + name(id)) }
 private func cloudStored(_ id: String) throws -> Stored? {
  let file = try url(id)
  guard FileManager.default.fileExists(atPath: file.path) else { return nil }
  let values = try file.resourceValues(forKeys: [.fileSizeKey, .isSymbolicLinkKey])
  guard values.isSymbolicLink != true, (values.fileSize ?? Int.max) <= 24_000_000 else { throw Failure.closed }
  let box = try AES.GCM.SealedBox(combined: Data(contentsOf: file))
  let bytes = try AES.GCM.open(box, using: key(id, create: false), authenticating: Data(name(id).utf8))
  let stored = try JSONDecoder().decode(Stored.self, from: bytes), p = try permission(stored.permission), r = stored.record
  let a = try acquisition(stored.acquisition, permission: p, signedPermission: stored.permission, normalized: stored.normalized)
  guard r.schemaVersion == "soulgolf.course-device-cache-record.v1", r.fetchedAt == a.fetchedAt, r.expiresAt == a.expiresAt, r.providerUpdateSequence == a.providerUpdateSequence,
   p.publicId == id, r.publicId == id, r.memberScope == member, r.installationScope == installation,
   r.acquisitionPolicySHA256 == p.acquisitionPolicySHA256, r.associationSourceSHA256 == p.associationSourceSHA256,
   r.representation == p.permittedRepresentation, r.fetchedAt >= p.requestNotBefore, r.fetchedAt < p.requestNotAfter,
   r.expiresAt == r.fetchedAt + Self.year, r.normalizedSHA256 == Self.hash(stored.normalized), stored.normalized.count <= 16_777_216 else { throw Failure.closed }
  return stored
 }
#if SOULGOLF_OWNER_FIELD_TEST
 // Read-only, allow-listed metadata for the owner enrollment export. The
 // encrypted course body is opened only to verify its digest; it is never
 // returned from this method.
 func ownerEnrollmentReceiptMetadata(now: Int64) throws -> [String: Any] {
  mutex.lock(); defer { mutex.unlock() }
  guard !locked, let stored = try cloudStored("2XS4FGGP") else { throw Failure.closed }
  let p = try permission(stored.permission)
  let a = try acquisition(stored.acquisition, permission: p, signedPermission: stored.permission, normalized: stored.normalized)
  let record = stored.record
  guard p.publicId == "2XS4FGGP", p.memberScope == member, p.installationScope == installation,
   a.publicId == record.publicId, a.memberScope == member, a.installationScope == installation,
   a.fetchedAt == record.fetchedAt, a.expiresAt == record.expiresAt,
   a.providerUpdateSequence == record.providerUpdateSequence,
   record.normalizedSHA256 == Self.hash(stored.normalized),
   record.fetchedAt <= Int64.max - Self.year,
   record.expiresAt == record.fetchedAt + Self.year, record.expiresAt > now else { throw Failure.closed }
  let permissionBytes = Data(base64Encoded: stored.permission.payloadBase64)!
  return [
   "publicId": "2XS4FGGP",
   "permissionReference": p.ownerEvidenceRef,
   "signedPermissionPayloadSHA256": Self.hash(permissionBytes),
   "providerAcquisitionSequence": a.providerUpdateSequence,
   "normalizedCacheSHA256": record.normalizedSHA256,
   "originalFetchedAt": record.fetchedAt,
   "originalExpiresAt": record.expiresAt,
  ]
 }
#endif
 private func verify<T: Decodable>(_ signed: Signed, _: T.Type) throws -> T {
  guard signed.algorithm == "ECDSA-SHA256", signed.payloadBase64.count <= 32768, signed.signatureBase64.count <= 256,
   let data = Data(base64Encoded: signed.payloadBase64), data.count <= 16384, let signature = Data(base64Encoded: signed.signatureBase64),
   let key = SecCertificateCopyKey(ca), SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, data as CFData, signature as CFData, nil) else { throw Failure.closed }
  return try JSONDecoder().decode(T.self, from: data)
 }
 private func permission(_ signed: Signed) throws -> Permission {
  let p = try verify(signed, Permission.self)
  let baseKeys:Set<String>=["schemaVersion","publicId","memberScope","installationScope","acquisitionPolicySHA256","associationSourceSHA256","nativeIntegrationCommit","sourceClass","endpoint","issuedAt","requestNotBefore","requestNotAfter","maximumRetentionMs","ownerEvidenceRef","termsURL","permittedRepresentation","devicePersistence","serverPersistence","deviceBackup","noAITransfer","paidRequestsAuthorized"]
  guard let payloadData=Data(base64Encoded:signed.payloadBase64),let object=try JSONSerialization.jsonObject(with:payloadData) as? [String:Any] else{throw Failure.closed}
  let hasAttribution=object.keys.contains("attribution") || object.keys.contains("attributionSourceEvidenceSHA256")
  let expectedKeys=hasAttribution ? baseKeys.union(["attribution","attributionSourceEvidenceSHA256"]):baseKeys
  guard Set(object.keys)==expectedKeys else{throw Failure.closed}
  if hasAttribution {
   guard let attribution=object["attribution"] as? [String:Any],Set(attribution.keys)==Set(["providerName","disclosure"]),
         let providerName=attribution["providerName"] as? String,!providerName.isEmpty,providerName.count<=150,
         let disclosure=attribution["disclosure"] as? String,!disclosure.isEmpty,disclosure.count<=300,
         !providerName.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)}),
         !disclosure.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)}),
         let evidence=object["attributionSourceEvidenceSHA256"] as? String,Self.sha(evidence) else{throw Failure.closed}
  }
  guard p.schemaVersion == "soulgolf.device-course-cache-permission.v1", Self.id(p.publicId), p.memberScope == member, p.installationScope == installation,
   Self.sha(p.acquisitionPolicySHA256), Self.sha(p.associationSourceSHA256), p.nativeIntegrationCommit.range(of: "^[a-f0-9]{40}$", options: .regularExpression) != nil,
   p.sourceClass == "STRACKA_INTERNAL", p.endpoint == "/courses/getCourseGroupDetail", p.issuedAt >= 0, p.requestNotBefore >= p.issuedAt,
   p.requestNotAfter > p.requestNotBefore, p.requestNotAfter - p.requestNotBefore <= 1_800_000, p.requestNotAfter <= 9_007_199_254_740_991 - Self.year,
   p.maximumRetentionMs == Self.year, p.ownerEvidenceRef == "OWNER-DEVICE-CACHE-SECTION1-20261119", p.termsURL == "https://golfintelligence.com/terms-of-use/",
   p.permittedRepresentation == "soulgolf.complete-course-normalized.v1", p.devicePersistence, !p.serverPersistence, !p.deviceBackup, p.noAITransfer, p.paidRequestsAuthorized == 0 else { throw Failure.closed }
  return p
 }
 func validateReplacementPermission(_ signed:Signed)throws->Permission{
  mutex.lock();defer{mutex.unlock()};guard !locked else{throw Failure.closed};return try permission(signed)
 }
 private func authorize(_ signed: Signed, id: String, state: inout State, now: Int64) throws {
  guard now >= state.lastTrustedTime else { throw Failure.clock }
  guard !state.terminated else { throw Failure.closed }
  let a = try verify(signed, Access.self)
  guard a.schemaVersion == "soulgolf.course-cache-access.v1", a.publicId == id, a.memberScope == member, a.installationScope == installation,
   a.sequence >= state.minimumEntitlementSequence, a.sequence >= 0, a.providerUpdateSequence >= state.minimumUpdateSequence, a.checkedAt >= 0, a.checkedAt <= now, a.validUntil > a.checkedAt else { throw Failure.closed }
  state.minimumEntitlementSequence = a.sequence; state.lastTrustedTime = now
  if a.providerUpdateSequence > state.minimumUpdateSequence { state.minimumUpdateSequence = a.providerUpdateSequence; try save(state, id); try removeFile(id) }
  if !a.subscriptionActive || !a.accountActive || !a.memberActive {
   state.terminated = true; try save(state, id); try removeFile(id); throw Failure.closed
  }
  try save(state, id)
  // An expired active proof suspends reading; it does not delete retained data.
  guard a.validUntil > now else { throw Failure.suspended }
  try writeKeychain(JSONEncoder().encode(signed),"access-" + name(id))
 }
 private func removeFile(_ id: String) throws { for file in [try url(id), try url(id).appendingPathExtension("selection")] { if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) } } }
 private func acquisition(_ signed: Signed, permission p: Permission, signedPermission: Signed, normalized: Data) throws -> Acquisition {
  let a: Acquisition
  if signed.algorithm == "ECDSA-SHA256-TLS-LEAF-V2" {
   guard let sourceHost, let sourceLeafSHA256 else { throw Failure.closed }
   a = try Self.verifyTLSLeafAcquisition(signed, host: sourceHost, expectedLeafSHA256: sourceLeafSHA256,
                                        now: currentTime(), trustedRootForTest: sourceTrustRootForTest)
  } else { a = try verify(signed, Acquisition.self) }
  guard let permissionBytes = Data(base64Encoded: signedPermission.payloadBase64),
   ["soulgolf.device-course-cache-acquisition.v1", "soulgolf.course-device-cache-acquisition.v2"].contains(a.schemaVersion),
   (a.schemaVersion != "soulgolf.course-device-cache-acquisition.v2" || (a.signerCertificateSHA256 == sourceLeafSHA256 && signed.algorithm == "ECDSA-SHA256-TLS-LEAF-V2")),
   a.publicId == p.publicId, a.memberScope == member, a.installationScope == installation,
   a.acquisitionPolicySHA256 == p.acquisitionPolicySHA256, a.associationSourceSHA256 == p.associationSourceSHA256,
   a.nativeIntegrationCommit == p.nativeIntegrationCommit, a.permissionSHA256 == Self.hash(permissionBytes), Self.sha(a.rawBodySHA256),
   a.fetchedAt >= p.requestNotBefore, a.fetchedAt < p.requestNotAfter, a.expiresAt == a.fetchedAt + Self.year,
   a.issuedAt >= a.fetchedAt, a.issuedAt < p.requestNotAfter, a.providerUpdateSequence >= 0,
   a.representation == p.permittedRepresentation, a.normalizedPayloadBytes == normalized.count, !normalized.isEmpty,
   normalized.count <= 16_777_216, a.normalizedSHA256 == Self.hash(normalized) else { throw Failure.closed }
  return a
 }
 func commit(permission signed: Signed, access: Signed, signedAcquisition: Signed, normalized: Data) throws {
  mutex.lock(); defer { mutex.unlock() }
  guard !locked else { throw Failure.closed }
  let p = try permission(signed), a = try acquisition(signedAcquisition, permission: p, signedPermission: signed, normalized: normalized), now = currentTime()
  var s = try state(p.publicId)
  try authorize(access, id: p.publicId, state: &s, now: now)
  guard now >= a.issuedAt, now < p.requestNotAfter, a.providerUpdateSequence == s.minimumUpdateSequence else { throw Failure.closed }
  let record = Record(schemaVersion: "soulgolf.course-device-cache-record.v1", publicId: p.publicId, memberScope: member, installationScope: installation,
   acquisitionPolicySHA256: p.acquisitionPolicySHA256, associationSourceSHA256: p.associationSourceSHA256, fetchedAt: a.fetchedAt, expiresAt: a.fetchedAt + Self.year,
   normalizedSHA256: a.normalizedSHA256, providerUpdateSequence: a.providerUpdateSequence, representation: p.permittedRepresentation)
  let bytes = try JSONEncoder().encode(Stored(permission: signed, acquisition: signedAcquisition, record: record, normalized: normalized))
  guard let sealed = try AES.GCM.seal(bytes, using: key(p.publicId, create: true), authenticating: Data(name(p.publicId).utf8)).combined else { throw Failure.storage }
  var file = try url(p.publicId)
  #if os(iOS)
  try sealed.write(to: file, options: [.atomic, .completeFileProtection])
  #else
  try sealed.write(to: file, options: [.atomic])
  #endif
  try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
  var values = URLResourceValues(); values.isExcludedFromBackup = true; try file.setResourceValues(values)
 }
 /// Creates an encrypted replacement beside the active cache. It deliberately does
 /// not advance monotonic state, replace the active file, or persist the new access
 /// lease. The server binding remains the authority until its metadata CAS succeeds.
 func stageReplacement(permission signedPermission:Signed, access signedAccess:Signed,
                       signedAcquisition:Signed, normalized:Data, pinnedSigners:[CloudSignerPin],
                       devicePublicKeyX963SHA256:String, clientCertificateSHA256:String)throws->[String:Any]{
  try stageCandidate(mode:"replace",permission:signedPermission,access:signedAccess,signedAcquisition:signedAcquisition,normalized:normalized,
   pinnedSigners:pinnedSigners,devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256)
 }
 /// First acquisition stages only when there is no local encrypted course file.
 /// The server's create-only CAS independently rejects any pre-existing binding.
 func stageInitialRegistration(permission signedPermission:Signed, access signedAccess:Signed,
                               signedAcquisition:Signed, normalized:Data, pinnedSigners:[CloudSignerPin],
                               devicePublicKeyX963SHA256:String, clientCertificateSHA256:String)throws->[String:Any]{
  try stageCandidate(mode:"register",permission:signedPermission,access:signedAccess,signedAcquisition:signedAcquisition,normalized:normalized,
   pinnedSigners:pinnedSigners,devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256)
 }
 private func stageCandidate(mode:String,permission signedPermission:Signed,access signedAccess:Signed,
                       signedAcquisition:Signed,normalized:Data,pinnedSigners:[CloudSignerPin],
                       devicePublicKeyX963SHA256:String,clientCertificateSHA256:String)throws->[String:Any]{
  mutex.lock();defer{mutex.unlock()}
  let publicId="2XS4FGGP",now=currentTime()
  guard !locked,normalized.count>0,normalized.count<=16_777_216,mode=="register" || mode=="replace" else{throw Failure.closed}
  let revision:Int64,currentSequence:Int64?
  if mode=="replace"{
   guard let current=try restoreCloud(publicId:publicId,pinnedSigners:pinnedSigners,
          devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256),
         let currentDecision=current.signedAccessDecision,
         let (_,decision)=try? verifyCloudPayload(currentDecision,pins:pinnedSigners),
         let value=decision.bindingRevision,value>=1,
         decision.sourceAcquisitionSHA256==Self.hash(Data(base64Encoded:current.signedAcquisition.payloadBase64)!) else{throw Failure.closed}
   revision=value;currentSequence=current.record.providerUpdateSequence
  }else{
   // A damaged/expired existing file fails in cloudStored instead of being
   // mistaken for a first acquisition. A server-side create-only CAS is still
   // authoritative and rejects an existing remote row.
   guard try cloudStored(publicId)==nil else{throw Failure.closed}
   revision=0;currentSequence=nil
  }
  let p=try permission(signedPermission),a=try acquisition(signedAcquisition,permission:p,signedPermission:signedPermission,normalized:normalized)
  let access=try verify(signedAccess,Access.self)
  var stateValue=try state(publicId)
  guard p.publicId==publicId,p.memberScope==member,p.installationScope==installation,
        access.schemaVersion=="soulgolf.course-cache-access.v1",access.publicId==publicId,
        access.memberScope==member,access.installationScope==installation,
        access.sequence>=stateValue.minimumEntitlementSequence,
        access.providerUpdateSequence==a.providerUpdateSequence,
        access.checkedAt>=0,access.checkedAt<=now,access.validUntil>now,
        access.subscriptionActive,access.accountActive,access.memberActive,
        (mode=="register" ? a.providerUpdateSequence>=stateValue.minimumUpdateSequence : a.providerUpdateSequence>(currentSequence ?? Int64.max)),
        now>=a.issuedAt,now<p.requestNotAfter,a.expiresAt==a.fetchedAt+Self.year else{throw Failure.closed}
  let record=Record(schemaVersion:"soulgolf.course-device-cache-record.v1",publicId:publicId,memberScope:member,
   installationScope:installation,acquisitionPolicySHA256:p.acquisitionPolicySHA256,
   associationSourceSHA256:p.associationSourceSHA256,fetchedAt:a.fetchedAt,expiresAt:a.expiresAt,
   normalizedSHA256:a.normalizedSHA256,providerUpdateSequence:a.providerUpdateSequence,representation:p.permittedRepresentation)
  guard try readReplacementJournal()==nil else{throw Failure.closed}
  let stageId=UUID().uuidString.lowercased(),random=try Self.randomBytes(count:32),idempotency=random.base64EncodedString()
   .replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
  let candidate=ReplacementCandidate(schemaVersion:"soulgolf.course-device-cache-replacement-candidate.v1",mode:mode,stageId:stageId,
   publicId:publicId,memberScope:member,installationScope:installation,expectedBindingRevision:revision,
   idempotencyKey:idempotency,permission:signedPermission,access:signedAccess,acquisition:signedAcquisition,
   record:record,normalized:normalized)
  let bytes=try JSONEncoder().encode(candidate),aad=Data((try name(publicId)+"\n"+stageId).utf8)
  guard let sealed=try AES.GCM.seal(bytes,using:replacementKey(stageId,create:true),authenticating:aad).combined else{throw Failure.storage}
  var file=try replacementURL(stageId)
  #if os(iOS)
  try sealed.write(to:file,options:[.atomic,.completeFileProtection])
  #else
  try sealed.write(to:file,options:[.atomic])
  #endif
  try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
  var resources=URLResourceValues();resources.isExcludedFromBackup=true;try file.setResourceValues(resources)
  let verified=try stagedReplacement(stageId)
  guard verified.mode==mode,verified.record.normalizedSHA256==a.normalizedSHA256,
        verified.normalized==normalized,verified.expectedBindingRevision==revision else{throw Failure.storage}
  let readback=CandidateReadback(schemaVersion:"soulgolf.course-device-cache-record.v1",fetchedAt:a.fetchedAt,
   expiresAt:a.expiresAt,providerUpdateSequence:a.providerUpdateSequence,normalizedSHA256:a.normalizedSHA256)
  stateValue=try state(publicId) // prove staging did not advance the active monotonic state
  _=stateValue
  try writeReplacementJournal(ReplacementJournal(schemaVersion:"soulgolf.device-course-cache-replacement-journal.v1",stageId:stageId,phase:"staged",challengeId:nil,signedChallenge:nil,deviceProof:nil))
  return ["status":"candidate-readback-verified","transactionMode":mode,"stageId":stageId,"installationScope":installation,
   "expectedBindingRevision":revision,"idempotencyKey":idempotency,"candidateReadback":try JSONSerialization.jsonObject(with:JSONEncoder().encode(readback)),
   "signedPermission":try JSONSerialization.jsonObject(with:JSONEncoder().encode(signedPermission)),
   "signedAcquisition":try JSONSerialization.jsonObject(with:JSONEncoder().encode(signedAcquisition)),
   "signedAccess":try JSONSerialization.jsonObject(with:JSONEncoder().encode(signedAccess))]
 }
 private func stagedReplacement(_ stageId:String)throws->ReplacementCandidate{
  let file=try replacementURL(stageId),attributes=try file.resourceValues(forKeys:[.fileSizeKey,.isSymbolicLinkKey])
  guard attributes.isSymbolicLink != true,(attributes.fileSize ?? Int.max)<=24_000_000 else{throw Failure.closed}
  let aad=Data((try name("2XS4FGGP")+"\n"+stageId).utf8),box=try AES.GCM.SealedBox(combined:Data(contentsOf:file))
  let clear=try AES.GCM.open(box,using:replacementKey(stageId,create:false),authenticating:aad)
  let candidate=try JSONDecoder().decode(ReplacementCandidate.self,from:clear),p=try permission(candidate.permission)
  _=try acquisition(candidate.acquisition,permission:p,signedPermission:candidate.permission,normalized:candidate.normalized)
  guard candidate.schemaVersion=="soulgolf.course-device-cache-replacement-candidate.v1",["register","replace"].contains(candidate.mode),
        (candidate.mode=="register" ? candidate.expectedBindingRevision==0 : candidate.expectedBindingRevision>=1),candidate.stageId==stageId,
        candidate.publicId=="2XS4FGGP",candidate.memberScope==member,candidate.installationScope==installation,
        candidate.record.publicId==candidate.publicId,candidate.record.memberScope==member,
        candidate.record.installationScope==installation,candidate.record.normalizedSHA256==Self.hash(candidate.normalized) else{throw Failure.closed}
  return candidate
 }
 func replacementCandidate(stageId:String)throws->ReplacementCandidate{
  mutex.lock();defer{mutex.unlock()};guard !locked else{throw Failure.closed};return try stagedReplacement(stageId)
 }
 private static func randomBytes(count:Int)throws->Data{
  guard count>0,count<=64 else{throw Failure.closed};var data=Data(count:count)
  let status=data.withUnsafeMutableBytes{SecRandomCopyBytes(kSecRandomDefault,count,$0.baseAddress!)}
  guard status==errSecSuccess else{throw Failure.storage};return data
 }
 func discardReplacement(stageId:String)throws{
  mutex.lock();defer{mutex.unlock()};if let journal=try readReplacementJournal(){guard journal.stageId==stageId,journal.phase != "commit-uncertain" else{throw Failure.closed}}
  let file=try replacementURL(stageId)
  if FileManager.default.fileExists(atPath:file.path){try FileManager.default.removeItem(at:file)}
  try deleteKeychain(replacementKeyAccount(stageId))
  try deleteKeychain(try replacementJournalAccount())
 }
 func recordReplacementProof(stageId:String,challengeId:String,signedChallenge:Signed,deviceProof:Signed)throws{
  mutex.lock();defer{mutex.unlock()};_=try stagedReplacement(stageId)
  guard var journal=try readReplacementJournal(),journal.stageId==stageId,journal.phase=="staged",
        challengeId.range(of:"^[A-Za-z0-9_-]{24,120}$",options:.regularExpression) != nil,
        signedChallenge.algorithm=="ECDSA-SHA256",deviceProof.algorithm=="ECDSA-SHA256",
        let challengeBytes=Data(base64Encoded:signedChallenge.payloadBase64),challengeBytes.count<=16384,
        let proofBytes=Data(base64Encoded:deviceProof.payloadBase64),proofBytes.count<=8192,
        let signature=Data(base64Encoded:deviceProof.signatureBase64),signature.count<=512 else{throw Failure.closed}
  journal.phase="proof-ready";journal.challengeId=challengeId;journal.signedChallenge=signedChallenge;journal.deviceProof=deviceProof
  try writeReplacementJournal(journal)
 }
 func markReplacementCommitAttempted(stageId:String)throws{
  mutex.lock();defer{mutex.unlock()};guard var journal=try readReplacementJournal(),journal.stageId==stageId,
        journal.phase=="proof-ready",journal.challengeId != nil,journal.signedChallenge != nil,journal.deviceProof != nil else{throw Failure.closed}
  journal.phase="commit-uncertain";try writeReplacementJournal(journal)
 }
 func pendingReplacement()->[String:Any]?{
  mutex.lock();defer{mutex.unlock()}
  do{
   guard let journal=try readReplacementJournal(),let candidate=try? stagedReplacement(journal.stageId) else{return nil}
   let readback=try JSONEncoder().encode(CandidateReadback(schemaVersion:candidate.record.schemaVersion,fetchedAt:candidate.record.fetchedAt,
     expiresAt:candidate.record.expiresAt,providerUpdateSequence:candidate.record.providerUpdateSequence,normalizedSHA256:candidate.record.normalizedSHA256))
   let readbackObject=try JSONSerialization.jsonObject(with:readback) as! [String:Any]
   let permission=try JSONSerialization.jsonObject(with:JSONEncoder().encode(candidate.permission)) as! [String:Any]
   let access=try JSONSerialization.jsonObject(with:JSONEncoder().encode(candidate.access)) as! [String:Any]
   let acquisition=try JSONSerialization.jsonObject(with:JSONEncoder().encode(candidate.acquisition)) as! [String:Any]
   var value:[String:Any] = ["stageId":candidate.stageId,"phase":journal.phase,"transactionMode":candidate.mode,"installationScope":candidate.installationScope,
     "expectedBindingRevision":candidate.expectedBindingRevision,"idempotencyKey":candidate.idempotencyKey,"candidateReadback":readbackObject,
     "signedPermission":permission,"signedAccess":access,"signedAcquisition":acquisition]
   if let challengeId=journal.challengeId{value["challengeId"]=challengeId};if let challenge=journal.signedChallenge{value["signedChallenge"]=try JSONSerialization.jsonObject(with:JSONEncoder().encode(challenge))}
   if let proof=journal.deviceProof{value["deviceProof"]=try JSONSerialization.jsonObject(with:JSONEncoder().encode(proof))}
   return value
  }catch{return nil}
 }
 /// Verifies the authenticated V2 server readback against the completely read-back
 /// staged ciphertext. This is metadata-only; it does not change cache files/state.
 func verifyReplacementReadback(stageId:String,signedDecision:Signed,pinnedSigners:[CloudSignerPin],
                               devicePublicKeyX963SHA256:String,clientCertificateSHA256:String)throws->[String:Any]{
  mutex.lock();defer{mutex.unlock()};let candidate=try stagedReplacement(stageId),now=currentTime()
  let (_,d)=try verifyCloudPayload(signedDecision,pins:pinnedSigners)
  let permissionDigest=Self.hash(Data(base64Encoded:candidate.permission.payloadBase64)!)
  let acquisitionDigest=Self.hash(Data(base64Encoded:candidate.acquisition.payloadBase64)!)
  guard d.schemaVersion=="soulgolf.course-cache-access.v2",d.decision=="allow",!d.purge,
        d.signerKeyId.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
        d.bindingRevision==candidate.expectedBindingRevision+1,
        d.sourceAcquisitionSHA256==acquisitionDigest,d.sourcePermissionSHA256==permissionDigest,
        d.normalizedSHA256==candidate.record.normalizedSHA256,d.courseFetchedAt==candidate.record.fetchedAt,
        d.courseExpiresAt==candidate.record.expiresAt,d.providerUpdateSequence==candidate.record.providerUpdateSequence,
        d.publicId==candidate.publicId,d.memberScope==member,d.installationScope==installation,
        d.devicePublicKeyX963SHA256==devicePublicKeyX963SHA256,d.clientCertificateSHA256==clientCertificateSHA256,
        d.providerStatusActive,d.memberActive,d.accountActive,d.deviceActive,
        d.providerRequests==0,!d.serverCoursePayloadPersistence,
        d.providerStatusRevision>=0,d.memberEntitlementRevision>=0,d.decisionSequence>0,
        let validUntil=d.validUntil,validUntil>now,validUntil>d.checkedAt,validUntil<=candidate.record.expiresAt,
        validUntil-d.checkedAt<=2_592_000_000,d.checkedAt>=0,d.checkedAt<=now,
        d.courseFetchedAt<=Int64.max-Self.year,d.courseExpiresAt==d.courseFetchedAt+Self.year else{throw Failure.closed}
  return ["status":"verified","bindingRevision":d.bindingRevision!,"normalizedSHA256":d.normalizedSHA256,
   "sourcePermissionSHA256":d.sourcePermissionSHA256,"sourceAcquisitionSHA256":acquisitionDigest,
   "providerUpdateSequence":d.providerUpdateSequence,"fetchedAt":d.courseFetchedAt,"expiresAt":d.courseExpiresAt]
 }
 /// Atomically promotes the candidate only after a signed V2 decision matches it.
 /// A post-CAS failure keeps the candidate and encrypted backup for forward recovery;
 /// it never restores older server metadata or discards the only committed candidate.
 func activateReplacement(stageId:String,signedDecision:Signed,pinnedSigners:[CloudSignerPin],
                          devicePublicKeyX963SHA256:String,clientCertificateSHA256:String)throws->Bool{
  mutex.lock();defer{mutex.unlock()}
  _=try verifyReplacementReadback(stageId:stageId,signedDecision:signedDecision,pinnedSigners:pinnedSigners,
   devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256)
  let candidate=try stagedReplacement(stageId);var active=try url(candidate.publicId),backup=try replacementBackupURL(stageId)
  let activeStored=try cloudStored(candidate.publicId)
  let activePermissionHash=activeStored.flatMap{Data(base64Encoded:$0.permission.payloadBase64).map(Self.hash)}
  let activeAcquisitionHash=activeStored.flatMap{Data(base64Encoded:$0.acquisition.payloadBase64).map(Self.hash)}
  let candidatePermissionHash=Data(base64Encoded:candidate.permission.payloadBase64).map(Self.hash)
  let candidateAcquisitionHash=Data(base64Encoded:candidate.acquisition.payloadBase64).map(Self.hash)
  let activeMatchesCandidate=activeStored?.record.normalizedSHA256==candidate.record.normalizedSHA256 &&
     activeStored?.record.fetchedAt==candidate.record.fetchedAt && activeStored?.record.expiresAt==candidate.record.expiresAt &&
     activeStored?.record.providerUpdateSequence==candidate.record.providerUpdateSequence &&
     activePermissionHash==candidatePermissionHash && activeAcquisitionHash==candidateAcquisitionHash
  if candidate.mode=="register" {
   if activeStored==nil {
    guard !FileManager.default.fileExists(atPath:active.path) else{throw Failure.closed}
    let value=Stored(permission:candidate.permission,acquisition:candidate.acquisition,record:candidate.record,normalized:candidate.normalized)
    let bytes=try JSONEncoder().encode(value),aad=Data(try name(candidate.publicId).utf8)
    guard let sealed=try AES.GCM.seal(bytes,using:key(candidate.publicId,create:true),authenticating:aad).combined else{throw Failure.storage}
    #if os(iOS)
    try sealed.write(to:active,options:[.atomic,.completeFileProtection])
    #else
    try sealed.write(to:active,options:[.atomic])
    #endif
    try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:active.path)
    var attributes=URLResourceValues();attributes.isExcludedFromBackup=true;try active.setResourceValues(attributes)
   }else{guard activeMatchesCandidate else{throw Failure.closed}}
  }else if !activeMatchesCandidate {
   guard activeStored != nil else{throw Failure.closed}
   if !FileManager.default.fileExists(atPath:backup.path){try FileManager.default.copyItem(at:active,to:backup);try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:backup.path);var b=URLResourceValues();b.isExcludedFromBackup=true;try backup.setResourceValues(b)}
   let value=Stored(permission:candidate.permission,acquisition:candidate.acquisition,record:candidate.record,normalized:candidate.normalized)
   let bytes=try JSONEncoder().encode(value),aad=Data(try name(candidate.publicId).utf8)
   guard let sealed=try AES.GCM.seal(bytes,using:key(candidate.publicId,create:false),authenticating:aad).combined else{throw Failure.storage}
   #if os(iOS)
   try sealed.write(to:active,options:[.atomic,.completeFileProtection])
   #else
   try sealed.write(to:active,options:[.atomic])
   #endif
   try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:active.path);var attributes=URLResourceValues();attributes.isExcludedFromBackup=true;try active.setResourceValues(attributes)
  }
  // `applyCloudDecision` reopens and checks the new active ciphertext before it
  // updates the monotonic lease. If anything fails, the encrypted backup remains.
  let applied=try applyCloudDecision(publicId:candidate.publicId,signed:signedDecision,pinnedSigners:pinnedSigners,
   devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256)
  guard applied,try restoreCloud(publicId:candidate.publicId,pinnedSigners:pinnedSigners,
    devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256)?.record.normalizedSHA256==candidate.record.normalizedSHA256 else{throw Failure.storage}
  if FileManager.default.fileExists(atPath:backup.path){try FileManager.default.removeItem(at:backup)}
  try deleteKeychain(replacementKeyAccount(stageId));try deleteKeychain(replacementJournalAccount());let stage=try replacementURL(stageId);if FileManager.default.fileExists(atPath:stage.path){try FileManager.default.removeItem(at:stage)}
  return true
 }
 struct Selection: Codable { let courseIdJSON: String?; let teeIdJSON: String?; let holeNumber: Int; var frontTeeIdJSON: String? = nil; var backTeeIdJSON: String? = nil }
 /// `signedAccessDecision` is populated only for the V2 cloud-access path and
 /// is the original signedDecision envelope retained in Keychain. It is never
 /// reconstructed from decoded fields or relabelled as a V1 access proof.
 struct Read { let signedPermission: Signed; let signedAcquisition: Signed; let signedAccessDecision: Signed?; let signedAccessSignerKeyId: String?; let normalized: Data; let record: Record; let permissionSHA256: String; let accessValidUntil: Int64; let selection: Selection? }
 func restore(publicId: String, access: Signed) throws -> Read? {
  mutex.lock(); defer { mutex.unlock() }
  guard !locked else { throw Failure.closed }
  var s = try state(publicId); let now = currentTime()
  try authorize(access, id: publicId, state: &s, now: now)
  let file = try url(publicId); guard FileManager.default.fileExists(atPath: file.path) else { return nil }
  let values = try file.resourceValues(forKeys: [.fileSizeKey, .isSymbolicLinkKey])
  guard values.isSymbolicLink != true, (values.fileSize ?? Int.max) <= 24_000_000 else { throw Failure.closed }
  let sealed = try AES.GCM.SealedBox(combined: Data(contentsOf: file))
  let bytes = try AES.GCM.open(sealed, using: key(publicId, create: false), authenticating: Data(name(publicId).utf8))
  let stored = try JSONDecoder().decode(Stored.self, from: bytes), p = try permission(stored.permission), r = stored.record
  let a = try acquisition(stored.acquisition, permission: p, signedPermission: stored.permission, normalized: stored.normalized)
  guard r.schemaVersion == "soulgolf.course-device-cache-record.v1", r.fetchedAt == a.fetchedAt, r.expiresAt == a.expiresAt, r.providerUpdateSequence == a.providerUpdateSequence, p.publicId == publicId, r.publicId == p.publicId,
   r.memberScope == member, r.installationScope == installation, r.acquisitionPolicySHA256 == p.acquisitionPolicySHA256, r.associationSourceSHA256 == p.associationSourceSHA256,
   r.representation == p.permittedRepresentation, r.fetchedAt >= p.requestNotBefore, r.fetchedAt < p.requestNotAfter,
   r.expiresAt == r.fetchedAt + Self.year, r.normalizedSHA256 == Self.hash(stored.normalized), stored.normalized.count <= 16_777_216 else { throw Failure.closed }
  guard now < r.expiresAt, r.providerUpdateSequence == s.minimumUpdateSequence else { try removeFile(publicId); throw Failure.expired }
  let proof = try verify(access, Access.self)
  return Read(signedPermission: stored.permission, signedAcquisition: stored.acquisition, signedAccessDecision: nil, signedAccessSignerKeyId: nil, normalized: stored.normalized, record: r, permissionSHA256: Self.hash(Data(base64Encoded: stored.permission.payloadBase64)!), accessValidUntil: proof.validUntil, selection: try preferences(publicId, normalized: stored.normalized))
 }
 // Cloud V2 decisions are separately signed by the Development function key. They
 // authorize reads of an existing encrypted record only; they never rewrite its
 // source payload, fetched timestamp, or one-year expiry.
 func applyCloudDecision(publicId: String, signed: Signed, pinnedSigners: [CloudSignerPin], devicePublicKeyX963SHA256:String, clientCertificateSHA256:String) throws -> Bool {
  mutex.lock(); defer { mutex.unlock() }
  guard !locked, publicId == "2XS4FGGP" else { throw Failure.closed }
  let (_,decision)=try verifyCloudPayload(signed,pins:pinnedSigners), now = currentTime()
  var s = try state(publicId)

  guard let stored = try cloudStored(publicId) else { throw Failure.closed }
  guard decision.schemaVersion == "soulgolf.course-cache-access.v2", decision.publicId == publicId,
   decision.memberScope == member, decision.installationScope == installation, Self.sha(decision.sourcePermissionSHA256),
   Self.sha(decision.devicePublicKeyX963SHA256),Self.sha(decision.clientCertificateSHA256),Self.sha(decision.normalizedSHA256),
   decision.devicePublicKeyX963SHA256==devicePublicKeyX963SHA256,decision.clientCertificateSHA256==clientCertificateSHA256,
   decision.checkedAt >= 0, decision.checkedAt <= now, decision.courseFetchedAt >= 0,
   decision.courseFetchedAt <= Int64.max-Self.year,decision.courseExpiresAt == decision.courseFetchedAt + Self.year,
   decision.providerUpdateSequence >= 0,decision.providerStatusRevision >= 0, decision.memberEntitlementRevision >= 0,decision.decisionSequence>0,
   (decision.bindingRevision == nil || decision.bindingRevision! >= 1),
   (decision.sourceAcquisitionSHA256 == nil || decision.sourceAcquisitionSHA256 == Self.hash(Data(base64Encoded:stored.acquisition.payloadBase64)!)),
   decision.providerRequests == 0, !decision.serverCoursePayloadPersistence else { throw Failure.closed }
  guard now >= s.lastTrustedTime,decision.checkedAt>=s.lastCloudCheckedAt,
   decision.decisionSequence>s.minimumCloudDecisionSequence else { throw Failure.clock }
  guard !s.terminated, decision.memberEntitlementRevision >= s.minimumMemberEntitlementRevision,
   decision.providerStatusRevision >= s.minimumProviderStatusRevision else { throw Failure.closed }
  guard stored.record.fetchedAt == decision.courseFetchedAt, stored.record.expiresAt == decision.courseExpiresAt,
   stored.record.providerUpdateSequence==decision.providerUpdateSequence,stored.record.normalizedSHA256==decision.normalizedSHA256,
   Self.hash(Data(base64Encoded: stored.permission.payloadBase64)!) == decision.sourcePermissionSHA256 else { throw Failure.closed }
  if decision.purge {
   guard decision.decision == "purge", (!decision.providerStatusActive || !decision.memberActive || !decision.accountActive || !decision.deviceActive || now >= decision.courseExpiresAt) else { throw Failure.closed }
   s.minimumMemberEntitlementRevision = decision.memberEntitlementRevision
   s.minimumProviderStatusRevision = decision.providerStatusRevision
   s.minimumCloudDecisionSequence=decision.decisionSequence;s.lastCloudCheckedAt=decision.checkedAt
   s.lastTrustedTime = now; s.terminated = true
   try save(s, publicId); try removeFile(publicId)
   try deleteKeychain("cloud-access-" + (try name(publicId)))
   try deleteKeychain("key-" + (try name(publicId)))
   return false
  }
  guard decision.decision == "allow", decision.providerStatusActive, decision.memberActive, decision.accountActive, decision.deviceActive,
   let validUntil = decision.validUntil, validUntil > now, validUntil > decision.checkedAt,
   validUntil - decision.checkedAt <= 2_592_000_000,
   validUntil <= decision.courseExpiresAt else { throw Failure.closed }
  s.minimumMemberEntitlementRevision = decision.memberEntitlementRevision
  s.minimumProviderStatusRevision = decision.providerStatusRevision
  s.minimumCloudDecisionSequence=decision.decisionSequence;s.lastCloudCheckedAt=decision.checkedAt
  s.lastTrustedTime = now
  try save(s, publicId)
  try writeKeychain(JSONEncoder().encode(signed), "cloud-access-" + (try name(publicId)))
  return true
 }
 func restoreCloud(publicId: String, pinnedSigners: [CloudSignerPin],devicePublicKeyX963SHA256:String,clientCertificateSHA256:String,ownerDiagnosticReadOnly:Bool = false) throws -> Read? {
  mutex.lock(); defer { mutex.unlock() }
  guard !locked, publicId == "2XS4FGGP" else { throw Failure.closed }
  let activeStored=try cloudStored(publicId)
  if let stored=activeStored,currentTime()>=stored.record.expiresAt {
   // Owner diagnostics inspect the same signed/encrypted record but must not
   // trigger the normal expiry cleanup (which tombstones and removes it).
   if ownerDiagnosticReadOnly { throw Failure.expired }
   var s=try state(publicId);s.terminated=true;s.lastTrustedTime=max(s.lastTrustedTime,currentTime());try save(s,publicId);try removeFile(publicId)
   try deleteKeychain("cloud-access-" + (try name(publicId)));try deleteKeychain("key-" + (try name(publicId)));throw Failure.expired
  }
  guard let data = try readKeychain("cloud-access-" + (try name(publicId))),data.count<=32768 else{throw Failure.suspended}
  let proof=try JSONDecoder().decode(Signed.self,from:data)
  let (_,decision)=try verifyCloudPayload(proof,pins:pinnedSigners)
  let s=try state(publicId),now=currentTime()
  guard decision.schemaVersion=="soulgolf.course-cache-access.v2",decision.decision=="allow",!decision.purge,
   decision.publicId==publicId,decision.memberScope==member,decision.installationScope==installation,
   decision.devicePublicKeyX963SHA256==devicePublicKeyX963SHA256,decision.clientCertificateSHA256==clientCertificateSHA256,
   decision.decisionSequence>0,decision.decisionSequence==s.minimumCloudDecisionSequence,decision.memberEntitlementRevision==s.minimumMemberEntitlementRevision,
   decision.providerStatusRevision==s.minimumProviderStatusRevision,decision.checkedAt==s.lastCloudCheckedAt,
   (decision.bindingRevision == nil || decision.bindingRevision! >= 1),
   (decision.sourceAcquisitionSHA256 == nil || activeStored.map{Self.hash(Data(base64Encoded:$0.acquisition.payloadBase64)!)}==decision.sourceAcquisitionSHA256),
   now>=s.lastTrustedTime,decision.checkedAt<=now,decision.providerStatusActive,decision.memberActive,decision.accountActive,decision.deviceActive,
   decision.providerStatusRevision>=0,decision.memberEntitlementRevision>=0,decision.providerUpdateSequence>=0,
   Self.sha(decision.sourcePermissionSHA256),Self.sha(decision.normalizedSHA256),Self.sha(decision.devicePublicKeyX963SHA256),Self.sha(decision.clientCertificateSHA256),
   decision.providerRequests==0,!decision.serverCoursePayloadPersistence else{throw Failure.closed}
  guard let stored = activeStored, currentTime() < stored.record.expiresAt else { throw Failure.expired }
  guard decision.courseFetchedAt<=Int64.max-Self.year,decision.courseExpiresAt==decision.courseFetchedAt+Self.year,
   decision.sourcePermissionSHA256==Self.hash(Data(base64Encoded:stored.permission.payloadBase64)!),
   decision.courseFetchedAt==stored.record.fetchedAt,decision.courseExpiresAt==stored.record.expiresAt,
   decision.providerUpdateSequence==stored.record.providerUpdateSequence,decision.normalizedSHA256==stored.record.normalizedSHA256,
   let validUntil = decision.validUntil, validUntil > currentTime(),validUntil<=decision.courseExpiresAt,
   validUntil-decision.checkedAt<=2_592_000_000 else { throw Failure.suspended }
  return Read(signedPermission: stored.permission, signedAcquisition: stored.acquisition, signedAccessDecision: proof, signedAccessSignerKeyId: decision.signerKeyId, normalized: stored.normalized, record: stored.record,
   permissionSHA256: Self.hash(Data(base64Encoded: stored.permission.payloadBase64)!), accessValidUntil: validUntil,
   selection: try preferences(publicId, normalized: stored.normalized,preserveInvalidSelection:ownerDiagnosticReadOnly))
 }
 private func verifyCloudPayload(_ signed: Signed,pins:[CloudSignerPin])throws->(Data,CloudDecision) {
  guard signed.algorithm=="ECDSA-SHA256",let bytes=Data(base64Encoded:signed.payloadBase64),bytes.count<=16384,
   let signature=Data(base64Encoded:signed.signatureBase64),signature.count<=256,!pins.isEmpty else{throw Failure.closed}
  for pin in pins where SecKeyVerifySignature(pin.key,.ecdsaSignatureMessageX962SHA256,bytes as CFData,signature as CFData,nil) {
   let decision=try JSONDecoder().decode(CloudDecision.self,from:bytes)
   guard decision.signerKeyId==pin.keyId,(try Self.signerKeyId(pin.key))==decision.signerKeyId else{throw Failure.closed}
   return(bytes,decision)
  }
  throw Failure.closed
 }
 private func encodedID(_ value: Any) throws -> String { guard value is String || (value is NSNumber && CFGetTypeID(value as CFTypeRef) != CFBooleanGetTypeID()) else { throw Failure.closed }; return String(data:try JSONSerialization.data(withJSONObject:value,options:[.fragmentsAllowed,.sortedKeys]),encoding:.utf8)! }
 private func validSelection(_ s: Selection, normalized: Data) throws -> Bool {
  guard let root = try JSONSerialization.jsonObject(with: normalized) as? [String:Any], let holes = root["holes"] as? [[String:Any]], holes.count <= 500, holes.contains(where:{($0["holeNumber"] as? Int)==s.holeNumber}), let cards=root["teeCards"] as? [[String:Any]], cards.count <= 6400 else { return false }
  if let course=s.courseIdJSON { guard cards.contains(where:{(try? encodedID($0["courseId"] as Any)) == course}) else { return false } }
  if let tee=s.teeIdJSON { guard let course=s.courseIdJSON, cards.contains(where:{(try? encodedID($0["courseId"] as Any)) == course && (try? encodedID($0["teeId"] as Any)) == tee}) else { return false } }
  if s.frontTeeIdJSON != nil || s.backTeeIdJSON != nil {
   guard let course=s.courseIdJSON,let front=s.frontTeeIdJSON,let back=s.backTeeIdJSON,front != back else{return false}
   let fc=cards.filter{(try? encodedID($0["courseId"] as Any))==course && (try? encodedID($0["teeId"] as Any))==front},bc=cards.filter{(try? encodedID($0["courseId"] as Any))==course && (try? encodedID($0["teeId"] as Any))==back}
   guard fc.count==1,bc.count==1,let f=fc[0]["holes"] as? [[String:Any]],let b=bc[0]["holes"] as? [[String:Any]],f.count==9,b.count==9,
         (1...9).allSatisfy({n in f.filter{($0["canonicalHoleNumber"] as? Int)==n}.count==1}),
         (10...18).allSatisfy({n in b.filter{($0["canonicalHoleNumber"] as? Int)==n}.count==1}) else{return false}
   let ids=(f+b).compactMap{$0["holeId"] as? Int},rootIds=Set(holes.compactMap{$0["holeId"] as? Int})
   guard ids.count==18,Set(ids).count==18,ids.allSatisfy({rootIds.contains($0)}) else{return false}
  }
  return true
 }
 private func preferences(_ id: String, normalized: Data,preserveInvalidSelection:Bool = false) throws -> Selection? {
  let file=try url(id).appendingPathExtension("selection");guard FileManager.default.fileExists(atPath:file.path) else{return nil}
  do {let v=try file.resourceValues(forKeys:[.fileSizeKey,.isSymbolicLinkKey]);guard v.isSymbolicLink != true,(v.fileSize ?? Int.max)<=8192 else{throw Failure.closed}
   let box=try AES.GCM.SealedBox(combined:Data(contentsOf:file)),data=try AES.GCM.open(box,using:key(id,create:false),authenticating:Data((try name(id)+":selection").utf8)),selection=try JSONDecoder().decode(Selection.self,from:data)
   guard try validSelection(selection,normalized:normalized) else{throw Failure.closed};return selection
  }catch{if !preserveInvalidSelection { try FileManager.default.removeItem(at:file) };return nil}
 }
 func select(publicId:String,access:Signed,selection:Selection)throws{
  mutex.lock();defer{mutex.unlock()};guard let read=try restore(publicId:publicId,access:access),try validSelection(selection,normalized:read.normalized) else{throw Failure.closed}
  let data=try JSONEncoder().encode(selection);guard data.count<=4096,let bytes=try AES.GCM.seal(data,using:key(publicId,create:false),authenticating:Data((try name(publicId)+":selection").utf8)).combined else{throw Failure.closed}
  var file=try url(publicId).appendingPathExtension("selection")
  #if os(iOS)
  try bytes.write(to:file,options:[.atomic,.completeFileProtection])
  #else
  try bytes.write(to:file,options:[.atomic])
  #endif
  try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path);var values=URLResourceValues();values.isExcludedFromBackup=true;try file.setResourceValues(values)
 }
 func selectCloud(publicId:String,pinnedSigners:[CloudSignerPin],devicePublicKeyX963SHA256:String,clientCertificateSHA256:String,selection:Selection)throws{
  mutex.lock();defer{mutex.unlock()}
  guard let read=try restoreCloud(publicId:publicId,pinnedSigners:pinnedSigners,devicePublicKeyX963SHA256:devicePublicKeyX963SHA256,clientCertificateSHA256:clientCertificateSHA256),try validSelection(selection,normalized:read.normalized) else{throw Failure.closed}
  let data=try JSONEncoder().encode(selection)
  guard data.count<=4096,let bytes=try AES.GCM.seal(data,using:key(publicId,create:false),authenticating:Data((try name(publicId)+":selection").utf8)).combined else{throw Failure.closed}
  var file=try url(publicId).appendingPathExtension("selection")
  #if os(iOS)
  try bytes.write(to:file,options:[.atomic,.completeFileProtection])
  #else
  try bytes.write(to:file,options:[.atomic])
  #endif
  try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
  var values=URLResourceValues();values.isExcludedFromBackup=true;try file.setResourceValues(values)
 }
 // Called only after independently authenticated provider-update status; never an arbitrary JS sequence.
 func providerUpdated(publicId: String, sequence: Int64) throws {
  mutex.lock(); defer { mutex.unlock() }; var s = try state(publicId)
  guard sequence > s.minimumUpdateSequence else { throw Failure.closed }
  s.minimumUpdateSequence = sequence; try save(s, publicId); try removeFile(publicId)
 }
 func restoreAccess(publicId:String)throws->Signed?{
  mutex.lock();defer{mutex.unlock()};guard !locked else{throw Failure.closed};guard let data=try readKeychain("access-" + name(publicId)),data.count<=32768 else{return nil}
  let signed=try JSONDecoder().decode(Signed.self,from:data);var s=try state(publicId);try authorize(signed,id:publicId,state:&s,now:currentTime());return signed
 }
 func logout() {
  mutex.lock(); defer { mutex.unlock() }; locked = true
  // Retain the encrypted member partition; destroy its consumer/RAM in the host.
  // A new authenticated native host instance is required to resume reads.
  // Monotonic state survives logout: old proofs or update revisions cannot be replayed.
 }
}
