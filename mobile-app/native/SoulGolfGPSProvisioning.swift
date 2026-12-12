import Foundation
import Security
import CryptoKit
#if canImport(UIKit)
import UIKit
import UniformTypeIdentifiers
#endif

// PKCS10 encoder: no crypto/key creation here; original public point and signed bytes preserved.
enum SoulGolfCSRDER {
    static func value(_ tag: UInt8, _ data: Data) -> Data {
        var length = Data(); let n = data.count
        if n < 128 { length.append(UInt8(n)) } else { var bytes = [UInt8](); var v = n; while v > 0 { bytes.insert(UInt8(v & 255), at: 0); v >>= 8 }; length.append(128 | UInt8(bytes.count)); length.append(contentsOf: bytes) }
        return Data([tag]) + length + data
    }
    static func info(point: Data, nonce: String) -> Data {
        let subject = value(0x30, value(0x31, value(0x30, Data([0x06,0x03,0x55,0x04,0x03]) + value(0x0c, Data(nonce.utf8)))))
        let algorithm = Data([0x30,0x13,0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07])
        let spki = value(0x30, algorithm + value(0x03, Data([0]) + point))
        return value(0x30, Data([0x02,0x01,0x00]) + subject + spki + Data([0xa0,0x00]))
    }
    static func csr(info: Data, signature: Data) -> Data {
        value(0x30, info + Data([0x30,0x0a,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x04,0x03,0x02]) + value(0x03, Data([0]) + signature))
    }
}

/// Small native policy boundary for the only credential-reset path. Kept free
/// of Keychain/UI calls so the exact issuer signal and identity scope can be
/// exercised in the same Swift implementation used by the iPhone bridge.
enum SoulGolfRevokedEnrollmentRecoveryPolicy {
    static func isIssuerRevocation(status: Int, code: String, project: String, member: String) -> Bool {
        status == 410 && code == "DEVICE_ENROLLMENT_REVOKED" &&
        project == "rhkaerduobytsmezllpe" && UUID(uuidString: member) != nil
    }

    static func matchesIdentity(member: String, enrollmentId: String, installation: String,
                                publicKeySHA256: String, certificateSHA256: String) -> Bool {
        guard UUID(uuidString: member) != nil,
              enrollmentId.range(of: "^DEV-[a-f0-9]{64}$", options: .regularExpression) != nil,
              publicKeySHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              certificateSHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return false }
        return installation == "GPS-" + String(publicKeySHA256.prefix(32))
    }
}

#if canImport(UIKit)
final class SoulGolfGPSProvisioning: NSObject, UIDocumentPickerDelegate, @unchecked Sendable {
    enum Failure: Error { case unavailable, cancelled }
    private let pendingService = "com.soulanova.golf.gps.pending-enrollment.v1"
    private let profileService = "com.soulanova.golf.gps.native-review.v1"
    private let identityLabel = "com.soulanova.golf.gps.client-identity.v1"
    private let enrollmentV3PendingService = "com.soulanova.golf.gps.device-enrollment-v3.pending.v1"
    private let enrollmentRecoveryService = "com.soulanova.golf.gps.device-enrollment-v3.recovery.v1"
    private var pickerCompletion: ((Result<Bool, Error>) -> Void)?
    private var expectedMember: String?
    private var exportedFile: URL?
    private func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
    private func store(service: String, account: String, data: Data) throws {
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account]
        let changes: [String: Any] = [kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if status == errSecItemNotFound { guard SecItemAdd(query.merging(changes, uniquingKeysWith: { _, b in b }) as CFDictionary,nil) == errSecSuccess else { throw Failure.unavailable } }
        else if status != errSecSuccess { throw Failure.unavailable }
    }
    private func renewSession(_ package:[String:Any],member:String,controller:UIDocumentPickerViewController) throws {
        var found:CFTypeRef?
        let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:profileService,kSecAttrAccount as String:"rhkaerduobytsmezllpe",kSecReturnData as String:true,kSecReturnAttributes as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        guard SecItemCopyMatching(q as CFDictionary,&found)==errSecSuccess,let item=found as? [String:Any],item[kSecAttrAccessible as String] as? String==kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String,let bytes=item[kSecValueData as String] as? Data,bytes.count<=65536,var stored=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],stored["schemaVersion"] as? String=="soulgolf.gps.enrollment.v2",let encoded=stored["caDERBase64"] as? String,let der=Data(base64Encoded:encoded),let ca=SecCertificateCreateWithData(nil,der as CFData),let session=package["sessionAuthorization"] as? [String:Any] else{throw Failure.unavailable}
        var stable=stored;for k in ["sessionAuthorization","signedProfile","signedSession"]{stable.removeValue(forKey:k)}
        try SoulGolfGPSV2.signed(stored["signedProfile"],expected:stable,ca:ca,limit:16384)
        try SoulGolfGPSV2.signed(package["signedSession"],expected:session,ca:ca,limit:32768)
        let now=Date().timeIntervalSince1970*1000
        guard SoulGolfGPSV2.same(package["enrollmentId"],stable["enrollmentId"]),SoulGolfGPSV2.same(package["clientCertificateSHA256"],stable["clientCertificateSHA256"]),let created=package["createdAt"] as? Double,created<=now,let importBy=package["importBy"] as? Double,importBy>now,importBy-created<=1800000,!SoulGolfGPSV2.same(session["sessionId"],(stored["sessionAuthorization"] as? [String:Any])?["sessionId"]) else{throw Failure.unavailable}
        _ = try SoulGolfGPSV2.validate(profile:stable,session:session,member:member,now:now)
        let existingKey=try key(member:member,create:false)
        guard let publicKey=SecKeyCopyPublicKey(existingKey),let point=SecKeyCopyExternalRepresentation(publicKey,nil) as Data?,hash(point)==stable["publicKeyX963SHA256"] as? String else{throw Failure.unavailable}
        stored["sessionAuthorization"]=session;stored["signedSession"]=package["signedSession"]
        let data=try JSONSerialization.data(withJSONObject:stored,options:[.sortedKeys]);guard data.count<=65536 else{throw Failure.unavailable}
        let alert=UIAlertController(title:"Review fresh synthetic session?",message:"Reuses this iPhone's protected identity. Independent server status must still authorize access. No previous course data or consumed request is restored.",preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"Cancel",style:.cancel){[weak self] _ in self?.finish(.failure(Failure.cancelled))})
        alert.addAction(UIAlertAction(title:"Review session",style:.default){[weak self] _ in
            guard let self,UIApplication.shared.applicationState == .active,Date().timeIntervalSince1970*1000<importBy else{self?.finish(.failure(Failure.unavailable));return}
            do{try self.store(service:self.profileService,account:"rhkaerduobytsmezllpe",data:data);self.finish(.success(true))}catch{self.finish(.failure(Failure.unavailable))}
        })
        let show:()->Void = {[weak self] in self?.presenter()?.present(alert,animated:true)}
        if controller.presentingViewController != nil {controller.dismiss(animated:true,completion:show)}else{show()}
    }
    private func pending(member: String) throws -> [String: Any] {
        var result: CFTypeRef?
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:pendingService,kSecAttrAccount as String:member,kSecReturnData as String:true]
        guard SecItemCopyMatching(query as CFDictionary,&result) == errSecSuccess, let bytes = result as? Data, let p = try JSONSerialization.jsonObject(with: bytes) as? [String: Any] else { throw Failure.unavailable }; return p
    }
    private func key(member: String, create: Bool) throws -> SecKey {
        let tag = Data(("com.soulanova.golf.gps.device-key.v1." + hash(Data(member.utf8))).utf8)
        var result: CFTypeRef?
        let query: [String: Any] = [kSecClass as String:kSecClassKey,kSecAttrApplicationTag as String:tag,kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom,kSecReturnRef as String:true]
        let status = SecItemCopyMatching(query as CFDictionary,&result)
        if status == errSecSuccess, let result, CFGetTypeID(result) == SecKeyGetTypeID() {
            let key = result as! SecKey
            guard let a = SecKeyCopyAttributes(key) as? [String: Any],
                  a[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String,
                  (a[kSecAttrKeySizeInBits as String] as? NSNumber)?.intValue == 256,
                  SecKeyIsAlgorithmSupported(key,.sign,.ecdsaSignatureMessageX962SHA256) else {
                throw SoulGolfDeviceEnrollmentV3.SecurityFailure(operation:"enrollment_key_generation",
                    domain:"SoulGolfDeviceEnrollmentV3.KeyCapability",code:2)
            }
            return key
        }
        guard create, status == errSecItemNotFound, let access = SecAccessControlCreateWithFlags(nil,kSecAttrAccessibleWhenUnlockedThisDeviceOnly,.privateKeyUsage,nil) else { throw Failure.unavailable }
        let attributes: [String: Any] = [kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom,kSecAttrKeySizeInBits as String:256,kSecAttrTokenID as String:kSecAttrTokenIDSecureEnclave,kSecPrivateKeyAttrs as String:[kSecAttrIsPermanent as String:true,kSecAttrApplicationTag as String:tag,kSecAttrLabel as String:identityLabel,kSecAttrAccessControl as String:access]]
        var creationError:Unmanaged<CFError>?
        guard let key = SecKeyCreateRandomKey(attributes as CFDictionary,&creationError) else {
            if let error=creationError?.takeRetainedValue() {
                throw SoulGolfDeviceEnrollmentV3.SecurityFailure(operation:"enrollment_key_generation",
                    domain:CFErrorGetDomain(error) as String,code:CFErrorGetCode(error))
            }
            throw Failure.unavailable
        }
        guard SecKeyIsAlgorithmSupported(key,.sign,.ecdsaSignatureMessageX962SHA256) else {
            throw SoulGolfDeviceEnrollmentV3.SecurityFailure(operation:"enrollment_key_generation",
                domain:"SoulGolfDeviceEnrollmentV3.KeyCapability",code:1)
        }
        return key
    }

    /// Clears only the current member's locally verified phone enrollment after
    /// the authenticated, pinned Development issuer explicitly reports that
    /// exact enrolled identity revoked. The caller never accepts a JS boolean.
    func resetServerRevokedDevelopmentEnrollment(member:String,project:String,httpStatus:Int,serverCode:String)throws->[String:Any]{
        #if !SOULGOLF_OWNER_FIELD_TEST || targetEnvironment(simulator)
        throw Failure.unavailable
        #else
        guard SoulGolfRevokedEnrollmentRecoveryPolicy.isIssuerRevocation(status:httpStatus,code:serverCode,project:project,member:member),
              UIApplication.shared.applicationState == .active else{throw Failure.unavailable}
        let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:profileService,kSecAttrAccount as String:project,
            kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var result:CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&result)==errSecSuccess,
              let bytes=result as? Data,bytes.count<=65_536,
              let stored=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],
              stored["schemaVersion"] as? String=="soulgolf.gps.enrollment.v2",
              stored["memberScope"] as? String==member,
              stored["developmentProjectRef"] as? String==project,
              let enrollment=stored["enrollmentId"] as? String,
              let installation=stored["installationScope"] as? String,
              let publicKey=stored["publicKeyX963SHA256"] as? String,
              let certificate=stored["clientCertificateSHA256"] as? String,
              let caText=stored["caDERBase64"] as? String,let caDER=Data(base64Encoded:caText),
              hash(caDER)==SoulGolfDeviceEnrollmentV3.enrollmentCASHA256 else{throw Failure.unavailable}
        // The authenticated issuer has already matched this request's mTLS
        // certificate/key and member/install tuple to a revoked server row.
        // Do not require the old profile signature here: invalid profile
        // recovery is the purpose of this exact server-authorized path.
        let recovery:[String:Any] = ["schemaVersion":"soulgolf.device-enrollment-v3.revoked-recovery.v1",
            "memberScope":member,"developmentProjectRef":project,"enrollmentId":enrollment,
            "installationScope":installation,"publicKeyX963SHA256":publicKey,
            "clientCertificateSHA256":certificate,"serverStatus":410,
            "serverCode":"DEVICE_ENROLLMENT_REVOKED"]
        let recoveryBytes=try JSONSerialization.data(withJSONObject:recovery,options:[.sortedKeys])
        guard recoveryBytes.count<=80_000 else{throw Failure.unavailable}
        try store(service:enrollmentRecoveryService,account:project,data:recoveryBytes)
        return try resetRevokedDevelopmentEnrollment(member:member,project:project,enrollmentId:enrollment,
            installationScope:installation,publicKeySHA256:publicKey,certificateSHA256:certificate)
        #endif
    }

    /// Completes an interrupted, server-authorized identity replacement on the
    /// next ordinary authenticated Resume. The recovery journal contains only
    /// the old signed public profile and exact identity hashes; it does not
    /// include account, course, round, or Watch data.
    func resumePendingRevokedEnrollmentRecovery(member:String,project:String)throws->Bool{
        #if !SOULGOLF_OWNER_FIELD_TEST || targetEnvironment(simulator)
        return false
        #else
        guard project=="rhkaerduobytsmezllpe",UUID(uuidString:member) != nil else{throw Failure.unavailable}
        let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:enrollmentRecoveryService,kSecAttrAccount as String:project,
            kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var result:CFTypeRef?
        let status=SecItemCopyMatching(query as CFDictionary,&result)
        if status==errSecItemNotFound{return false}
        guard status==errSecSuccess,let bytes=result as? Data,bytes.count<=80_000,
              let journal=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],
              journal["schemaVersion"] as? String=="soulgolf.device-enrollment-v3.revoked-recovery.v1",
              journal["memberScope"] as? String==member,journal["developmentProjectRef"] as? String==project,
              journal["serverStatus"] as? Int==410,journal["serverCode"] as? String=="DEVICE_ENROLLMENT_REVOKED",
              let enrollment=journal["enrollmentId"] as? String,let installation=journal["installationScope"] as? String,
              let publicKey=journal["publicKeyX963SHA256"] as? String,let certificate=journal["clientCertificateSHA256"] as? String,
              SoulGolfRevokedEnrollmentRecoveryPolicy.matchesIdentity(member:member,enrollmentId:enrollment,
                installation:installation,publicKeySHA256:publicKey,certificateSHA256:certificate) else{throw Failure.unavailable}
        let storedQuery:[String:Any]=[kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:profileService,kSecAttrAccount as String:project,
            kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var storedResult:CFTypeRef?
        let storedStatus=SecItemCopyMatching(storedQuery as CFDictionary,&storedResult)
        if storedStatus==errSecSuccess{
            guard let storedBytes=storedResult as? Data,storedBytes.count<=65_536,
                  let stored=try JSONSerialization.jsonObject(with:storedBytes) as? [String:Any],
                  stored["memberScope"] as? String==member,stored["enrollmentId"] as? String==enrollment,
                  stored["installationScope"] as? String==installation,
                  stored["publicKeyX963SHA256"] as? String==publicKey,
                  stored["clientCertificateSHA256"] as? String==certificate else{throw Failure.unavailable}
        }else if storedStatus != errSecItemNotFound{throw Failure.unavailable}
        _ = try resetRevokedDevelopmentEnrollment(member:member,project:project,enrollmentId:enrollment,
            installationScope:installation,publicKeySHA256:publicKey,certificateSHA256:certificate)
        return true
        #endif
    }

    /// Exact-identity cleanup after the pinned Development issuer reports the
    /// matching member/install/key/certificate as revoked. It never removes
    /// Watch pairing or account/course data.
    func resetRevokedDevelopmentEnrollment(member: String, project: String, enrollmentId: String,
                                           installationScope: String, publicKeySHA256: String,
                                           certificateSHA256: String) throws -> [String: Any] {
        #if !SOULGOLF_OWNER_FIELD_TEST || targetEnvironment(simulator)
        throw Failure.unavailable
        #else
        guard project == "rhkaerduobytsmezllpe", UUID(uuidString: member) != nil,
              enrollmentId.range(of: "^DEV-[a-f0-9]{64}$", options: .regularExpression) != nil,
              installationScope.range(of: "^GPS-[a-f0-9]{32}$", options: .regularExpression) != nil,
              publicKeySHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              certificateSHA256.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              UIApplication.shared.applicationState == .active else { throw Failure.unavailable }

        // Preflight all scoped records before deleting anything. A partial
        // prior cleanup can be resumed safely; any conflicting identity stops.
        let profileQuery: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:profileService,kSecAttrAccount as String:project,
            kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var profileResult: CFTypeRef?
        let profileStatus = SecItemCopyMatching(profileQuery as CFDictionary, &profileResult)
        if profileStatus == errSecSuccess {
            guard let bytes = profileResult as? Data, bytes.count <= 65536,
                  let profile = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
                  profile["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2",
                  profile["memberScope"] as? String == member,
                  profile["enrollmentId"] as? String == enrollmentId,
                  profile["installationScope"] as? String == installationScope,
                  profile["publicKeyX963SHA256"] as? String == publicKeySHA256,
                  profile["clientCertificateSHA256"] as? String == certificateSHA256 else { throw Failure.unavailable }
        } else if profileStatus != errSecItemNotFound { throw Failure.unavailable }

        let keyTag = Data(("com.soulanova.golf.gps.device-key.v1." + hash(Data(member.utf8))).utf8)
        let keyQuery: [String: Any] = [kSecClass as String:kSecClassKey,
            kSecAttrApplicationTag as String:keyTag,kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom,
            kSecReturnRef as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var keyResult: CFTypeRef?
        let keyStatus = SecItemCopyMatching(keyQuery as CFDictionary, &keyResult)
        if keyStatus == errSecSuccess {
            guard let ref = keyResult, CFGetTypeID(ref) == SecKeyGetTypeID() else { throw Failure.unavailable }
            let privateKey = unsafeBitCast(ref, to: SecKey.self)
            guard let attrs = SecKeyCopyAttributes(privateKey) as? [String: Any],
                  attrs[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String,
                  let publicKey = SecKeyCopyPublicKey(privateKey),
                  let point = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?,
                  point.count == 65, point.first == 4, hash(point) == publicKeySHA256,
                  "GPS-" + publicKeySHA256.prefix(32) == installationScope else { throw Failure.unavailable }
        } else if keyStatus != errSecItemNotFound { throw Failure.unavailable }

        func scopedPending(_ service: String) throws -> Bool {
            let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
                kSecAttrService as String:service,kSecAttrAccount as String:member,
                kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
            var result: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            if status == errSecItemNotFound { return false }
            guard status == errSecSuccess, let bytes = result as? Data, bytes.count <= 65536,
                  let object = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
                  object["memberScope"] as? String == member,
                  object["installationScope"] as? String == installationScope,
                  object["publicKeyX963SHA256"] as? String == publicKeySHA256 else { throw Failure.unavailable }
            return true
        }
        let hasLegacyPending = try scopedPending(pendingService)
        let hasV3Pending = try scopedPending(enrollmentV3PendingService)

        let certificateQuery: [String: Any] = [kSecClass as String:kSecClassCertificate,
            kSecAttrLabel as String:identityLabel,kSecReturnRef as String:true,kSecMatchLimit as String:kSecMatchLimitAll]
        var certificateResult: CFTypeRef?
        let certificateStatus = SecItemCopyMatching(certificateQuery as CFDictionary, &certificateResult)
        var matchingCertificates: [SecCertificate] = []
        if certificateStatus == errSecSuccess {
            guard let refs = certificateResult, CFGetTypeID(refs) == CFArrayGetTypeID() else { throw Failure.unavailable }
            let array = refs as! NSArray
            let values: [SecCertificate] = array.compactMap { value in
                let certificateRef = value as CFTypeRef
                guard CFGetTypeID(certificateRef) == SecCertificateGetTypeID() else { return nil }
                return unsafeBitCast(certificateRef, to: SecCertificate.self)
            }
            matchingCertificates = values.filter { hash(SecCertificateCopyData($0) as Data) == certificateSHA256 }
        } else if certificateStatus != errSecItemNotFound { throw Failure.unavailable }
        guard matchingCertificates.count <= 1 else { throw Failure.unavailable }

        // Delete the profile last. The server-authorized recovery journal is
        // written before this method, so any interrupted cleanup resumes safely.
        if hasLegacyPending {
            let q: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
                kSecAttrService as String:pendingService,kSecAttrAccount as String:member]
            guard SecItemDelete(q as CFDictionary) == errSecSuccess else { throw Failure.unavailable }
        }
        if hasV3Pending {
            let q: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
                kSecAttrService as String:enrollmentV3PendingService,kSecAttrAccount as String:member]
            guard SecItemDelete(q as CFDictionary) == errSecSuccess else { throw Failure.unavailable }
        }
        if let certificate = matchingCertificates.first {
            let q: [String: Any] = [kSecClass as String:kSecClassCertificate,kSecValueRef as String:certificate]
            guard SecItemDelete(q as CFDictionary) == errSecSuccess else { throw Failure.unavailable }
        }
        if keyStatus == errSecSuccess {
            let keyDeleteQuery:[String:Any]=[kSecClass as String:kSecClassKey,
                kSecAttrApplicationTag as String:keyTag,kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom]
            guard SecItemDelete(keyDeleteQuery as CFDictionary) == errSecSuccess else { throw Failure.unavailable }
        }
        if profileStatus == errSecSuccess {
            let profileDeleteQuery:[String:Any]=[kSecClass as String:kSecClassGenericPassword,
                kSecAttrService as String:profileService,kSecAttrAccount as String:project]
            guard SecItemDelete(profileDeleteQuery as CFDictionary) == errSecSuccess else { throw Failure.unavailable }
        }
        let recoveryQuery:[String:Any]=[kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:enrollmentRecoveryService,kSecAttrAccount as String:project]
        let recoveryStatus=SecItemDelete(recoveryQuery as CFDictionary)
        guard recoveryStatus==errSecSuccess || recoveryStatus==errSecItemNotFound else{throw Failure.unavailable}
        return ["status":"cleared","installationScope":installationScope,
                "publicKeySHA256":publicKeySHA256,"providerRequests":0]
        #endif
    }
    func hasEnrollmentProfile(member: String, project: String) throws -> Bool {
        guard project == "rhkaerduobytsmezllpe", UUID(uuidString: member) != nil else { throw Failure.unavailable }
        var result: CFTypeRef?
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:profileService,kSecAttrAccount as String:project,
            kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        let status = SecItemCopyMatching(query as CFDictionary,&result)
        if status == errSecItemNotFound { return false }
        guard status == errSecSuccess,let data=result as? Data,data.count<=65536,
              let profile=try JSONSerialization.jsonObject(with:data) as? [String:Any],
              profile["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2",
              profile["memberScope"] as? String == member else { throw Failure.unavailable }
        return true
    }
    func enrollFirstTime(member: String, project: String, accessToken: String,
                         completion: @escaping (Result<[String: Any], Error>) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self,project == "rhkaerduobytsmezllpe",UUID(uuidString:member) != nil,
                  !accessToken.isEmpty,UIApplication.shared.applicationState == .active else {
                completion(.failure(SoulGolfEnrollmentNativeError.wrap(Failure.unavailable,operation:"enrollment_preflight")));return
            }
            var operation="enrollment_existing_profile_check"
            do {
                // Never replace an existing enrollment profile through the
                // first-time path. Existing identities use the separate
                // profile-only renewal transaction.
                operation="enrollment_existing_profile_check"
                guard try !self.hasEnrollmentProfile(member:member,project:project),
                      let caText=Bundle.main.object(forInfoDictionaryKey:"SoulGolfEnrollmentCADERBase64") as? String,
                      let caDER=Data(base64Encoded:caText),
                      SHA256.hash(data:caDER).map({String(format:"%02x",$0)}).joined()==SoulGolfDeviceEnrollmentV3.enrollmentCASHA256 else{
                    operation="enrollment_ca_validation";throw Failure.unavailable
                }
                operation="enrollment_pending_journal_validation"
                let pendingData=try self.pendingOrNil(member:member)
                operation="enrollment_key_generation"
                let privateKey=try self.key(member:member,create:true)
                guard let publicKey=SecKeyCopyPublicKey(privateKey),
                      let point=SecKeyCopyExternalRepresentation(publicKey,nil) as Data?,point.count==65,point.first==4 else{throw Failure.unavailable}
                let csrDER:Data
                if let encoded=pendingData?["csrDERBase64"] as? String,
                   let saved=Data(base64Encoded:encoded),
                   pendingData?["schemaVersion"] as? String=="soulgolf.device-enrollment-v3.pending.v1",
                   pendingData?["memberScope"] as? String==member,
                   pendingData?["publicKeyX963SHA256"] as? String==self.hash(point) {
                    csrDER=saved
                } else if pendingData != nil {
                    // Do not overwrite an incomplete challenge/commit journal.
                    guard pendingData?["commitAttempted"] as? Bool != true else { throw Failure.unavailable }
                    throw Failure.unavailable
                } else {
                    operation="enrollment_csr_creation"
                    let nonce=try self.randomData(count:32)
                    let info=SoulGolfCSRDER.info(point:point,nonce:self.base64URL(nonce))
                    var csrSigningError:Unmanaged<CFError>?
                    guard let signature=SecKeyCreateSignature(privateKey,.ecdsaSignatureMessageX962SHA256,info as CFData,&csrSigningError) as Data? else{
                        if let error=csrSigningError?.takeRetainedValue() {
                            throw SoulGolfDeviceEnrollmentV3.SecurityFailure(operation:operation,
                                domain:CFErrorGetDomain(error) as String,code:CFErrorGetCode(error))
                        }
                        throw Failure.unavailable
                    }
                    csrDER=SoulGolfCSRDER.csr(info:info,signature:signature)
                }
                let transport=SoulGolfDeviceEnrollmentV3(member:member,token:accessToken,privateKey:privateKey,
                    point:point,csr:csrDER,caDER:caDER){[weak self] result in
                    guard let self else{completion(.failure(SoulGolfEnrollmentNativeError.wrap(Failure.unavailable,operation:"enrollment_native_preparation")));return}
                    var importOperation="enrollment_signed_profile_validation"
                    do {
                        let value=try result.get()
                        guard let profile=value["profile"] as? [String:Any],
                              let signed=value["signedProfile"] as? [String:Any],
                              let certificateDER=value["clientCertificateDER"] as? Data,
                              let fingerprint=value["certificateSHA256"] as? String,
                              try !self.hasEnrollmentProfile(member:member,project:project) else{throw Failure.unavailable}
                        importOperation="enrollment_certificate_binding"
                        guard self.hash(certificateDER)==fingerprint,
                              let certificate=SecCertificateCreateWithData(nil,certificateDER as CFData) else{throw Failure.unavailable}
                        importOperation="enrollment_certificate_import"
                        let certAdd:[String:Any]=[kSecClass as String:kSecClassCertificate,kSecValueRef as String:certificate,kSecAttrLabel as String:self.identityLabel]
                        let certStatus=SecItemAdd(certAdd as CFDictionary,nil)
                        guard certStatus==errSecSuccess||certStatus==errSecDuplicateItem else{throw Failure.unavailable}
                        // Bind the returned certificate to the existing Secure
                        // Enclave key before the profile becomes authoritative.
                        var identities:CFTypeRef?
                        let identityQuery:[String:Any]=[kSecClass as String:kSecClassIdentity,kSecAttrLabel as String:self.identityLabel,
                            kSecReturnRef as String:true,kSecMatchLimit as String:kSecMatchLimitAll]
                        guard SecItemCopyMatching(identityQuery as CFDictionary,&identities)==errSecSuccess,
                              let list=identities as? [SecIdentity],list.count<=32,
                              list.contains(where:{identity in
                                  var cert:SecCertificate?,key:SecKey?
                                  return SecIdentityCopyCertificate(identity,&cert)==errSecSuccess && cert.map{self.hash(SecCertificateCopyData($0) as Data)==fingerprint}==true &&
                                      SecIdentityCopyPrivateKey(identity,&key)==errSecSuccess && key.map{(SecKeyCopyAttributes($0) as? [String:Any])?[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String}==true
                              }) else{throw Failure.unavailable}
                        importOperation="enrollment_profile_persistence"
                        var stored=profile;stored["signedProfile"]=signed
                        let profileBytes=try JSONSerialization.data(withJSONObject:stored,options:[.sortedKeys])
                        guard profileBytes.count<=65536 else{throw Failure.unavailable}
                        let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:self.profileService,kSecAttrAccount as String:project]
                        let attrs:[String:Any]=[kSecValueData as String:profileBytes,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
                        guard SecItemAdd(q.merging(attrs,uniquingKeysWith:{_,b in b}) as CFDictionary,nil)==errSecSuccess else{throw Failure.unavailable}
                        self.deletePending(member:member)
                        completion(.success(["status":"enrolled","providerRequests":0,"courseDataRead":false]))
                    } catch { completion(.failure(SoulGolfEnrollmentNativeError.wrap(error,operation:importOperation))) }
                }
                operation="enrollment_challenge_transport"
                transport.start(pending:pendingData)
            } catch { completion(.failure(SoulGolfEnrollmentNativeError.wrap(error,operation:operation))) }
        }
    }
    private func pendingOrNil(member:String)throws->[String:Any]?{
        var result:CFTypeRef?
        let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:SoulGolfDeviceEnrollmentV3.pendingService,kSecAttrAccount as String:member,kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        let status=SecItemCopyMatching(q as CFDictionary,&result)
        if status==errSecItemNotFound{return nil}
        guard status==errSecSuccess,let data=result as? Data,data.count<=65536,
              let object=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              object["schemaVersion"] as? String=="soulgolf.device-enrollment-v3.pending.v1",
              object["memberScope"] as? String==member else{throw Failure.unavailable}
        return object
    }
    private func deletePending(member:String){let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:pendingService,kSecAttrAccount as String:member];SecItemDelete(q as CFDictionary)}
    private func randomData(count:Int)throws->Data{var bytes=Data(count:count);let status=bytes.withUnsafeMutableBytes{SecRandomCopyBytes(kSecRandomDefault,count,$0.baseAddress!)};guard status==errSecSuccess else{throw Failure.unavailable};return bytes}
    private func base64URL(_ data:Data)->String{data.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")}
    private func request(member: String, project: String) throws -> Data {
        #if DEBUG && !targetEnvironment(simulator)
        guard project == "rhkaerduobytsmezllpe", UUID(uuidString:member) != nil else { throw Failure.unavailable }
        let privateKey = try key(member:member,create:true)
        guard let publicKey = SecKeyCopyPublicKey(privateKey), let point = SecKeyCopyExternalRepresentation(publicKey,nil) as Data?, point.count == 65, point.first == 4 else { throw Failure.unavailable }
        var random = Data(count:32)
        let status = random.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault,32,$0.baseAddress!) }; guard status == errSecSuccess else { throw Failure.unavailable }
        let nonce = random.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
        let fingerprint = hash(point), install = "GPS-" + fingerprint.prefix(32), created = Int64(Date().timeIntervalSince1970*1000)
        let info = SoulGolfCSRDER.info(point:point,nonce:nonce)
        guard let signature = SecKeyCreateSignature(privateKey,.ecdsaSignatureMessageX962SHA256,info as CFData,nil) as Data? else { throw Failure.unavailable }
        let p: [String: Any] = ["memberScope":member,"installationScope":install,"enrollmentNonce":nonce,"publicKeyX963SHA256":fingerprint,"createdAt":created]
        try store(service:pendingService,account:member,data:JSONSerialization.data(withJSONObject:p))
        return try JSONSerialization.data(withJSONObject:["schemaVersion":"soulgolf.synthetic-enrollment.v1","csrDERBase64":SoulGolfCSRDER.csr(info:info,signature:signature).base64EncodedString(),"publicKeyX963SHA256":fingerprint,"memberScope":member,"installationScope":install,"enrollmentNonce":nonce],options:[.sortedKeys])
        #else
        throw Failure.unavailable
        #endif
    }
    private func presenter() -> UIViewController? {
        var vc = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }.first { $0.isKeyWindow }?.rootViewController
        while let next = vc?.presentedViewController { vc = next }; return vc
    }
    func createLocalRequest(member: String, project: String, completion: @escaping (Result<Bool,Error>) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self, UIApplication.shared.applicationState == .active, let directory=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first else { completion(.failure(Failure.unavailable));return }
            do {
                let data=try self.request(member:member,project:project)
                var url=directory.appendingPathComponent("SoulGolf-GPS-enrollment-request.json")
                try data.write(to:url,options:[.atomic,.completeFileProtection]);try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
                var values=URLResourceValues();values.isExcludedFromBackup=true;try url.setResourceValues(values)
                completion(.success(true))
            } catch { completion(.failure(Failure.unavailable)) }
        }
    }
    func share(member: String, project: String, completion: @escaping (Result<Bool,Error>) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self, UIApplication.shared.applicationState == .active, let vc = self.presenter() else { completion(.failure(Failure.unavailable)); return }
            do {
                let bytes = try self.request(member:member,project:project)
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("SoulGolf-enrollment-"+UUID().uuidString+".json")
                try bytes.write(to:url,options:[.atomic,.completeFileProtection]);try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path); self.exportedFile = url
                let sheet = UIActivityViewController(activityItems:[url],applicationActivities:nil)
                sheet.excludedActivityTypes = [.postToFacebook,.postToTwitter,.message,.mail,.print,.copyToPasteboard,.assignToContact,.saveToCameraRoll,.addToReadingList]
                sheet.completionWithItemsHandler = { [weak self] _,done,_,_ in try? FileManager.default.removeItem(at:url);self?.exportedFile=nil;completion(.success(done)) }
                sheet.popoverPresentationController?.sourceView=vc.view; vc.present(sheet,animated:true)
            } catch { completion(.failure(Failure.unavailable)) }
        }
    }
    func importProfile(member: String, project: String, completion: @escaping (Result<Bool,Error>) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.pickerCompletion == nil, project == "rhkaerduobytsmezllpe", UUID(uuidString:member) != nil, UIApplication.shared.applicationState == .active, let vc=self.presenter() else { completion(.failure(Failure.unavailable));return }
            #if DEBUG
            self.expectedMember=member; self.pickerCompletion=completion
            let picker=UIDocumentPickerViewController(forOpeningContentTypes:[.json],asCopy:true);picker.delegate=self;picker.allowsMultipleSelection=false
            if let directory=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first {
                let staged=directory.appendingPathComponent("SoulGolf-device-provisioning.json")
                if FileManager.default.fileExists(atPath:staged.path) { self.documentPicker(picker,didPickDocumentsAt:[staged]);return }
            }
            vc.present(picker,animated:true)
            #else
            completion(.failure(Failure.unavailable))
            #endif
        }
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(.failure(Failure.cancelled)) }
    private func finish(_ result: Result<Bool,Error>) { let callback=pickerCompletion;pickerCompletion=nil;expectedMember=nil;callback?(result) }
    private func trusted(_ certificate: SecCertificate, ca: SecCertificate, host: String?) -> Bool {
        var trust: SecTrust?;let policy=SecPolicyCreateSSL(host != nil,host as CFString?)
        guard SecTrustCreateWithCertificates(certificate,policy,&trust)==errSecSuccess,let trust else { return false }
        SecTrustSetAnchorCertificates(trust,[ca] as CFArray);SecTrustSetAnchorCertificatesOnly(trust,true);return SecTrustEvaluateWithError(trust,nil)
    }
    private func readBounded(_ url: URL) throws -> Data {
        guard let stream=InputStream(url:url) else { throw Failure.unavailable };stream.open();defer { stream.close() };var out=Data();var buffer=[UInt8](repeating:0,count:4096)
        while true { let count=stream.read(&buffer,maxLength:buffer.count);if count==0 { return out };guard count>0,out.count+count<=65536 else { throw Failure.unavailable };out.append(contentsOf:buffer.prefix(count)) }
    }
    func documentPicker(_ controller: UIDocumentPickerViewController,didPickDocumentsAt urls: [URL]) {
        guard let member=expectedMember,let url=urls.first else { finish(.failure(Failure.unavailable));return }
        let accessed=url.startAccessingSecurityScopedResource();defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        do {
            let packageData=try readBounded(url)
            guard var package=try JSONSerialization.jsonObject(with:packageData) as? [String:Any] else{throw Failure.unavailable}
            if package["schemaVersion"] as? String=="soulgolf.gps.synthetic-session-package.v2" {try renewSession(package,member:member,controller:controller);return}
            let p=try pending(member:member),now=Date().timeIntervalSince1970*1000
            let version2=package["schemaVersion"] as? String == "soulgolf.gps.provisioning.v2"
            var stableProfile:[String:Any]?
            if version2 {
                guard let profile=package["profile"] as? [String:Any],let session=package["sessionAuthorization"] as? [String:Any],let caText=profile["caDERBase64"] as? String,let der=Data(base64Encoded:caText),let ca=SecCertificateCreateWithData(nil,der as CFData),let created=package["createdAt"] as? Double,let importBy=package["importBy"] as? Double,importBy>now,importBy-created<=1800000,let start=p["createdAt"] as? Double,now<start+1800000 else{throw Failure.unavailable}
                try SoulGolfGPSV2.signed(package["signedProfile"],expected:profile,ca:ca,limit:16384)
                try SoulGolfGPSV2.signed(package["signedSession"],expected:session,ca:ca,limit:32768)
                let review=try SoulGolfGPSV2.validate(profile:profile,session:session,member:member,now:now)
                var saved=profile;saved["sessionAuthorization"]=session;saved["signedProfile"]=package["signedProfile"];saved["signedSession"]=package["signedSession"];stableProfile=saved
                var compatibility=profile;compatibility["review"]=review;package["profile"]=compatibility;package["expiresAt"]=min(importBy,start+1800000)
            }
            guard version2 || package["schemaVersion"] as? String == "soulgolf.gps.provisioning.v1",let e=package["enrollment"] as? [String:Any],let profile=package["profile"] as? [String:Any],let review=profile["review"] as? [String:Any],let binding=review["binding"] as? [String:Any] else { throw Failure.unavailable }
            guard let start=p["createdAt"] as? Double,now>=start,now-start<=1800000,
                  ["memberScope","installationScope","enrollmentNonce","publicKeyX963SHA256"].allSatisfy({ (e[$0] as? String)==(p[$0] as? String) }),e["memberScope"] as? String==member,
                  profile["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",review["sourceClass"] as? String=="SCHEMA_FIXTURE",review["publicId"] as? String=="SYNTHETIC-OTTERKILL",binding["memberScope"] as? String==member,binding["installationScope"] as? String==e["installationScope"] as? String,(binding["grantScope"] as? String)?.hasPrefix("SYNTHETIC-")==true,
                  let created=package["createdAt"] as? Double,created>=start-5000,created<=now,let expires=package["expiresAt"] as? Double,expires>now,expires<=start+1800000,
                  let until=review["displayUntil"] as? Double,until>now,(version2 || until<=expires),
                  let origin=profile["origin"] as? String,let serverURL=URL(string:origin),serverURL.scheme=="https",let host=serverURL.host,
                  let certString=package["clientCertificateDERBase64"] as? String,let certData=Data(base64Encoded:certString),let cert=SecCertificateCreateWithData(nil,certData as CFData),
                  let caString=profile["caDERBase64"] as? String,let caData=Data(base64Encoded:caString),let ca=SecCertificateCreateWithData(nil,caData as CFData),
                  let serverString=package["serverCertificateDERBase64"] as? String,let serverData=Data(base64Encoded:serverString),let server=SecCertificateCreateWithData(nil,serverData as CFData),
                  hash(certData)==profile["clientCertificateSHA256"] as? String,hash(serverData)==profile["serverCertificateSHA256"] as? String,trusted(cert,ca:ca,host:nil),trusted(server,ca:ca,host:host) else { throw Failure.unavailable }
            let privateKey=try key(member:member,create:false)
            guard let pub=SecKeyCopyPublicKey(privateKey),let point=SecKeyCopyExternalRepresentation(pub,nil) as Data?,hash(point)==e["publicKeyX963SHA256"] as? String,(!version2 || hash(point)==profile["publicKeyX963SHA256"] as? String),let certPub=SecCertificateCopyKey(cert),let certPoint=SecKeyCopyExternalRepresentation(certPub,nil) as Data?,point==certPoint else { throw Failure.unavailable }
            let profileData=try JSONSerialization.data(withJSONObject:stableProfile ?? profile,options:[.sortedKeys]);guard profileData.count<=(version2 ? 65536 : 16384),presenter() != nil else { throw Failure.unavailable }
            let alert=UIAlertController(title:"Trust synthetic Development server?",message:origin+"\n\nCompare this CA SHA-256 with the owner's private issuer Terminal:\n"+hash(caData)+"\n\nSynthetic only. No STRACKA data or Watch geometry.",preferredStyle:.alert)
            alert.addAction(UIAlertAction(title:"Cancel",style:.cancel) { [weak self] _ in self?.finish(.failure(Failure.cancelled)) })
            alert.addAction(UIAlertAction(title:"Fingerprint matches — Import",style:.default) { [weak self] _ in
                guard let self,UIApplication.shared.applicationState == .active,Date().timeIntervalSince1970*1000 < expires else { self?.finish(.failure(Failure.unavailable));return }
                do {
                    let add: [String:Any]=[kSecClass as String:kSecClassCertificate,kSecValueRef as String:cert,kSecAttrLabel as String:self.identityLabel]
                    let status=SecItemAdd(add as CFDictionary,nil);guard status==errSecSuccess||status==errSecDuplicateItem else { throw Failure.unavailable }
                    try self.store(service:self.profileService,account:"rhkaerduobytsmezllpe",data:profileData)
                    let query: [String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:self.pendingService,kSecAttrAccount as String:member];SecItemDelete(query as CFDictionary)
                    self.finish(.success(true))
                } catch { self.finish(.failure(Failure.unavailable)) }
            })
            let show: () -> Void = { [weak self] in self?.presenter()?.present(alert,animated:true) }
            if controller.presentingViewController != nil { controller.dismiss(animated:true,completion:show) } else { show() }
        } catch { finish(.failure(Failure.unavailable)) }
    }
}
#endif
