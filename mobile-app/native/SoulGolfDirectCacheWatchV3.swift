import Foundation
import Security

/// Stores only a bounded owner-field diagnostic trail. No account/device/round
/// identifiers, URL, headers, payload, signature or error description are kept.
enum SoulGolfDirectCacheWatchV3Diagnostics {
    private static let resumeKey = "soulgolf.resume-decisions.v1"
    private static let lock = NSLock()
    private static let key = "soulgolf.direct-cache-watch-v3.diagnostics.v1"
    private static let stages:Set<String> = [
        "round_intent_armed","round_intent_blocked","app_foregrounded","app_backgrounded",
        "round_state_restore_started","round_state_restored","round_state_restore_rejected",
        "v2_round_resume_callback_entered","v2_round_resume_rejected","v2_coordinator_started",
        "v2_prepare_started","v2_prepare_rejected","v2_preparation_ready",
        "v2_delivery_started","v2_delivery_rejected","v2_native_send_started","v2_native_send_returned",
        "v2_watch_challenge_returned","v2_watch_packet_acknowledged","v2_watch_packet_rejected","v2_watch_display_confirmed",
        "v2_cache_reopened","v2_watch_challenge_sent","v2_packet_transmission_started",
        "v2_watch_packet_received","v2_watch_signature_validated","v2_watch_signature_rejected",
        "v2_watch_payload_validated","v2_watch_payload_rejected","v2_watch_display_model_published",
        "feature_gate_rejected","round_preflight_rejected","native_bridge_missing","authorization_preflight_started",
        "cache_snapshot_verified","profile_or_challenge_call_started","profile_or_challenge_call_returned",
        "challenge_verified","phone_proof_created","authorization_call_started","authorization_call_returned",
        "authorization_verified","watch_send_call_started","watch_send_call_returned","client_flow_failed",
        "native_request_created","native_request_sent","native_tls_rejected","native_http_response",
        "native_http_rejected","native_transport_failed","native_response_contract_rejected","native_preflight_rejected",
        "course_selection_started","course_selection_completed","native_bridge_availability_checked",
        "profile_state_check_started","profile_state_check_completed","enrollment_initiation_started",
        "native_tls_challenge","native_tls_verified","native_http_dispatch_started",
        "course_cache_read_started","course_cache_hit","course_cache_miss","course_cache_read_unavailable",
        "course_cache_fallback_authorization_started","v2_map_ready_rejected","v2_map_ready_skipped","v2_map_ready_resume",
        "course_discovery_started","course_discovery_returned","course_discovery_failed",
        "round_score_entry_checked","round_score_binding_checked","round_resume_checkpoint","v2_native_payload_checked","course_overview_camera","course_overview_availability","course_overview_mount","course_overview_imagery",
        "course_geometry_started","course_geometry_returned","course_geometry_failed","course_geometry_rendered",
        "course_acquisition_started","course_acquisition_returned","course_acquisition_failed"
    ]
    private static let routes:Set<String> = ["profile_renewal","watch_authorization","course_acquisition","watch_v2_delivery","none"]
    private static let validationCategories:Set<String> = [
        "profile_payload_not_json","profile_key_set_invalid","profile_schema_invalid","profile_revision_invalid",
        "profile_enrollment_id_mismatch","profile_project_mismatch","profile_member_binding_mismatch",
        "profile_installation_binding_mismatch","profile_public_key_binding_mismatch","profile_certificate_hash_mismatch",
        "profile_ca_binding_mismatch","profile_origin_mismatch","profile_tls_mode_mismatch",
        "profile_server_leaf_pin_mismatch","profile_enrollment_expiry_mismatch","profile_certificate_expiry_mismatch",
        "profile_issued_at_invalid","profile_enrollment_ttl_exceeded","profile_certificate_ttl_exceeded",
        "profile_ca_signature_invalid"
    ]
    static func record(stage:String,code:String,route:String,httpStatus:Int?=nil,operation:String?=nil,errorDomain:String?=nil,errorCode:Int?=nil,validationCategory:String?=nil,attemptId:String?=nil,timestamp:Int64=Int64(Date().timeIntervalSince1970*1000)) {
        guard stages.contains(stage),routes.contains(route),code.range(of:"^[a-z0-9_-]{1,64}$",options:.regularExpression) != nil else{return}
        lock.lock();defer{lock.unlock()}
        var events=UserDefaults.standard.array(forKey:key) as? [[String:Any]] ?? []
        events.removeAll { (($0["timestamp"] as? NSNumber)?.int64Value ?? 0) < timestamp-24*60*60*1000 }
        var event:[String:Any] = ["stage":stage,"code":code,"route":route,"timestamp":timestamp]
        if let httpStatus,httpStatus>=100,httpStatus<=599{event["httpStatus"]=httpStatus}
        if let operation,operation.range(of:"^[a-z0-9_]{1,64}$",options:.regularExpression) != nil{event["operation"]=operation}
        if let errorDomain,errorDomain.range(of:"^[A-Za-z0-9._-]{1,96}$",options:.regularExpression) != nil{event["errorDomain"]=errorDomain}
        if let errorCode,errorCode >= Int32.min,errorCode <= Int32.max{event["errorCode"]=errorCode}
        if let validationCategory,Self.validationCategories.contains(validationCategory){event["validationCategory"]=validationCategory}
        if let attemptId,(stage.hasPrefix("course_discovery_") || stage.hasPrefix("course_geometry_") || stage.hasPrefix("course_overview_") || stage=="round_score_entry_checked" || stage=="round_score_binding_checked" || stage=="round_resume_checkpoint" || stage=="v2_native_payload_checked"),
           attemptId.range(of:"^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$",options:.regularExpression) != nil {
            event["attemptId"]=attemptId
        }
        if event["attemptId"] != nil && ["round_score_entry_checked","round_score_binding_checked","round_resume_checkpoint","v2_native_payload_checked"].contains(stage) {
            var decisions=UserDefaults.standard.array(forKey:resumeKey) as? [[String:Any]] ?? []
            decisions.removeAll { (($0["timestamp"] as? NSNumber)?.int64Value ?? 0)<timestamp-24*60*60*1000 }
            let alreadyRecorded=decisions.contains {
                $0["attemptId"] as? String == attemptId && $0["stage"] as? String == stage &&
                $0["operation"] as? String == operation &&
                (stage != "round_resume_checkpoint" || $0["code"] as? String == code)
            }
            if !alreadyRecorded { decisions.append(event) }
            UserDefaults.standard.set(Array(decisions.suffix(32)),forKey:resumeKey)
        }
        events.append(event)
        if events.count>32{events.removeFirst(events.count-32)}
        UserDefaults.standard.set(events,forKey:key)
    }
    /// Native transport diagnostics share the same bounded, data-free ring as
    /// the Development support screen. Production and non-owner members never
    /// write these records, even if a call site accidentally invokes it.
    static func recordOwner(member:String,stage:String,code:String,route:String,httpStatus:Int?=nil,operation:String?=nil,errorDomain:String?=nil,errorCode:Int?=nil,validationCategory:String?=nil,attemptId:String?=nil) {
        #if SOULGOLF_OWNER_FIELD_TEST
        guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String == "rhkaerduobytsmezllpe",
              let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
              owner.caseInsensitiveCompare(member) == .orderedSame else { return }
        record(stage:stage,code:code,route:route,httpStatus:httpStatus,operation:operation,errorDomain:errorDomain,errorCode:errorCode,validationCategory:validationCategory,attemptId:attemptId)
        #else
        _ = (member,stage,code,route,httpStatus,operation,errorDomain,errorCode,validationCategory)
        #endif
    }
    static func read()->[[String:Any]] {
        let cutoff=Int64(Date().timeIntervalSince1970*1000)-24*60*60*1000
        let events=(UserDefaults.standard.array(forKey:key) as? [[String:Any]] ?? []).filter{(($0["timestamp"] as? NSNumber)?.int64Value ?? 0)>=cutoff}
        return Array(events.suffix(32))
    }
}
import CryptoKit
import CoreFoundation

/// Shared, cache-bound V3 schema and cryptographic primitives. It never reads
/// course rows from JavaScript and never stores licensed course data.
enum SoulGolfDirectCacheWatchV3 {
    enum SelectionFailure: String, Error {
        case requestedIdentityInvalid = "selection_requested_identity_invalid"
        case cacheSelectionMissing = "selection_cache_selection_missing"
        case cacheSelectionIdentityMismatch = "selection_cache_identity_mismatch"
        case cacheSelectionTeePairMismatch = "selection_cache_tee_pair_mismatch"
        case teeCardTableInvalid = "selection_tee_card_table_invalid"
        case teeCardMissing = "selection_tee_card_missing"
        case teeCardAmbiguous = "selection_tee_card_ambiguous"
        case teeCardIdentityMismatch = "selection_tee_card_identity_mismatch"
        case teeCardHoleCountInvalid = "selection_tee_card_hole_count_invalid"
        case teePairIncomplete = "selection_tee_pair_incomplete"
        case teePairIdentityMismatch = "selection_tee_pair_identity_mismatch"
        case teePairCardInvalid = "selection_tee_pair_card_invalid"
        case teePairHoleAssociationInvalid = "selection_tee_pair_hole_association_invalid"
    }
    enum Failure: Error { case schema, source, sourceEvidence, sourceUnitEvidence, courseFacts, holeIdentity, identity, signature, expiry, selection, selectionDetail(SelectionFailure), encoding }
    static let route = "/session5/scorecard-watch-direct-v3"
    static let requestSchema = "soulgolf.scorecard-watch.authorization-request.v3"
    static let challengeSchema = "soulgolf.scorecard-watch.authorization-challenge.v3"
    static let proofSchema = "soulgolf.scorecard-watch.cache-proof.v3"
    static let authorizationSchema = "soulgolf.scorecard-watch.authorization.v3"
    static let accessSchema = "soulgolf.course-cache-access.v2"
    static let safeInteger: Int64 = 9_007_199_254_740_991
    static let renewalChallengeKeys = Set("schemaVersion challengeId nonceBase64 memberScope installationScope clientCertificateSHA256 publicKeyX963SHA256 watchInstallationScope pairGeneration pairRevision roundId roundRevision coursePublicId courseId teeId providerId sourcePermissionSHA256 sourceAcquisitionSHA256 sourceAccessSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil sourceAccessSchemaVersion sourceAccessSignerKeyId entitlementRevision providerUpdateRevision profileRevision issuedAt expiresAt".split(separator: " ").map(String.init))
    static let renewalProofKeys = Set("schemaVersion canonicalization purpose challengeId challengePayloadSHA256 challengeNonceSHA256 memberScope installationScope clientCertificateSHA256 publicKeyX963SHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceAccessSHA256 sourceNormalizedSHA256 providerId coursePublicId sourceFetchedAt sourceExpiresAt profileRevision issuedAt expiresAt".split(separator: " ").map(String.init))
    static let endpointProfileMigrationChallengeKeys = Set("schemaVersion challengeId nonceBase64 memberScope installationScope enrollmentId clientCertificateSHA256 publicKeyX963SHA256 priorProfileSHA256 priorProfileRevision targetOrigin targetServerCertificateSHA256 tlsTrust issuedAt expiresAt".split(separator:" ").map(String.init))
    static let endpointProfileMigrationProofKeys = Set("schemaVersion canonicalization purpose challengeId challengePayloadSHA256 nonceSHA256 memberScope installationScope enrollmentId clientCertificateSHA256 publicKeyX963SHA256 priorProfileSHA256 targetOrigin targetServerCertificateSHA256 tlsTrust issuedAt expiresAt signatureDerBase64".split(separator:" ").map(String.init))

    static let challengeKeys = Set("schemaVersion challengeId nonceBase64 memberScope phoneInstallationScope phoneCertificateSHA256 watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence courseId teeId holesSnapshotSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil providerId sourceAccessSchemaVersion sourceAccessSHA256 sourceAccessSignerKeyId entitlementRevision providerUpdateRevision pairValidUntil roundValidUntil entitlementAccessUntil issuedAt expiresAt".split(separator: " ").map(String.init))
    static let proofKeys = Set("schemaVersion canonicalization purpose challengeId challengeNonceSHA256 challengePayloadSHA256 memberScope phoneInstallationScope phoneCertificateSHA256 watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence courseId teeId holeCount holesSnapshotSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil sourceAccessSchemaVersion sourceAccessSHA256 sourceAccessSignerKeyId providerId entitlementRevision providerUpdateRevision pairValidUntil roundValidUntil entitlementAccessUntil issuedAt expiresAt watchPersistence serverCourseDataPersistence providerRequests paidRequestsAuthorized".split(separator: " ").map(String.init))
    static let authorizationKeys = Set("schemaVersion memberScope phoneInstallationScope phoneCertificateSHA256 watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence courseId teeId holeCount holesSnapshotSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil sourceAccessSchemaVersion sourceAccessSHA256 sourceAccessSignerKeyId providerId entitlementRevision providerUpdateRevision pairValidUntil roundValidUntil entitlementAccessUntil issuedAt expiresAt dataTransferMode watchPersistence serverCourseDataPersistence providerRequests paidRequestsAuthorized".split(separator: " ").map(String.init))
    static let contextKeys = Set("memberScope phoneInstallationScope phoneCertificateSHA256 watchInstallationScope pairingBindingSHA256 pairGeneration pairRevision roundId roundRevision sequence courseId teeId holesSnapshotSHA256 sourcePermissionSHA256 sourceAcquisitionSHA256 sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt sourceAccessValidUntil providerId sourceAccessSchemaVersion sourceAccessSHA256 sourceAccessSignerKeyId entitlementRevision providerUpdateRevision pairValidUntil roundValidUntil entitlementAccessUntil issuedAt expiresAt".split(separator: " ").map(String.init))

    struct Snapshot {
        let courseData: [String: Any]
        let digest: String
        let courseDisplayName: String?
        let selectedTeeIDs: [String]
        let selectedTeeNames: [String]
        let geometryHoleCount: Int
        let permissionSHA256: String
        let acquisitionSHA256: String
        let normalizedSHA256: String
        let fetchedAt, expiresAt, accessValidUntil, providerUpdateSequence, providerUpdateRevision, entitlementRevision: Int64
        let sourceAccessSHA256, sourceAccessSignerKeyId: String
    }
    struct Identity {
        let memberScope, installationScope, phoneCertificateSHA256, phonePublicKeySHA256: String
        let watchInstallationScope, pairingBindingSHA256, roundId, courseId, teeId: String
        let roundRevision: Int64
    }

    static func sha(_ bytes: Data) -> String { SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined() }
    static func object(_ bytes: Data, maximum: Int = 16_384) throws -> [String: Any] {
        guard !bytes.isEmpty, bytes.count <= maximum, let value = try JSONSerialization.jsonObject(with: bytes) as? [String: Any] else { throw Failure.encoding }
        return value
    }
    static func exact(_ value: [String: Any], _ keys: Set<String>) -> Bool { Set(value.keys) == keys }
    static func signedPayload(_ envelope: [String: Any], ca: SecCertificate, maximum: Int = 16_384) throws -> Data {
        guard exact(envelope, Set(["algorithm", "payloadBase64", "signatureBase64"])),
              envelope["algorithm"] as? String == "ECDSA-SHA256",
              let payloadText = envelope["payloadBase64"] as? String, payloadText.utf8.count <= maximum * 2,
              let payload = Data(base64Encoded: payloadText), !payload.isEmpty, payload.count <= maximum, payload.base64EncodedString() == payloadText,
              let signatureText = envelope["signatureBase64"] as? String, signatureText.utf8.count <= 512,
              let signature = Data(base64Encoded: signatureText), !signature.isEmpty, signature.base64EncodedString() == signatureText,
              let key = SecCertificateCopyKey(ca), SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, signature as CFData, nil) else { throw Failure.signature }
        return payload
    }
    static func verifyRenewalChallenge(_ envelope:[String:Any],ca:SecCertificate,identity:Identity,snapshot:Snapshot,
                                       now:Int64)->(payload:[String:Any],bytes:Data)?{
        guard let bytes=try? signedPayload(envelope,ca:ca,maximum:8_192),
              let p=try? object(bytes,maximum:8_192), exact(p,renewalChallengeKeys),
              p["schemaVersion"] as? String == "soulgolf.device-profile.renewal-challenge.v3",
              p["memberScope"] as? String == identity.memberScope,
              p["installationScope"] as? String == identity.installationScope,
              p["clientCertificateSHA256"] as? String == identity.phoneCertificateSHA256,
              p["publicKeyX963SHA256"] as? String == identity.phonePublicKeySHA256,
              p["watchInstallationScope"] as? String == identity.watchInstallationScope,
              p["roundId"] as? String == identity.roundId, integer(p["roundRevision"]) == identity.roundRevision,
              p["coursePublicId"] as? String == "2XS4FGGP", p["courseId"] as? String == identity.courseId,
              p["teeId"] as? String == identity.teeId, p["providerId"] as? String == "STRACKA_GI",
              p["sourcePermissionSHA256"] as? String == snapshot.permissionSHA256,
              p["sourceAcquisitionSHA256"] as? String == snapshot.acquisitionSHA256,
              p["sourceAccessSHA256"] as? String == snapshot.sourceAccessSHA256,
              p["sourceNormalizedSHA256"] as? String == snapshot.normalizedSHA256,
              integer(p["sourceFetchedAt"]) == snapshot.fetchedAt,
              integer(p["sourceExpiresAt"]) == snapshot.expiresAt,
              integer(p["sourceAccessValidUntil"]) == snapshot.accessValidUntil,
              p["sourceAccessSchemaVersion"] as? String == accessSchema,
              p["sourceAccessSignerKeyId"] as? String == snapshot.sourceAccessSignerKeyId,
              integer(p["profileRevision"]) != nil,
              let id=p["challengeId"] as? String,id.range(of:"^[A-Za-z0-9_-]{32}$",options:.regularExpression) != nil,
              let nonceText=p["nonceBase64"] as? String,let nonce=Data(base64Encoded:nonceText),nonce.count==32,nonce.base64EncodedString()==nonceText,
              let issued=integer(p["issuedAt"]),let expires=integer(p["expiresAt"]),issued<=now,now<expires,
              expires-issued<=60_000,expires<=snapshot.expiresAt,expires<=snapshot.accessValidUntil,
              integer(p["pairGeneration"]).map({$0>0}) == true,integer(p["pairRevision"]).map({$0>0}) == true else{return nil}
        return(p,bytes)
    }
    static func renewalProof(challenge:[String:Any],challengeBytes:Data,identity:Identity,snapshot:Snapshot,
                             profileRevision:Int64,signingKey:SecKey,now:Int64)throws->[String:Any]{
        guard let nonceText=challenge["nonceBase64"] as? String,let nonce=Data(base64Encoded:nonceText),nonce.count==32,
              let id=challenge["challengeId"] as? String,let issued=integer(challenge["issuedAt"]),
              let expires=integer(challenge["expiresAt"]),expires>now,issued<=now else{throw Failure.identity}
        let value:[String:Any]=["schemaVersion":"soulgolf.device-profile.renewal-proof.v3",
          "canonicalization":"sorted-keys-utf8-v1","purpose":"soulgolf.device-profile.renewal.v3",
          "challengeId":id,"challengePayloadSHA256":sha(challengeBytes),"challengeNonceSHA256":sha(nonce),
          "memberScope":identity.memberScope,"installationScope":identity.installationScope,
          "clientCertificateSHA256":identity.phoneCertificateSHA256,"publicKeyX963SHA256":identity.phonePublicKeySHA256,
          "sourcePermissionSHA256":snapshot.permissionSHA256,"sourceAcquisitionSHA256":snapshot.acquisitionSHA256,
          "sourceAccessSHA256":snapshot.sourceAccessSHA256,"sourceNormalizedSHA256":snapshot.normalizedSHA256,
          "providerId":"STRACKA_GI","coursePublicId":"2XS4FGGP","sourceFetchedAt":snapshot.fetchedAt,
          "sourceExpiresAt":snapshot.expiresAt,"profileRevision":profileRevision,"issuedAt":issued,"expiresAt":expires]
        guard exact(value,renewalProofKeys),let bytes=try? sortedJSON(value),bytes.count<=8_192,
              let signature=SecKeyCreateSignature(signingKey,.ecdsaSignatureMessageX962SHA256,bytes as CFData,nil) as Data? else{throw Failure.signature}
        return ["algorithm":"ECDSA-SHA256","payloadBase64":bytes.base64EncodedString(),"signatureBase64":signature.base64EncodedString()]
    }
    /// Builds Session 5's cache-independent existing-enrollment profile proof.
    /// This proof is bound to the already verified CA-signed challenge and the
    /// actual system-PKI TLS peer leaf; it contains no cache/acquisition fields.
    static func endpointProfileMigrationProof(challenge:[String:Any],challengeBytes:Data,member:String,installation:String,
        enrollmentId:String,clientCertificateSHA256:String,publicKeyX963SHA256:String,priorProfileSHA256:String,
        peerLeafSHA256:String,signingKey:SecKey,now:Int64)throws->[String:Any]{
        guard exact(challenge,endpointProfileMigrationChallengeKeys),
              challenge["schemaVersion"] as? String=="soulgolf.gps.endpoint-profile-renewal.v1.challenge.v1",
              challenge["memberScope"] as? String==member,challenge["installationScope"] as? String==installation,
              challenge["enrollmentId"] as? String==enrollmentId,
              challenge["clientCertificateSHA256"] as? String==clientCertificateSHA256,
              challenge["publicKeyX963SHA256"] as? String==publicKeyX963SHA256,
              challenge["priorProfileSHA256"] as? String==priorProfileSHA256,
              challenge["targetOrigin"] as? String=="https://golf-dev.soulanova.com",
              challenge["targetServerCertificateSHA256"] as? String==peerLeafSHA256,
              challenge["tlsTrust"] as? String=="system-pki-hostname-validated+signed-leaf-sha256",
              let challengeId=challenge["challengeId"] as? String,challengeId.range(of:"^[a-f0-9]{48}$",options:.regularExpression) != nil,
              let nonceText=challenge["nonceBase64"] as? String,let nonce=Data(base64Encoded:nonceText),nonce.count==32,nonce.base64EncodedString()==nonceText,
              let issued=integer(challenge["issuedAt"]),let expires=integer(challenge["expiresAt"]),expires-issued==60_000,
              issued<=now,now<expires else{throw Failure.identity}
        let unsigned:[String:Any]=["schemaVersion":"soulgolf.gps.endpoint-profile-renewal.v1.proof.v1",
          "canonicalization":"sorted-keys-utf8-v1","purpose":"soulgolf.gps.endpoint-profile-renewal.v1",
          "challengeId":challengeId,"challengePayloadSHA256":sha(challengeBytes),"nonceSHA256":sha(nonce),
          "memberScope":member,"installationScope":installation,"enrollmentId":enrollmentId,
          "clientCertificateSHA256":clientCertificateSHA256,"publicKeyX963SHA256":publicKeyX963SHA256,
          "priorProfileSHA256":priorProfileSHA256,"targetOrigin":"https://golf-dev.soulanova.com",
          "targetServerCertificateSHA256":peerLeafSHA256,"tlsTrust":"system-pki-hostname-validated+signed-leaf-sha256",
          "issuedAt":issued,"expiresAt":expires]
        guard exact(unsigned,endpointProfileMigrationProofKeys.subtracting(["signatureDerBase64"])),
              let canonical=try? canonicalJSON(unsigned),canonical.count<=8192,
              let signature=SecKeyCreateSignature(signingKey,.ecdsaSignatureMessageX962SHA256,canonical as CFData,nil) as Data? else{throw Failure.signature}
        var proof=unsigned;proof["signatureDerBase64"]=signature.base64EncodedString()
        guard exact(proof,endpointProfileMigrationProofKeys) else{throw Failure.encoding}
        return proof
    }
    static func sortedJSON(_ value: [String: Any]) throws -> Data {
        try canonicalJSON(value)
    }
    /// JavaScript's canonical proof contract orders object keys by UTF-8 bytes.
    /// Foundation's `.sortedKeys` uses a different ordering for mixed-case keys.
    private static func canonicalJSON(_ value: Any) throws -> Data {
        if let object = value as? [String: Any] {
            let keys = object.keys.sorted { Array($0.utf8).lexicographicallyPrecedes(Array($1.utf8)) }
            var output = Data([0x7b])
            for (index, key) in keys.enumerated() {
                if index > 0 { output.append(0x2c) }
                output.append(try canonicalJSON(key)); output.append(0x3a)
                guard let child = object[key] else { throw Failure.encoding }
                output.append(try canonicalJSON(child))
            }
            output.append(0x7d)
            return output
        }
        if let array = value as? [Any] {
            var output = Data([0x5b])
            for (index, child) in array.enumerated() { if index > 0 { output.append(0x2c) }; output.append(try canonicalJSON(child)) }
            output.append(0x5d)
            return output
        }
        guard JSONSerialization.isValidJSONObject(value) == false,
              let bytes = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .withoutEscapingSlashes]) else { throw Failure.encoding }
        return bytes
    }
    static func integer(_ value: Any?) -> Int64? {
        guard let n = value as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), n.doubleValue.isFinite,
              n.doubleValue.rounded(.towardZero) == n.doubleValue, n.doubleValue >= 0, n.doubleValue <= Double(safeInteger) else { return nil }
        return n.int64Value
    }
    static func safeID(_ value: String?) -> Bool {
        guard let value, !value.isEmpty, value.utf8.count <= 150,
              value.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil else { return false }
        return true
    }
    private static func selectedCard(courseId: String, teeId: String, teeCards: [[String: Any]]) -> Result<[String: Any], SelectionFailure> {
        let matches = teeCards.filter {
            SoulGolfSourceID.canonicalText($0["courseId"]) == courseId &&
            SoulGolfSourceID.canonicalText($0["teeId"]) == teeId
        }
        guard !matches.isEmpty else { return .failure(.teeCardMissing) }
        guard matches.count == 1 else { return .failure(.teeCardAmbiguous) }
        let card = matches[0]
        guard SoulGolfSourceID.canonicalText(card["courseId"]) == courseId,
              SoulGolfSourceID.canonicalText(card["teeId"]) == teeId else { return .failure(.teeCardIdentityMismatch) }
        return .success(card)
    }
    /// Assemble an explicitly selected 18-hole member pairing from the exact
    /// front/back source cards. No colors, names, ordering, or ratings are used
    /// to infer a pair here; the encrypted member selection supplies both IDs.
    private static func pairedNineRows(courseId: String, roundTeeId: String, selection: SoulGolfDeviceCourseCache.Selection,
                                       teeCards: [[String: Any]], root: [String: Any]) -> Result<[[String: Any]], SelectionFailure> {
        guard let frontJSON = selection.frontTeeIdJSON, let backJSON = selection.backTeeIdJSON,
              let frontId = SoulGolfSourceID.canonicalText(fromJSON: frontJSON),
              let backId = SoulGolfSourceID.canonicalText(fromJSON: backJSON), frontId != backId else { return .failure(.teePairIncomplete) }
        // UnifiedTeeChoice IDs are the explicit front tee ID. The side currently
        // shown on the course screen may be either member of that same pair.
        guard roundTeeId == frontId,
              let currentTeeId = SoulGolfSourceID.canonicalText(fromJSON: selection.teeIdJSON),
              currentTeeId == frontId || currentTeeId == backId else { return .failure(.teePairIdentityMismatch) }
        let front: [String: Any], back: [String: Any]
        switch selectedCard(courseId: courseId, teeId: frontId, teeCards: teeCards) {
        case .failure(let failure): return .failure(failure)
        case .success(let value): front = value
        }
        switch selectedCard(courseId: courseId, teeId: backId, teeCards: teeCards) {
        case .failure(let failure): return .failure(failure)
        case .success(let value): back = value
        }
        guard let frontRows = front["holes"] as? [[String: Any]], frontRows.count == 9,
              let backRows = back["holes"] as? [[String: Any]], backRows.count == 9 else { return .failure(.teePairCardInvalid) }
        guard let rootRows = root["holes"] as? [[String: Any]], rootRows.count == 18 else { return .failure(.teePairHoleAssociationInvalid) }

        // The provider's root collection and tee scorecards describe the same
        // holes using different fields and may have different source ordering.
        // Canonical card numbers come from the selected, normalized tee rows;
        // root rows establish membership by provider hole ID only. Never infer
        // a number from root array position, ID magnitude, or sourceHoleNumber.
        var rootIDs = Set<String>()
        for row in rootRows {
            guard let id = canonicalSourceID(row["holeId"]), rootIDs.insert(id).inserted else {
                return .failure(.teePairHoleAssociationInvalid)
            }
        }
        guard rootIDs.count == 18 else { return .failure(.teePairHoleAssociationInvalid) }

        var joined = [[String: Any]](), joinedIDs = Set<String>()
        for (cardRows, expected) in [(frontRows, 1...9), (backRows, 10...18)] {
            guard cardRows.count == 9 else { return .failure(.teePairCardInvalid) }
            let numbers = cardRows.compactMap { integer($0["canonicalHoleNumber"]) }
            guard numbers.count == 9, Set(numbers).count == 9,
                  expected.allSatisfy({ number in numbers.filter { $0 == Int64(number) }.count == 1 }) else {
                return .failure(.teePairCardInvalid)
            }
            var cardIDs = Set<String>()
            for number in expected {
                guard let row = cardRows.first(where: { integer($0["canonicalHoleNumber"]) == Int64(number) }),
                      let id = canonicalSourceID(row["holeId"]), rootIDs.contains(id),
                      cardIDs.insert(id).inserted, joinedIDs.insert(id).inserted else {
                    return .failure(.teePairHoleAssociationInvalid)
                }
                joined.append(row)
            }
        }
        guard joined.count == 18, joinedIDs.count == 18, joinedIDs == rootIDs else {
            return .failure(.teePairHoleAssociationInvalid)
        }
        return .success(joined)
    }
    private static func canonicalSourceID(_ value: Any?) -> String? {
        // The normalized provider cache stores hole IDs as integral numbers,
        // while the V3 envelope carries IDs as text. Canonicalize only safe
        // string/integer IDs; the sourceNormalizedSHA256 still binds the exact
        // original typed cache and unsupported values remain rejected.
        guard let text = SoulGolfSourceID.canonicalText(value), safeID(text) else { return nil }
        return text
    }
    /// Owner-only, in-memory structural report over a cache record that has
    /// already passed signed/encrypted restore and member/device binding.
    /// It reports every root/front/back association independently so one
    /// failure does not hide later mismatches. It never returns course facts,
    /// coordinates, geometry, signatures, or source payloads.
    static func ownerStructuralDiagnostic(read: SoulGolfDeviceCourseCache.Read, courseId: String, roundTeeId: String) -> [String: Any] {
        func dictionary(_ value: Any?) -> [String: Any]? { value as? [String: Any] }
        func rows(_ value: Any?) -> [[String: Any]]? { value as? [[String: Any]] }
        func idType(_ value: Any?) -> String {
            guard let value else { return "missing" }
            if let text = value as? String { return "string:\(text.count)" }
            if let number = value as? NSNumber {
                return CFGetTypeID(number) == CFBooleanGetTypeID() ? "boolean" : (number.doubleValue.rounded(.towardZero) == number.doubleValue ? "integer" : "non-integer-number")
            }
            return "unsupported"
        }
        func safeDisplayID(_ value: Any?) -> String? { canonicalSourceID(value) }
        func sourceNumber(_ value: Any?) -> Any {
            guard let value, !(value is NSNull) else { return NSNull() }
            if let number = integer(value) { return number }
            if let text = value as? String, text.count <= 32 { return text }
            return "unsupported"
        }
        let root = (try? JSONSerialization.jsonObject(with: read.normalized)).flatMap(dictionary) ?? [:]
        let rootRows = rows(root["holes"]) ?? []
        let teeCards = rows(root["teeCards"]) ?? []
        let selection = read.selection
        let selectedCourse = selection?.courseIdJSON.flatMap(SoulGolfSourceID.canonicalText(fromJSON:))
        let selectedFront = selection?.frontTeeIdJSON.flatMap(SoulGolfSourceID.canonicalText(fromJSON:))
        let selectedBack = selection?.backTeeIdJSON.flatMap(SoulGolfSourceID.canonicalText(fromJSON:))
        let selectedCurrentTee = selection?.teeIdJSON.flatMap(SoulGolfSourceID.canonicalText(fromJSON:))
        func storedJSONType(_ value: String?) -> String {
            guard let value, let data=value.data(using:.utf8), let decoded=try? JSONSerialization.jsonObject(with:data,options:[.fragmentsAllowed]) else { return "missing-or-invalid" }
            return idType(decoded)
        }
        let frontCards = teeCards.filter { SoulGolfSourceID.canonicalText($0["courseId"]) == courseId && SoulGolfSourceID.canonicalText($0["teeId"]) == selectedFront }
        let backCards = teeCards.filter { SoulGolfSourceID.canonicalText($0["courseId"]) == courseId && SoulGolfSourceID.canonicalText($0["teeId"]) == selectedBack }
        let frontCard = frontCards.count == 1 ? frontCards[0] : nil
        let backCard = backCards.count == 1 ? backCards[0] : nil
        let frontRows = rows(frontCard?["holes"]) ?? []
        let backRows = rows(backCard?["holes"]) ?? []
        func rowSummaries(_ values:[[String:Any]]) -> [[String:Any]] {
            values.enumerated().map { index,row in [
                "rowIndex":index,
                "canonicalHoleNumber":integer(row["canonicalHoleNumber"]) as Any? ?? NSNull(),
                "holeId":canonicalSourceID(row["holeId"]) as Any? ?? NSNull(),
                "holeIdJSONType":idType(row["holeId"]),
                "sourceHoleNumber":sourceNumber(row["sourceHoleNumber"]),
                "sourceAltHoleNumber":sourceNumber(row["sourceAltHoleNumber"])
            ] }
        }
        let frontTeeCandidates=teeCards.filter{SoulGolfSourceID.canonicalText($0["teeId"])==selectedFront}.map{[
            "courseId":SoulGolfSourceID.canonicalText($0["courseId"]) as Any? ?? NSNull(),
            "teeId":SoulGolfSourceID.canonicalText($0["teeId"]) as Any? ?? NSNull(),
            "rowCount":rows($0["holes"])?.count ?? -1
        ] as [String:Any]}
        let backTeeCandidates=teeCards.filter{SoulGolfSourceID.canonicalText($0["teeId"])==selectedBack}.map{[
            "courseId":SoulGolfSourceID.canonicalText($0["courseId"]) as Any? ?? NSNull(),
            "teeId":SoulGolfSourceID.canonicalText($0["teeId"]) as Any? ?? NSNull(),
            "rowCount":rows($0["holes"])?.count ?? -1
        ] as [String:Any]}
        let geometryHoleCount = rootRows.filter { ($0["geometry"] as? [Any])?.isEmpty == false }.count
        let rootIDs = rootRows.map { canonicalSourceID($0["holeId"]) }
        let rootIDCounts = Dictionary(rootIDs.compactMap { $0 }.map { ($0, 1) }, uniquingKeysWith: +)
        var rootRowByID = [String: (index: Int, row: [String: Any])]()
        for (index, row) in rootRows.enumerated() {
            if let id = canonicalSourceID(row["holeId"]), rootIDCounts[id] == 1 { rootRowByID[id] = (index, row) }
        }
        let rootIdentitySetValid = rootRows.count == 18 && rootRowByID.count == 18 && Set(rootIDs.compactMap { $0 }).count == 18
        let frontNumbers = frontRows.compactMap { integer($0["canonicalHoleNumber"]) }
        let backNumbers = backRows.compactMap { integer($0["canonicalHoleNumber"]) }
        let frontNumberCounts = Dictionary(frontNumbers.map { ($0, 1) }, uniquingKeysWith: +)
        let backNumberCounts = Dictionary(backNumbers.map { ($0, 1) }, uniquingKeysWith: +)
        let frontIDsAll = frontRows.compactMap { canonicalSourceID($0["holeId"]) }
        let backIDsAll = backRows.compactMap { canonicalSourceID($0["holeId"]) }
        let frontRowsValid = frontRows.count == 9 && Set(frontNumbers).count == 9 && frontIDsAll.count == 9 && Set(frontIDsAll).count == 9 &&
            (1...9).allSatisfy { frontNumberCounts[Int64($0)] == 1 } && frontIDsAll.allSatisfy { rootRowByID[$0] != nil }
        let backRowsValid = backRows.count == 9 && Set(backNumbers).count == 9 && backIDsAll.count == 9 && Set(backIDsAll).count == 9 &&
            (10...18).allSatisfy { backNumberCounts[Int64($0)] == 1 } && backIDsAll.allSatisfy { rootRowByID[$0] != nil }
        var holeResults = [[String: Any]]()
        for number in 1...18 {
            let frontExpected = number <= 9, backExpected = number >= 10
            let frontMatches = frontRows.filter { integer($0["canonicalHoleNumber"]) == Int64(number) }
            let backMatches = backRows.filter { integer($0["canonicalHoleNumber"]) == Int64(number) }
            let frontIDs = frontMatches.map { canonicalSourceID($0["holeId"]) }
            let backIDs = backMatches.map { canonicalSourceID($0["holeId"]) }
            let selectedID = frontExpected ? frontIDs.first.flatMap { $0 } : backIDs.first.flatMap { $0 }
            let rootMatch = selectedID.flatMap { rootRowByID[$0] }
            let rootRow = rootMatch?.row
            let rootID = rootRow.flatMap { canonicalSourceID($0["holeId"]) }
            let rootNumber = rootRow.flatMap { integer($0["canonicalHoleNumber"]) }
            var mismatches = [String]()
            if frontExpected && frontMatches.count != 1 { mismatches.append(frontMatches.isEmpty ? "front_row_missing_for_canonical_hole" : "front_row_number_ambiguous") }
            if backExpected && backMatches.count != 1 { mismatches.append(backMatches.isEmpty ? "back_row_missing_for_canonical_hole" : "back_row_number_ambiguous") }
            if !frontExpected && !frontMatches.isEmpty { mismatches.append("front_row_outside_expected_nine") }
            if !backExpected && !backMatches.isEmpty { mismatches.append("back_row_outside_expected_nine") }
            if frontExpected && frontIDs.count == 1 && frontIDs[0] == nil { mismatches.append("front_hole_id_missing_or_invalid") }
            if backExpected && backIDs.count == 1 && backIDs[0] == nil { mismatches.append("back_hole_id_missing_or_invalid") }
            if !rootIdentitySetValid { mismatches.append("root_hole_identity_set_invalid") }
            if selectedID != nil && rootRow == nil { mismatches.append("tee_hole_id_not_in_root_collection") }
            let frontSource = frontMatches.first
            let backSource = backMatches.first
            holeResults.append([
                "canonicalHoleNumber": number,
                "rootArrayPosition": rootMatch?.index as Any? ?? NSNull(),
                "rootCanonicalHoleNumber": rootNumber as Any? ?? NSNull(),
                "rootHoleId": rootID as Any? ?? NSNull(),
                "rootHoleIdJSONType": idType(rootRow?["holeId"]),
                "frontAssociationExpected": frontExpected,
                "frontRowCountAtNumber": frontMatches.count,
                "frontHoleIds": frontIDs.map { $0 as Any? ?? NSNull() },
                "frontHoleIdJSONTypes": frontMatches.map { idType($0["holeId"]) },
                "frontSourceHoleNumber": sourceNumber(frontSource?["sourceHoleNumber"]),
                "frontSourceAltHoleNumber": sourceNumber(frontSource?["sourceAltHoleNumber"]),
                "frontMatchesRoot": frontMatches.count == 1 && frontIDs.first.flatMap { $0 }.map { rootRowByID[$0] != nil } == true,
                "backAssociationExpected": backExpected,
                "backRowCountAtNumber": backMatches.count,
                "backHoleIds": backIDs.map { $0 as Any? ?? NSNull() },
                "backHoleIdJSONTypes": backMatches.map { idType($0["holeId"]) },
                "backSourceHoleNumber": sourceNumber(backSource?["sourceHoleNumber"]),
                "backSourceAltHoleNumber": sourceNumber(backSource?["sourceAltHoleNumber"]),
                "backMatchesRoot": backMatches.count == 1 && backIDs.first.flatMap { $0 }.map { rootRowByID[$0] != nil } == true,
                "mismatches": mismatches
            ])
        }
        let joinedIDs = frontIDsAll + backIDsAll
        let pairIDsDisjoint = Set(frontIDsAll).intersection(Set(backIDsAll)).isEmpty
        let joinedAssociationValid = rootIdentitySetValid && frontRowsValid && backRowsValid && pairIDsDisjoint &&
            joinedIDs.count == 18 && Set(joinedIDs).count == 18 && Set(joinedIDs) == Set(rootIDs.compactMap { $0 })
        let associationMatches = joinedAssociationValid && holeResults.allSatisfy { ($0["mismatches"] as? [String])?.isEmpty == true }
        let evidenceHash: (SoulGolfDeviceCourseCache.Signed) -> String = { signed in
            guard let data = Data(base64Encoded: signed.payloadBase64) else { return "unavailable" }
            return Self.sha(data)
        }
        let strictFailure: String
        do { _ = try snapshot(read: read, courseId: courseId, teeId: roundTeeId); strictFailure = "none" }
        catch Failure.selectionDetail(let failure) { strictFailure = failure.rawValue }
        catch Failure.schema { strictFailure = "snapshot_schema" }
        catch Failure.sourceEvidence { strictFailure = "source_evidence" }
        catch Failure.sourceUnitEvidence { strictFailure = "source_unit_evidence" }
        catch Failure.courseFacts { strictFailure = "course_facts" }
        catch Failure.holeIdentity { strictFailure = "hole_identity" }
        catch Failure.selection { strictFailure = "selection" }
        catch Failure.expiry { strictFailure = "expiry" }
        catch Failure.signature { strictFailure = "signature" }
        catch Failure.encoding { strictFailure = "encoding" }
        catch { strictFailure = "other" }
        return [
            "schemaVersion": "soulgolf.owner-cache-structure-diagnostic.v1",
            "readOnly": true,
            "cryptographicCacheReadVerified": true,
            "signedPermissionSHA256": read.permissionSHA256,
            "signedAcquisitionSHA256": evidenceHash(read.signedAcquisition),
            "signedAccessSHA256": read.signedAccessDecision.map(evidenceHash) ?? "unavailable",
            "normalizedCacheSHA256": read.record.normalizedSHA256,
            "cacheFetchedAt": read.record.fetchedAt,
            "cacheExpiresAt": read.record.expiresAt,
            "accessValidUntil": read.accessValidUntil,
            "requestedCourseId": courseId,
            "roundTeeId": roundTeeId,
            "storedCourseId": selectedCourse as Any? ?? NSNull(),
            "storedCourseIdJSONType":storedJSONType(selection?.courseIdJSON),
            "storedCurrentTeeId": selectedCurrentTee as Any? ?? NSNull(),
            "storedCurrentTeeIdJSONType":storedJSONType(selection?.teeIdJSON),
            "selectedFrontTeeId": selectedFront as Any? ?? NSNull(),
            "selectedFrontTeeIdJSONType":storedJSONType(selection?.frontTeeIdJSON),
            "selectedBackTeeId": selectedBack as Any? ?? NSNull(),
            "selectedBackTeeIdJSONType":storedJSONType(selection?.backTeeIdJSON),
            "selectedFrontTeeName": ((frontCard?["teeName"] as? String).map { String($0.prefix(80)) }) as Any? ?? NSNull(),
            "selectedBackTeeName": ((backCard?["teeName"] as? String).map { String($0.prefix(80)) }) as Any? ?? NSNull(),
            "selectedPairIsDistinct": selectedFront != nil && selectedBack != nil && selectedFront != selectedBack,
            "roundTeeMatchesFront": roundTeeId == selectedFront,
            "currentTeeBelongsToPair": selectedCurrentTee == selectedFront || selectedCurrentTee == selectedBack,
            "requestedCourseMatchesStoredSelection": courseId == selectedCourse,
            "frontCardMatches": frontCards.count == 1,
            "backCardMatches": backCards.count == 1,
            "frontTeeCardCandidates":frontTeeCandidates,
            "backTeeCardCandidates":backTeeCandidates,
            "frontCardRowCount": frontRows.count,
            "backCardRowCount": backRows.count,
            "frontCardRows":rowSummaries(frontRows),
            "backCardRows":rowSummaries(backRows),
            "frontCanonicalCoverageValid": frontRowsValid,
            "backCanonicalCoverageValid": backRowsValid,
            "frontHoleIdsUnique": Set(frontIDsAll).count == frontIDsAll.count,
            "backHoleIdsUnique": Set(backIDsAll).count == backIDsAll.count,
            "pairHoleIdsDisjoint": pairIDsDisjoint,
            "rootHoleCount": rootRows.count,
            "rootNumbers": rootRows.map { integer($0["canonicalHoleNumber"]) as Any? ?? NSNull() },
            "rootHoleIds": rootIDs.map { $0 as Any? ?? NSNull() },
            "rootHoleIdJSONTypes": rootRows.map { idType($0["holeId"]) },
            "rootIdentitySetValid": rootIdentitySetValid,
            "associationMatchesRootAtEveryHole": associationMatches,
            "joinedHoleIdCount": joinedIDs.count,
            "joinedHoleIdsUnique": Set(joinedIDs).count == joinedIDs.count,
            "nativeSnapshotValidationFailure": strictFailure,
            "geometryHoleCount": geometryHoleCount,
            "holes": holeResults
        ]
    }
    static func hashString(_ value: Any?) -> Bool { (value as? String)?.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil }
    /// Builds only the exact 18 scorecard facts allowed by the V3 wire format,
    /// from the verified encrypted cache read. Missing/unsupported rows fail shut.
    static func snapshot(read: SoulGolfDeviceCourseCache.Read, courseId: String, teeId: String) throws -> Snapshot {
        guard safeID(courseId), safeID(teeId) else { throw Failure.selectionDetail(.requestedIdentityInvalid) }
        guard read.record.publicId == "2XS4FGGP", read.record.memberScope.count >= 1 else { throw Failure.identity }
        guard read.accessValidUntil > 0 else { throw Failure.expiry }
        guard let signedAccess = read.signedAccessDecision,
              let accessSignerKeyId = read.signedAccessSignerKeyId,
              let accessBytes = Data(base64Encoded: signedAccess.payloadBase64),
              let accessObject = try? object(accessBytes), accessObject["schemaVersion"] as? String == accessSchema,
              accessObject["signerKeyId"] as? String == read.signedAccessSignerKeyId else { throw Failure.sourceEvidence }
        guard let selection = read.selection, let selectedCourse = selection.courseIdJSON else { throw Failure.selectionDetail(.cacheSelectionMissing) }
        guard SoulGolfSourceID.canonicalText(fromJSON: selectedCourse) == courseId else { throw Failure.selectionDetail(.cacheSelectionIdentityMismatch) }
        guard let root = try? JSONSerialization.jsonObject(with: read.normalized) as? [String: Any],
              root["schemaVersion"] as? String == "soulgolf.complete-course-normalized.v1",
              root["publicId"] as? String == "2XS4FGGP" else { throw Failure.schema }
        guard let storedUnit = (root["scorecardUnit"] as? [String: Any])?["unit"] as? String else { throw Failure.schema }
        guard let teeCards = root["teeCards"] as? [[String: Any]], !teeCards.isEmpty, teeCards.count <= 6_400 else { throw Failure.selectionDetail(.teeCardTableInvalid) }
        let rows: [[String: Any]]
        var selectedTeeIDs = [String]()
        var unitReviewColor: String?, unitReviewDistance: Double?, unitReviewProvider: String?, unitReviewUnit: String?
        if selection.frontTeeIdJSON != nil || selection.backTeeIdJSON != nil {
            guard let frontJSON = selection.frontTeeIdJSON, let backJSON = selection.backTeeIdJSON,
                  let frontId = SoulGolfSourceID.canonicalText(fromJSON: frontJSON),
                  let backId = SoulGolfSourceID.canonicalText(fromJSON: backJSON) else { throw Failure.selectionDetail(.teePairIncomplete) }
            selectedTeeIDs = [frontId, backId]
            let frontCard: [String: Any], backCard: [String: Any]
            switch selectedCard(courseId: courseId, teeId: frontId, teeCards: teeCards) {
            case .failure(let failure): throw Failure.selectionDetail(failure)
            case .success(let value): frontCard = value
            }
            switch selectedCard(courseId: courseId, teeId: backId, teeCards: teeCards) {
            case .failure(let failure): throw Failure.selectionDetail(failure)
            case .success(let value): backCard = value
            }
            unitReviewColor = frontCard["teeColorType"] as? String
            if let frontFact = frontCard["publishedDistance"] as? [String: Any],
               let backFact = backCard["publishedDistance"] as? [String: Any],
               let frontDistance = frontFact["value"] as? NSNumber, CFGetTypeID(frontDistance) != CFBooleanGetTypeID(),
               let backDistance = backFact["value"] as? NSNumber, CFGetTypeID(backDistance) != CFBooleanGetTypeID(),
               let frontProvider = frontFact["providedBy"] as? String, let backProvider = backFact["providedBy"] as? String,
               let frontUnit = frontFact["unit"] as? String, let backUnit = backFact["unit"] as? String,
               frontDistance.doubleValue.isFinite, backDistance.doubleValue.isFinite,
               frontDistance.doubleValue > 0, backDistance.doubleValue > 0,
               frontProvider == backProvider, frontUnit == backUnit {
                unitReviewDistance = frontDistance.doubleValue + backDistance.doubleValue
                unitReviewProvider = frontProvider
                unitReviewUnit = frontUnit
            }
            switch pairedNineRows(courseId: courseId, roundTeeId: teeId, selection: selection, teeCards: teeCards, root: root) {
            case .failure(let failure): throw Failure.selectionDetail(failure)
            case .success(let value): rows = value
            }
        } else {
            guard let selectedTee = selection.teeIdJSON else { throw Failure.selectionDetail(.cacheSelectionMissing) }
            guard SoulGolfSourceID.canonicalText(fromJSON: selectedTee) == teeId else { throw Failure.selectionDetail(.cacheSelectionIdentityMismatch) }
            selectedTeeIDs = [teeId]
            let card: [String: Any]
            switch selectedCard(courseId: courseId, teeId: teeId, teeCards: teeCards) {
            case .failure(let failure): throw Failure.selectionDetail(failure)
            case .success(let value): card = value
            }
            unitReviewColor = card["teeColorType"] as? String
            if let fact = card["publishedDistance"] as? [String: Any],
               let distance = fact["value"] as? NSNumber, CFGetTypeID(distance) != CFBooleanGetTypeID(),
               distance.doubleValue.isFinite, distance.doubleValue > 0 {
                unitReviewDistance = distance.doubleValue
                unitReviewProvider = fact["providedBy"] as? String
                unitReviewUnit = fact["unit"] as? String
            }
            guard let cardRows = card["holes"] as? [[String: Any]], cardRows.count == 18 else { throw Failure.selectionDetail(.teeCardHoleCountInvalid) }
            rows = cardRows
        }
        let unitSource: String
        if ["yards", "meters"].contains(storedUnit) {
            unitSource = storedUnit
        } else if storedUnit == "provider-unconfirmed" {
            guard let cardDistance = unitReviewDistance, cardDistance.isFinite,
                  let cardProvider = unitReviewProvider, let cardUnit = unitReviewUnit else { throw Failure.sourceUnitEvidence }
            var reviewHoles = [SoulGolfStonyYardReview.Hole]()
            for row in rows {
                guard let holeID = canonicalSourceID(row["holeId"]),
                      let facts = row["facts"] as? [String: Any],
                      let parFact = facts["par"] as? [String: Any],
                      let parProvider = parFact["providedBy"] as? String,
                      let par = integer(parFact["value"]),
                      let distanceFact = facts["publishedDistance"] as? [String: Any],
                      let distanceProvider = distanceFact["providedBy"] as? String,
                      let distanceUnit = distanceFact["unit"] as? String,
                      let distance = distanceFact["value"] as? NSNumber,
                      CFGetTypeID(distance) != CFBooleanGetTypeID(), distance.doubleValue.isFinite else { throw Failure.sourceUnitEvidence }
                reviewHoles.append(.init(number: integer(row["canonicalHoleNumber"]) ?? -1, id: holeID, par: par,
                    parProvider: parProvider, distance: distance.doubleValue, distanceProvider: distanceProvider, distanceUnit: distanceUnit))
            }
            guard let reviewed = SoulGolfStonyYardReview.reviewedUnit(publicId: read.record.publicId, fetchedAt: read.record.fetchedAt,
                storedUnit: storedUnit, teeColor: unitReviewColor, teeDistance: cardDistance,
                teeDistanceProvider: cardProvider, teeDistanceUnit: cardUnit, holes: reviewHoles) else { throw Failure.sourceUnitEvidence }
            unitSource = reviewed
        } else {
            throw Failure.schema
        }
        var holes = [[String: Any]](), seenIDs = Set<String>()
        for (index, row) in rows.enumerated() {
            guard row["canonicalHoleNumber"] as? Int == index + 1,
                  let holeId = canonicalSourceID(row["holeId"]), seenIDs.insert(holeId).inserted else { throw Failure.holeIdentity }
            guard let facts = row["facts"] as? [String: Any],
                  let parFact = facts["par"] as? [String: Any], (["STRACKA_GI", "STRACKA"].contains(parFact["providedBy"] as? String ?? "")),
                  let par = integer(parFact["value"]), (3...6).contains(par),
                  let distanceFact = facts["publishedDistance"] as? [String: Any], (["STRACKA_GI", "STRACKA"].contains(distanceFact["providedBy"] as? String ?? "")),
                  let sourceUnit = distanceFact["unit"] as? String, sourceUnit == storedUnit,
                  let distanceNumber = distanceFact["value"] as? NSNumber, CFGetTypeID(distanceNumber) != CFBooleanGetTypeID(),
                  distanceNumber.doubleValue.isFinite, distanceNumber.doubleValue > 0, distanceNumber.doubleValue <= 1_000 else { throw Failure.courseFacts }
            let distance = distanceNumber.doubleValue
            let milli = (distance * 1_000).rounded()
            guard milli > 0, milli <= 1_000_000, Double(milli) / 1_000 == distance else { throw Failure.courseFacts }
            holes.append(["id": holeId, "number": index + 1, "par": Int(par), "scorecardDistance": distance,
                          "distanceUnit": unitSource == "yards" ? "yd" : "m"])
        }
        let digest = try snapshotDigest(holes)
        let permission = read.signedPermission
        let acquisition = read.signedAcquisition
        guard let permissionBytes = Data(base64Encoded: permission.payloadBase64),
              let acquisitionBytes = Data(base64Encoded: acquisition.payloadBase64),
              permissionBytes.count <= 6_144, acquisitionBytes.count <= 6_144,
              let v2 = try? JSONDecoder().decode(SoulGolfDeviceCourseCache.CloudDecision.self, from: accessBytes) else { throw Failure.sourceEvidence }
        let selectedTeeNames = selectedTeeIDs.compactMap { selectedId -> String? in
            guard case .success(let card) = selectedCard(courseId: courseId, teeId: selectedId, teeCards: teeCards),
                  let name = card["teeName"] as? String, !name.isEmpty, name.utf8.count <= 80 else { return nil }
            return name
        }
        let geometryHoleCount = (root["holes"] as? [[String: Any]] ?? []).filter { row in
            guard let geometry = row["geometry"] as? [Any] else { return false }
            return !geometry.isEmpty
        }.count
        let displayName = root["name"] as? String
        return Snapshot(courseData: ["courseId": courseId, "teeId": teeId, "holes": holes, "holesSnapshotSHA256": digest],
            digest: digest, courseDisplayName: displayName, selectedTeeIDs: selectedTeeIDs,
            selectedTeeNames: selectedTeeNames, geometryHoleCount: geometryHoleCount,
            permissionSHA256: sha(permissionBytes), acquisitionSHA256: sha(acquisitionBytes),
            normalizedSHA256: read.record.normalizedSHA256, fetchedAt: read.record.fetchedAt,
            expiresAt: read.record.expiresAt, accessValidUntil: read.accessValidUntil,
            providerUpdateSequence: read.record.providerUpdateSequence, providerUpdateRevision: v2.providerStatusRevision,
            entitlementRevision: v2.memberEntitlementRevision, sourceAccessSHA256: sha(accessBytes),
            sourceAccessSignerKeyId: accessSignerKeyId)
    }
    static func snapshotDigest(_ holes: [[String: Any]]) throws -> String {
        guard holes.count == 18 else { throw Failure.holeIdentity }
        var seen = Set<String>(), rows = ""
        for index in 0..<18 {
            let hole = holes[index]
            guard exact(hole, Set(["id", "number", "par", "scorecardDistance", "distanceUnit"])),
                  let id = canonicalSourceID(hole["id"]), seen.insert(id).inserted,
                  integer(hole["number"]) == Int64(index + 1), let par = integer(hole["par"]), (3...6).contains(par),
                  let distance = hole["scorecardDistance"] as? NSNumber, CFGetTypeID(distance) != CFBooleanGetTypeID(),
                  distance.doubleValue.isFinite, distance.doubleValue > 0, distance.doubleValue <= 1_000,
                  let milli = integer(NSNumber(value: distance.doubleValue * 1_000)), Double(milli) / 1_000 == distance.doubleValue,
                  let unit = hole["distanceUnit"] as? String, ["yd", "m"].contains(unit) else { throw Failure.courseFacts }
            // Keep the already-reviewed round18 canonical order: number, then
            // typed/canonical ID, then scorecard facts. Watch recomputes this.
            rows += "\(index + 1)\tS\(id.utf8.count):\(id)\t\(par)\t\(milli)\t\(unit)\n"
        }
        return sha(Data("soulgolf.scorecard-watch.v2.round18.snapshot.v1\n\(rows)".utf8))
    }

    static func verifyChallenge(_ signed: [String: Any], ca: SecCertificate, snapshot: Snapshot, identity: Identity,
                                roundRevision: Int64, now: Int64) throws -> (payload: [String: Any], bytes: Data) {
        let bytes = try signedPayload(signed, ca: ca, maximum: 8_192), payload = try object(bytes, maximum: 8_192)
        guard exact(payload, challengeKeys), payload["schemaVersion"] as? String == challengeSchema,
              payload["memberScope"] as? String == identity.memberScope,
              payload["phoneInstallationScope"] as? String == identity.installationScope,
              payload["phoneCertificateSHA256"] as? String == identity.phoneCertificateSHA256,
              payload["watchInstallationScope"] as? String == identity.watchInstallationScope,
              payload["pairingBindingSHA256"] as? String == identity.pairingBindingSHA256,
              payload["roundId"] as? String == identity.roundId, integer(payload["roundRevision"]) == roundRevision,
              payload["courseId"] as? String == identity.courseId, payload["teeId"] as? String == identity.teeId,
              payload["holesSnapshotSHA256"] as? String == snapshot.digest,
              payload["sourcePermissionSHA256"] as? String == snapshot.permissionSHA256,
              payload["sourceAcquisitionSHA256"] as? String == snapshot.acquisitionSHA256,
              payload["sourceNormalizedSHA256"] as? String == snapshot.normalizedSHA256,
              integer(payload["sourceFetchedAt"]) == snapshot.fetchedAt,
              integer(payload["sourceExpiresAt"]) == snapshot.expiresAt,
              integer(payload["sourceAccessValidUntil"]) == snapshot.accessValidUntil,
              payload["providerId"] as? String == "STRACKA_GI",
              payload["sourceAccessSchemaVersion"] as? String == accessSchema,
              payload["sourceAccessSHA256"] as? String == snapshot.sourceAccessSHA256,
              payload["sourceAccessSignerKeyId"] as? String == snapshot.sourceAccessSignerKeyId,
              integer(payload["providerUpdateRevision"]) == snapshot.providerUpdateRevision,
              integer(payload["entitlementRevision"]) == snapshot.entitlementRevision,
              let challengeId = payload["challengeId"] as? String, challengeId.range(of: "^[A-Za-z0-9_-]{24}$", options: .regularExpression) != nil,
              let nonceText = payload["nonceBase64"] as? String, let nonce = Data(base64Encoded: nonceText), nonce.count == 32, nonce.base64EncodedString() == nonceText,
              let issued = integer(payload["issuedAt"]), let expires = integer(payload["expiresAt"]), issued <= now + 5_000,
              issued <= now, now < expires, expires > issued, expires - issued <= 60_000,
              expires <= snapshot.expiresAt, expires <= snapshot.accessValidUntil else { throw Failure.identity }
        for key in ["pairGeneration", "pairRevision", "sequence", "roundValidUntil", "pairValidUntil", "entitlementAccessUntil"] {
            guard integer(payload[key]) != nil else { throw Failure.schema }
        }
        return (payload, bytes)
    }

    static func proof(challenge: [String: Any], challengeBytes: Data, identity: Identity, snapshot: Snapshot,
                      roundRevision: Int64, signingKey: SecKey, now: Int64) throws -> [String: Any] {
        guard let nonceText = challenge["nonceBase64"] as? String, let nonce = Data(base64Encoded: nonceText), nonce.count == 32,
              let challengeId = challenge["challengeId"] as? String,
              let sequence = integer(challenge["sequence"]), sequence > 0,
              let expires = integer(challenge["expiresAt"]), expires > now,
              let pairGeneration = integer(challenge["pairGeneration"]), pairGeneration > 0,
              let pairRevision = integer(challenge["pairRevision"]), pairRevision > 0,
              let pairUntil = integer(challenge["pairValidUntil"]), let roundUntil = integer(challenge["roundValidUntil"]),
              let entitlementUntil = integer(challenge["entitlementAccessUntil"]) else { throw Failure.schema }
        var value: [String: Any] = [
            "schemaVersion": proofSchema, "canonicalization": "sorted-keys-utf8-v1", "purpose": "soulgolf.scorecard-watch.authorization.v3",
            "challengeId": challengeId, "challengeNonceSHA256": sha(nonce), "challengePayloadSHA256": sha(challengeBytes),
            "memberScope": identity.memberScope, "phoneInstallationScope": identity.installationScope,
            "phoneCertificateSHA256": identity.phoneCertificateSHA256, "watchInstallationScope": identity.watchInstallationScope,
            "pairingBindingSHA256": identity.pairingBindingSHA256, "pairGeneration": pairGeneration, "pairRevision": pairRevision,
            "roundId": identity.roundId, "roundRevision": roundRevision, "sequence": sequence,
            "courseId": identity.courseId, "teeId": identity.teeId, "holeCount": 18, "holesSnapshotSHA256": snapshot.digest,
            "sourcePermissionSHA256": snapshot.permissionSHA256, "sourceAcquisitionSHA256": snapshot.acquisitionSHA256,
            "sourceNormalizedSHA256": snapshot.normalizedSHA256, "sourceFetchedAt": snapshot.fetchedAt,
            "sourceExpiresAt": snapshot.expiresAt, "sourceAccessValidUntil": snapshot.accessValidUntil,
            "sourceAccessSchemaVersion": accessSchema, "sourceAccessSHA256": snapshot.sourceAccessSHA256,
            "sourceAccessSignerKeyId": snapshot.sourceAccessSignerKeyId, "providerId": "STRACKA_GI",
            "entitlementRevision": snapshot.entitlementRevision, "providerUpdateRevision": snapshot.providerUpdateRevision,
            "pairValidUntil": pairUntil, "roundValidUntil": roundUntil, "entitlementAccessUntil": entitlementUntil,
            "issuedAt": now, "expiresAt": expires, "watchPersistence": false,
            "serverCourseDataPersistence": false, "providerRequests": 0, "paidRequestsAuthorized": 0,
        ]
        guard exact(value, proofKeys), let bytes = try? sortedJSON(value), bytes.count <= 8_192,
              let signature = SecKeyCreateSignature(signingKey, .ecdsaSignatureMessageX962SHA256, bytes as CFData, nil) as Data?,
              !signature.isEmpty, signature.count <= 512 else { throw Failure.signature }
        return ["algorithm": "ECDSA-SHA256", "payloadBase64": bytes.base64EncodedString(), "signatureBase64": signature.base64EncodedString()]
    }

    static func verifyPhoneProof(_ envelope: [String: Any], certificateDER: Data, challenge: [String: Any],
                                 challengeBytes: Data, identity: Identity, snapshot: Snapshot,
                                 roundRevision: Int64, now: Int64) throws -> [String: Any] {
        guard exact(envelope, Set(["algorithm", "payloadBase64", "signatureBase64"])),
              envelope["algorithm"] as? String == "ECDSA-SHA256",
              let text = envelope["payloadBase64"] as? String, let bytes = Data(base64Encoded: text),
              bytes.count <= 8_192, bytes.base64EncodedString() == text,
              let signatureText = envelope["signatureBase64"] as? String, let signature = Data(base64Encoded: signatureText),
              signature.count <= 512, signature.base64EncodedString() == signatureText,
              let payload = try? object(bytes, maximum: 8_192), exact(payload, proofKeys),
              payload["schemaVersion"] as? String == proofSchema,
              payload["canonicalization"] as? String == "sorted-keys-utf8-v1",
              payload["purpose"] as? String == authorizationSchema,
              let canonical = try? sortedJSON(payload), canonical == bytes,
              let certificate = SecCertificateCreateWithData(nil, certificateDER as CFData),
              let key = SecCertificateCopyKey(certificate),
              SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, bytes as CFData, signature as CFData, nil),
              let nonceText = challenge["nonceBase64"] as? String, let nonce = Data(base64Encoded: nonceText),
              let challengeId = challenge["challengeId"] as? String,
              let sequence = integer(challenge["sequence"]), let pairGeneration = integer(challenge["pairGeneration"]),
              let pairRevision = integer(challenge["pairRevision"]), let pairUntil = integer(challenge["pairValidUntil"]),
              let roundUntil = integer(challenge["roundValidUntil"]), let entitlementUntil = integer(challenge["entitlementAccessUntil"]),
              let expires = integer(challenge["expiresAt"]) else { throw Failure.signature }
        let expected: [String: Any] = [
            "schemaVersion": proofSchema, "canonicalization": "sorted-keys-utf8-v1", "purpose": authorizationSchema,
            "challengeId": challengeId, "challengeNonceSHA256": sha(nonce), "challengePayloadSHA256": sha(challengeBytes),
            "memberScope": identity.memberScope, "phoneInstallationScope": identity.installationScope,
            "phoneCertificateSHA256": identity.phoneCertificateSHA256, "watchInstallationScope": identity.watchInstallationScope,
            "pairingBindingSHA256": identity.pairingBindingSHA256, "pairGeneration": pairGeneration, "pairRevision": pairRevision,
            "roundId": identity.roundId, "roundRevision": roundRevision, "sequence": sequence,
            "courseId": identity.courseId, "teeId": identity.teeId, "holeCount": 18, "holesSnapshotSHA256": snapshot.digest,
            "sourcePermissionSHA256": snapshot.permissionSHA256, "sourceAcquisitionSHA256": snapshot.acquisitionSHA256,
            "sourceNormalizedSHA256": snapshot.normalizedSHA256, "sourceFetchedAt": snapshot.fetchedAt,
            "sourceExpiresAt": snapshot.expiresAt, "sourceAccessValidUntil": snapshot.accessValidUntil,
            "sourceAccessSchemaVersion": accessSchema, "sourceAccessSHA256": snapshot.sourceAccessSHA256,
            "sourceAccessSignerKeyId": snapshot.sourceAccessSignerKeyId, "providerId": "STRACKA_GI",
            "entitlementRevision": snapshot.entitlementRevision, "providerUpdateRevision": snapshot.providerUpdateRevision,
            "pairValidUntil": pairUntil, "roundValidUntil": roundUntil, "entitlementAccessUntil": entitlementUntil,
            "watchPersistence": false, "serverCourseDataPersistence": false,
            "providerRequests": 0, "paidRequestsAuthorized": 0,
        ]
        guard Set(expected.keys).isSubset(of: Set(payload.keys)), expected.allSatisfy({ sameJSON(payload[$0.key], $0.value) }),
              integer(payload["issuedAt"]).map({ $0 <= now && $0 >= (integer(challenge["issuedAt"]) ?? Int64.max) }) == true,
              integer(payload["expiresAt"]) == expires, expires > now else { throw Failure.identity }
        return payload
    }

    static func verifyAuthorization(_ signed: [String: Any], context: [String: Any], ca: SecCertificate,
                                    identity: Identity, snapshot: Snapshot, roundRevision: Int64, now: Int64) throws -> [String: Any] {
        let bytes = try signedPayload(signed, ca: ca, maximum: 32_768), payload = try object(bytes, maximum: 32_768)
        guard exact(payload, authorizationKeys), payload["schemaVersion"] as? String == authorizationSchema,
              exact(context, contextKeys),
              payload["memberScope"] as? String == identity.memberScope,
              payload["phoneInstallationScope"] as? String == identity.installationScope,
              payload["phoneCertificateSHA256"] as? String == identity.phoneCertificateSHA256,
              payload["watchInstallationScope"] as? String == identity.watchInstallationScope,
              payload["pairingBindingSHA256"] as? String == identity.pairingBindingSHA256,
              payload["roundId"] as? String == identity.roundId, integer(payload["roundRevision"]) == roundRevision,
              payload["courseId"] as? String == identity.courseId, payload["teeId"] as? String == identity.teeId,
              integer(payload["holeCount"]) == 18, payload["holesSnapshotSHA256"] as? String == snapshot.digest,
              payload["sourcePermissionSHA256"] as? String == snapshot.permissionSHA256,
              payload["sourceAcquisitionSHA256"] as? String == snapshot.acquisitionSHA256,
              payload["sourceNormalizedSHA256"] as? String == snapshot.normalizedSHA256,
              integer(payload["sourceFetchedAt"]) == snapshot.fetchedAt,
              integer(payload["sourceExpiresAt"]) == snapshot.expiresAt,
              integer(payload["sourceAccessValidUntil"]) == snapshot.accessValidUntil,
              payload["sourceAccessSchemaVersion"] as? String == accessSchema,
              payload["sourceAccessSHA256"] as? String == snapshot.sourceAccessSHA256,
              payload["sourceAccessSignerKeyId"] as? String == snapshot.sourceAccessSignerKeyId,
              payload["providerId"] as? String == "STRACKA_GI",
              integer(payload["entitlementRevision"]) == snapshot.entitlementRevision,
              integer(payload["providerUpdateRevision"]) == snapshot.providerUpdateRevision,
              payload["dataTransferMode"] as? String == "paired-phone-direct-volatile",
              payload["watchPersistence"] as? Bool == false, payload["serverCourseDataPersistence"] as? Bool == false,
              integer(payload["providerRequests"]) == 0, integer(payload["paidRequestsAuthorized"]) == 0,
              let issued = integer(payload["issuedAt"]), issued <= now + 5_000,
              let expires = integer(payload["expiresAt"]), expires > now,
              expires == ["sourceExpiresAt", "sourceAccessValidUntil", "pairValidUntil", "roundValidUntil", "entitlementAccessUntil"].compactMap({ integer(payload[$0]) }).min(),
              let sequence = integer(payload["sequence"]), sequence > 0 else { throw Failure.identity }
        for key in contextKeys where !sameJSON(payload[key], context[key]) { throw Failure.identity }
        return payload
    }

    /// Revalidates the phone signature immediately before transport. The issuer
    /// has already verified the fresh challenge and atomic consume; here the
    /// Watch must still be able to prove the phone certificate signed the same
    /// bound scorecard facts as the issuer token.
    static func verifyTransportProof(_ envelope: [String: Any], certificateDER: Data,
                                     authorization: [String: Any], identity: Identity,
                                     snapshot: Snapshot, now: Int64) throws {
        guard exact(envelope, Set(["algorithm", "payloadBase64", "signatureBase64"])),
              envelope["algorithm"] as? String == "ECDSA-SHA256",
              let text = envelope["payloadBase64"] as? String, let bytes = Data(base64Encoded: text),
              bytes.count <= 8_192, bytes.base64EncodedString() == text,
              let signatureText = envelope["signatureBase64"] as? String, let signature = Data(base64Encoded: signatureText),
              signature.count <= 512, signature.base64EncodedString() == signatureText,
              let payload = try? object(bytes, maximum: 8_192), exact(payload, proofKeys),
              payload["schemaVersion"] as? String == proofSchema,
              payload["canonicalization"] as? String == "sorted-keys-utf8-v1",
              payload["purpose"] as? String == authorizationSchema,
              let canonical = try? sortedJSON(payload), canonical == bytes,
              let certificate = SecCertificateCreateWithData(nil, certificateDER as CFData),
              let key = SecCertificateCopyKey(certificate),
              SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, bytes as CFData, signature as CFData, nil) else {
            throw Failure.signature
        }
        for key in ["memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope",
                    "pairingBindingSHA256", "pairGeneration", "pairRevision", "roundId", "roundRevision", "sequence",
                    "courseId", "teeId", "holeCount", "holesSnapshotSHA256", "sourcePermissionSHA256",
                    "sourceAcquisitionSHA256", "sourceNormalizedSHA256", "sourceFetchedAt", "sourceExpiresAt",
                    "sourceAccessValidUntil", "providerId", "sourceAccessSchemaVersion", "sourceAccessSHA256",
                    "sourceAccessSignerKeyId", "entitlementRevision", "providerUpdateRevision", "pairValidUntil",
                    "roundValidUntil", "entitlementAccessUntil", "expiresAt"] {
            guard sameJSON(payload[key], authorization[key]) else { throw Failure.identity }
        }
        guard payload["memberScope"] as? String == identity.memberScope,
              payload["phoneInstallationScope"] as? String == identity.installationScope,
              payload["phoneCertificateSHA256"] as? String == identity.phoneCertificateSHA256,
              payload["watchInstallationScope"] as? String == identity.watchInstallationScope,
              payload["pairingBindingSHA256"] as? String == identity.pairingBindingSHA256,
              payload["roundId"] as? String == identity.roundId,
              payload["courseId"] as? String == identity.courseId,
              payload["teeId"] as? String == identity.teeId,
              integer(payload["roundRevision"]) == identity.roundRevision,
              payload["holesSnapshotSHA256"] as? String == snapshot.digest,
              integer(payload["holeCount"]) == 18,
              integer(payload["issuedAt"]).map({ $0 <= now }) == true,
              integer(payload["expiresAt"]).map({ $0 > now }) == true,
              payload["watchPersistence"] as? Bool == false,
              payload["serverCourseDataPersistence"] as? Bool == false,
              integer(payload["providerRequests"]) == 0,
              integer(payload["paidRequestsAuthorized"]) == 0 else { throw Failure.identity }
    }
    private static func sameJSON(_ left: Any?, _ right: Any?) -> Bool {
        guard let left, let right, let a = try? JSONSerialization.data(withJSONObject: [left], options: [.sortedKeys]),
              let b = try? JSONSerialization.data(withJSONObject: [right], options: [.sortedKeys]) else { return false }
        return a == b
    }
}

/// Ephemeral bearer-authenticated client for the stable Development V3 service.
/// TLS uses system PKI and hostname validation; issuer envelopes are still
/// verified separately against the enrolled Development CA. No redirects,
/// cookies, response cache, retries, or logging. Course rows never enter this
/// transport.
final class SoulGolfDirectCacheWatchV3Transport: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    enum Failure: Error { case closed, serviceUnavailable, authenticationRequired, sourceExpired, sourceRejected }
    private let lock = NSRecursiveLock()
    private let origin: URL
    private let path: String
    private var session: URLSession?
    private var task: URLSessionDataTask?
    private var body = Data()
    private var responseStatus = 0
    private var peerVerified = false
    private var completion: ((Result<[String: Any], Error>) -> Void)?

    init(origin: URL, path: String = "/session5/scorecard-watch-direct-v3") throws {
        guard origin.absoluteString == "https://golf-dev.soulanova.com",
              origin.scheme == "https", origin.host == "golf-dev.soulanova.com", origin.port == nil,
              origin.user == nil, origin.password == nil, origin.query == nil, origin.fragment == nil,
              origin.path.isEmpty || origin.path == "/",
              [Self.routePath, Self.renewalPath].contains(path) else {
            SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_preflight_rejected",code:"endpoint_configuration_invalid",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization")
            throw Failure.closed
        }
        self.origin = origin; self.path = path
        super.init()
    }

    func post(action: String, payload: [String: Any], accessToken: String,
              finish: @escaping (Result<[String: Any], Error>) -> Void) {
        lock.lock(); defer { lock.unlock() }
        let route = path == Self.renewalPath ? "profile_renewal" : "watch_authorization"
        guard completion == nil, ["challenge", "authorize", "renew"].contains(action),
              accessToken.utf8.count <= 16_384, !accessToken.isEmpty,
              !accessToken.contains("\r"), !accessToken.contains("\n"),
              var components = URLComponents(url: origin, resolvingAgainstBaseURL: false) else { SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_preflight_rejected",code:"request_configuration_invalid",route:route);finish(.failure(Failure.closed)); return }
        components.path = path
        guard let url = components.url,
              let bytes = try? SoulGolfDirectCacheWatchV3.sortedJSON(payload), bytes.count <= 65_536 else { SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_preflight_rejected",code:"request_encoding_invalid",route:route);finish(.failure(Failure.closed)); return }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil; configuration.httpCookieStorage = nil; configuration.urlCredentialStorage = nil
        configuration.httpShouldSetCookies = false; configuration.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        configuration.timeoutIntervalForRequest = 20; configuration.timeoutIntervalForResource = 20
        let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
        self.session = session; self.completion = finish; body.removeAll(keepingCapacity: false); peerVerified = false; responseStatus = 0
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 20)
        request.httpMethod = "POST"; request.httpBody = bytes
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer " + accessToken, forHTTPHeaderField: "Authorization")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_request_created",code:action,route:route)
        let task = session.dataTask(with: request); self.task = task; task.resume()
        SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_request_sent",code:action,route:route)
    }

    private static let routePath = "/session5/scorecard-watch-direct-v3"
    private static let renewalPath = "/device/profile-renewal-v3"
    private func finish(_ result: Result<[String: Any], Error>) {
        let callback = completion; completion = nil; task = nil
        session?.finishTasksAndInvalidate(); session = nil; body.removeAll(keepingCapacity: false)
        callback?(result)
    }
    func cancelSilently() {
        lock.lock(); defer { lock.unlock() }
        completion = nil
        task?.cancel(); task = nil
        session?.invalidateAndCancel(); session = nil
        body.removeAll(keepingCapacity: false)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        lock.lock(); defer { lock.unlock() }
        guard session === self.session, challenge.protectionSpace.host == origin.host else { completionHandler(.cancelAuthenticationChallenge, nil); return }
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let trust = challenge.protectionSpace.serverTrust else {
            SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_tls_rejected",code:"server_trust_unavailable",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization")
            completionHandler(.cancelAuthenticationChallenge, nil); return
        }
        SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, origin.host! as CFString))
        guard SecTrustEvaluateWithError(trust, nil) else {
            SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_tls_rejected",code:"system_pki_validation_failed",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization")
            completionHandler(.cancelAuthenticationChallenge, nil); return
        }
        peerVerified = true
        completionHandler(.performDefaultHandling, nil)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        lock.lock(); defer { lock.unlock() }
        guard session === self.session, peerVerified, let http = response as? HTTPURLResponse,
              [200, 401, 403, 423].contains(http.statusCode), http.mimeType == "application/json",
              http.expectedContentLength <= 65_536,
              let cacheControl = http.value(forHTTPHeaderField: "Cache-Control")?.lowercased(),
              cacheControl.contains("no-store") else {
            SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_http_rejected",code:"response_policy_rejected",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:(response as? HTTPURLResponse)?.statusCode)
            completionHandler(.cancel); finish(.failure(Failure.closed)); return
        }
        responseStatus=http.statusCode
        SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_http_response",code:"response_received",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:http.statusCode)
        if http.statusCode==200 && (!cacheControl.contains("private") || !cacheControl.contains("max-age=0")) {
            SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_http_rejected",code:"success_cache_policy_rejected",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:http.statusCode)
            completionHandler(.cancel); finish(.failure(Failure.closed)); return
        }
        completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock(); defer { lock.unlock() }
        guard session === self.session, body.count + data.count <= 65_536 else { dataTask.cancel(); finish(.failure(Failure.closed)); return }
        body.append(data)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock(); defer { lock.unlock() }
        guard session === self.session, completion != nil else { return }
        do {
            if let error {
                let ns=error as NSError
                let code:String
                if ns.domain==NSURLErrorDomain,URLError.Code(rawValue:ns.code) == .timedOut {code="timeout"}
                else if ns.domain==NSURLErrorDomain,URLError.Code(rawValue:ns.code) == .cancelled {code="cancelled"}
                else if ns.domain==NSURLErrorDomain {code="connection_or_dns"}
                else {code="transport_error"}
                SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_transport_failed",code:code,route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:responseStatus == 0 ? nil:responseStatus)
                throw Failure.closed
            }
            guard peerVerified, let object = try? JSONSerialization.jsonObject(with: body) as? [String: Any] else {SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_response_contract_rejected",code:"response_unverified_or_invalid_json",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:responseStatus == 0 ? nil:responseStatus);throw Failure.closed}
            if responseStatus != 200 {
                SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_http_rejected",code:"gateway_rejected_request",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:responseStatus)
                switch object["error"] as? String ?? "" {
                case "PROFILE_RENEWAL_UNAVAILABLE", "WATCH_DIRECT_V3_UNAVAILABLE": throw Failure.serviceUnavailable
                case "AUTH_REQUIRED", "AUTH_INVALID": throw Failure.authenticationRequired
                case "PROFILE_RENEWAL_EXPIRED", "PROFILE_RENEWAL_SOURCE_EXPIRY_INVALID": throw Failure.sourceExpired
                case "PROFILE_RENEWAL_SOURCE_INVALID", "PROFILE_RENEWAL_SOURCE_ENVELOPE_INVALID": throw Failure.sourceRejected
                default: throw Failure.closed
                }
            }
            guard object["providerRequests"] as? Int == 0, object["paidRequestsAuthorized"] as? Int == 0 else {SoulGolfDirectCacheWatchV3Diagnostics.record(stage:"native_response_contract_rejected",code:"response_budget_fields_invalid",route:path == Self.renewalPath ? "profile_renewal" : "watch_authorization",httpStatus:responseStatus);throw Failure.closed}
            finish(.success(object))
        } catch { finish(.failure(error)) }
    }
}
