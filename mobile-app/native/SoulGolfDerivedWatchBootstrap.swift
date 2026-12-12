import Foundation
import CoreFoundation
import Security

// Code-only, no storage/network/provider calls. Inputs named LocalRequest/ProtectedState
// MUST come from genuine Watch native state; never decode them from the incoming bundle.
enum SoulGolfDerivedWatchBootstrap {
    typealias Core = SoulGolfDerivedWatchPermission
    private static let safe: Int64 = 9_007_199_254_740_991
    struct LocalRequest {
        let watchInstallationScope, receiverNativeIntegrationCommit, challengeSHA256: String
        let roundId, publicId: String
        let holeNumber, challengeIssuedAt, now: Int64
        let currentPairActive, challengeConsumed: Bool
        let expectedMemberScope, expectedPhoneInstallationScope, expectedPhonePublicKeySHA256: String?
        let expectedPairingIDSHA256, expectedSenderNativeIntegrationCommit, expectedSourceNormalizedSHA256: String?
        let expectedSelection: Core.Selection?
    }
    // Persist per member/current pair/course; minimumSequence is scoped to the selected
    // permission/round/hole, not the separate user-owned round-event log's sequence.
    struct ProtectedState {
        var lastTrustedTime: Int64 = 0
        var minimumSequence: Int64 = 0
        var minimumProviderUpdateSequence: Int64 = 0
        var minimumEntitlementSequence: Int64 = 0
        var latestAccessCheckedAt: Int64 = 0
        var latestAccessValidUntil: Int64 = 0
        var revoked = false
        var terminated = false
    }
    struct Association {
        let memberScope, installationScope, watchInstallationScope, pairingIDSHA256: String
        let phonePublicKeySHA256, publicId, roundId: String
        let holeNumber: Int64
    }
    enum DenialReason { case revoked, terminated, inactiveAccess, staleAccess, providerUpdate, sourceExpired, accessExpired, nativeBindingNotCurrent, derivedPermission, sourceLineage }
    struct Denied {
        let reason: DenialReason
        let association: Association
        let stateToPersist: ProtectedState
        let invalidateLicensedSource: Bool
    }
    struct Authorized {
        let association: Association
        let stateToPersist: ProtectedState
        let context: Core.Context
        let permission: Core.Permission
        let consumedChallengeSHA256: String
    }
    // Authenticated status denials return high-waters for the caller to persist BEFORE denying.
    // Unauthenticated/malformed input throws, without replacing any protected association.
    enum Outcome { case authorized(Authorized), denied(Denied) }
    private struct Proof {
        let object: [String: Any]
        let raw: Data
        func text(_ key: String) throws -> String { guard let value = object[key] as? String else { throw Core.Failure.schema }; return value }
        func integer(_ key: String) throws -> Int64 {
            guard let n = object[key] as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), n.doubleValue.isFinite,
                  n.doubleValue.rounded() == n.doubleValue, n.doubleValue >= 0, n.doubleValue <= Double(SoulGolfDerivedWatchBootstrap.safe) else { throw Core.Failure.schema }
            return n.int64Value
        }
        func flag(_ key: String) throws -> Bool {
            guard let n = object[key] as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() else { throw Core.Failure.schema }; return n.boolValue
        }
    }
    private static func fields(_ names: String) -> Set<String> { Set(names.split(separator: " ").map(String.init)) }
    private static func matches(_ s: String, _ pattern: String) -> Bool { s.range(of: pattern, options: .regularExpression) == s.startIndex..<s.endIndex }
    private static func id(_ s: String) -> Bool { matches(s, "^[-A-Za-z0-9_]{1,150}$") }
    private static func sha(_ s: String) -> Bool { matches(s, "^[a-f0-9]{64}$") }
    private static func commit(_ s: String) -> Bool { matches(s, "^[a-f0-9]{40}$") }
    private static func time(_ n: Int64) -> Bool { n >= 0 && n <= safe }
    private static func base64(_ text: String, limit: Int) throws -> Data {
        guard text.utf8.count <= limit * 2, let data = Data(base64Encoded: text), data.count <= limit,
              data.base64EncodedString() == text else { throw Core.Failure.encoding }; return data
    }
    private static func envelope(_ value: Any?) throws -> Core.Signed {
        guard let obj = value as? [String: Any], Set(obj.keys) == fields("algorithm payloadBase64 signatureBase64") else { throw Core.Failure.encoding }
        return try JSONDecoder().decode(Core.Signed.self, from: JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]))
    }
    private static func proof(_ value: Any?, certificate: Data, keys: Set<String>, exact: Bool = true) throws -> Proof {
        let raw = try Core.signedPayload(envelope(value), certificateDER: certificate)
        guard let obj = try JSONSerialization.jsonObject(with: raw) as? [String: Any],
              exact ? Set(obj.keys) == keys : Set(obj.keys).isSubset(of: keys) else { throw Core.Failure.schema }
        return Proof(object: obj, raw: raw)
    }
    private static func clientKeyHash(_ data: Data, root: Data, now: Int64) throws -> String {
        let valid = try Core.certificateValidity(data)
        guard now >= valid.notBefore, now < valid.notAfter,
              let cert = SecCertificateCreateWithData(nil, data as CFData), let ca = SecCertificateCreateWithData(nil, root as CFData) else { throw Core.Failure.certificate }
        var trust: SecTrust?
        guard SecTrustCreateWithCertificates(cert, SecPolicyCreateBasicX509(), &trust) == errSecSuccess, let trust,
              SecTrustSetAnchorCertificates(trust, [ca] as CFArray) == errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess,
              SecTrustSetNetworkFetchAllowed(trust, false) == errSecSuccess,
              SecTrustSetVerifyDate(trust, Date(timeIntervalSince1970: Double(now) / 1000) as CFDate) == errSecSuccess,
              SecTrustEvaluateWithError(trust, nil),
              let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate], chain.count == 2,
              Core.digest(SecCertificateCopyData(chain[0]) as Data) == Core.digest(data),
              Core.digest(SecCertificateCopyData(chain[1]) as Data) == Core.digest(root),
              let key = SecCertificateCopyKey(cert), let external = SecKeyCopyExternalRepresentation(key, nil) as Data? else { throw Core.Failure.certificate }
        return Core.digest(external)
    }
    static func evaluate(bundleData: Data, pinnedCertificateDER root: Data, pinnedCertificateSHA256 pin: String,
                         request q: LocalRequest, protectedState old: ProtectedState) throws -> Outcome {
        guard bundleData.count <= 131_072, let bundle = try JSONSerialization.jsonObject(with: bundleData) as? [String: Any],
              Set(bundle.keys) == fields("schemaVersion signedProfile clientCertificateDERBase64 signedCachePermission signedAcquisition signedAccess phoneSignedBinding signedDerivedPermission"),
              bundle["schemaVersion"] as? String == "soulgolf.watch-context-bootstrap.v1",
              id(q.watchInstallationScope), commit(q.receiverNativeIntegrationCommit), sha(q.challengeSHA256), matches(q.roundId, "^[-A-Za-z0-9_:]{1,150}$"),
              ["2XS4FGGP", "2FYFPX7Z"].contains(q.publicId), (1...18).contains(q.holeNumber),
              time(q.now), time(q.challengeIssuedAt), q.now >= q.challengeIssuedAt, q.now - q.challengeIssuedAt <= 120_000,
              q.currentPairActive, !q.challengeConsumed,
              [old.lastTrustedTime, old.minimumSequence, old.minimumProviderUpdateSequence, old.minimumEntitlementSequence, old.latestAccessCheckedAt, old.latestAccessValidUntil].allSatisfy(time),
              q.now >= old.lastTrustedTime else { throw Core.Failure.context }
        let rootDates = try Core.validatePinnedCertificate(root, sha256: pin, now: q.now)
        let profile = try proof(bundle["signedProfile"], certificate: root, keys: fields("schemaVersion enrollmentId origin developmentProjectRef issuedAt enrollmentExpiresAt caDERBase64 serverCertificateSHA256 clientCertificateSHA256 memberScope installationScope publicKeyX963SHA256 maximumSyntheticSessionMs allowedSourceClass revocation"), exact: false)
        let member = (try profile.text("memberScope")), phone = (try profile.text("installationScope")), profileIssued = (try profile.integer("issuedAt")), profileEnd = (try profile.integer("enrollmentExpiresAt"))
        guard (try profile.text("schemaVersion")) == "soulgolf.gps.enrollment.v2", id(member), id(phone), phone != q.watchInstallationScope,
              matches((try profile.text("enrollmentId")), "^DEV-[a-f0-9]{64}$"),
              profileIssued <= q.now, profileEnd > q.now, profileEnd > profileIssued,
              (try base64((try profile.text("caDERBase64")), limit: 16_384)) == root,
              q.expectedMemberScope == nil || q.expectedMemberScope == member,
              q.expectedPhoneInstallationScope == nil || q.expectedPhoneInstallationScope == phone,
              let clientText = bundle["clientCertificateDERBase64"] as? String else { throw Core.Failure.context }
        let client = try base64(clientText, limit: 16_384), clientDates = try Core.certificateValidity(client)
        guard Core.digest(client) == (try profile.text("clientCertificateSHA256")) else { throw Core.Failure.certificate }
        let keyHash = try clientKeyHash(client, root: root, now: q.now)
        if let declared = profile.object["publicKeyX963SHA256"] { guard let text = declared as? String, text == keyHash else { throw Core.Failure.certificate } }
        guard q.expectedPhonePublicKeySHA256 == nil || q.expectedPhonePublicKeySHA256 == keyHash else { throw Core.Failure.context }
        let p = try proof(bundle["signedCachePermission"], certificate: root, keys: fields("schemaVersion publicId memberScope installationScope acquisitionPolicySHA256 associationSourceSHA256 nativeIntegrationCommit issuedAt requestNotBefore requestNotAfter sourceClass endpoint maximumRetentionMs ownerEvidenceRef termsURL permittedRepresentation devicePersistence serverPersistence deviceBackup noAITransfer paidRequestsAuthorized"))
        let a = try proof(bundle["signedAcquisition"], certificate: root, keys: fields("schemaVersion publicId memberScope installationScope acquisitionPolicySHA256 associationSourceSHA256 fetchedAt expiresAt normalizedSHA256 providerUpdateSequence representation issuedAt permissionSHA256 rawBodySHA256 normalizedPayloadBytes nativeIntegrationCommit"))
        let x = try proof(bundle["signedAccess"], certificate: root, keys: fields("schemaVersion publicId memberScope installationScope sequence providerUpdateSequence checkedAt validUntil subscriptionActive accountActive memberActive"))
        let b = try proof(bundle["phoneSignedBinding"], certificate: client, keys: fields("schemaVersion purpose transport pairingState memberScope installationScope watchInstallationScope pairingIDSHA256 challengeSHA256 roundId sequence minimumEntitlementSequence providerUpdateSequence publicId sourceNormalizedSHA256 originalFetchedAt cacheExpiresAt nativeSourceMembershipVerified currentMemberVerified sourceNativeIntegrationCommit senderNativeIntegrationCommit receiverNativeIntegrationCommit issuedAt importBy pairAuthorizationUntil selection"))
        for item in [p,a,x,b] {
            guard (try item.text("publicId")) == q.publicId, (try item.text("memberScope")) == member, (try item.text("installationScope")) == phone else { throw Core.Failure.context }
        }
        let permissionIssued = (try p.integer("issuedAt")), first = (try p.integer("requestNotBefore")), last = (try p.integer("requestNotAfter"))
        guard (try p.text("schemaVersion")) == "soulgolf.device-course-cache-permission.v1", (try p.text("sourceClass")) == "STRACKA_INTERNAL",
              (try p.text("endpoint")) == "/courses/getCourseGroupDetail", first >= permissionIssued, last > first, last - first <= 1_800_000,
              (try p.integer("maximumRetentionMs")) == Core.year, (try p.text("ownerEvidenceRef")) == "OWNER-DEVICE-CACHE-SECTION1-20261119",
              (try p.text("termsURL")) == "https://golfintelligence.com/terms-of-use/", (try p.text("permittedRepresentation")) == "soulgolf.complete-course-normalized.v1",
              (try p.flag("devicePersistence")), !(try p.flag("serverPersistence")), !(try p.flag("deviceBackup")), (try p.flag("noAITransfer")), (try p.integer("paidRequestsAuthorized")) == 0 else { throw Core.Failure.schema }
        let fetched = (try a.integer("fetchedAt")), expires = (try a.integer("expiresAt")), acquired = (try a.integer("issuedAt")), sourceRevision = (try a.integer("providerUpdateSequence")), sourceHash = (try a.text("normalizedSHA256"))
        let permissionHash = Core.digest(p.raw), policyHash = (try p.text("acquisitionPolicySHA256")), associationHash = (try p.text("associationSourceSHA256")), sourceCommit = (try p.text("nativeIntegrationCommit"))
        guard (try a.text("schemaVersion")) == "soulgolf.device-course-cache-acquisition.v1", sha(policyHash), sha(associationHash), commit(sourceCommit),
              (try a.text("acquisitionPolicySHA256")) == policyHash, (try a.text("associationSourceSHA256")) == associationHash, (try a.text("nativeIntegrationCommit")) == sourceCommit,
              (try a.text("permissionSHA256")) == permissionHash, (try a.text("representation")) == (try p.text("permittedRepresentation")), sha((try a.text("rawBodySHA256"))), sha(sourceHash),
              fetched >= first, fetched < last, fetched <= safe - Core.year, expires == fetched + Core.year,
              acquired >= fetched, acquired < last, acquired <= q.now, (1...16_777_216).contains((try a.integer("normalizedPayloadBytes"))),
              q.expectedSourceNormalizedSHA256 == nil || q.expectedSourceNormalizedSHA256 == sourceHash else { throw Core.Failure.context }
        let checked = (try x.integer("checkedAt")), accessEnd = (try x.integer("validUntil")), entitlement = (try x.integer("sequence")), update = (try x.integer("providerUpdateSequence"))
        guard (try x.text("schemaVersion")) == "soulgolf.course-cache-access.v1", checked <= q.now, accessEnd > checked else { throw Core.Failure.time }
        let bindingIssued = (try b.integer("issuedAt")), importBy = (try b.integer("importBy")), pairEnd = (try b.integer("pairAuthorizationUntil")), sequence = (try b.integer("sequence")), pair = (try b.text("pairingIDSHA256")), sender = (try b.text("senderNativeIntegrationCommit"))
        guard (try b.text("schemaVersion")) == "soulgolf.native-watch-source-binding.v1", (try b.text("purpose")) == "paired-watch-derived-course-view", (try b.text("transport")) == "WatchConnectivity",
              (try b.text("pairingState")) == "activated-paired-current", (try b.text("watchInstallationScope")) == q.watchInstallationScope,
              (try b.text("challengeSHA256")) == q.challengeSHA256, (try b.text("roundId")) == q.roundId, sha(pair),
              bindingIssued >= acquired, bindingIssued <= q.now, importBy > q.now, importBy > bindingIssued, importBy - bindingIssued <= 120_000, pairEnd > q.now,
              (try b.text("sourceNormalizedSHA256")) == sourceHash, (try b.integer("originalFetchedAt")) == fetched, (try b.integer("cacheExpiresAt")) == expires,
              (try b.text("sourceNativeIntegrationCommit")) == sourceCommit, commit(sender), (try b.text("receiverNativeIntegrationCommit")) == q.receiverNativeIntegrationCommit,
              q.expectedPairingIDSHA256 == nil || q.expectedPairingIDSHA256 == pair,
              q.expectedSenderNativeIntegrationCommit == nil || q.expectedSenderNativeIntegrationCommit == sender,
              let selectionObject = b.object["selection"] as? [String:Any], Set(selectionObject.keys) == fields("courseId layoutId holeId holeNumber sourceRootHoleIndex") else { throw Core.Failure.context }
        let selection = try JSONDecoder().decode(Core.Selection.self, from: JSONSerialization.data(withJSONObject: selectionObject, options: [.sortedKeys]))
        try Core.validateSelection(selection)
        guard selection.holeNumber == q.holeNumber, q.expectedSelection == nil || q.expectedSelection == selection else { throw Core.Failure.context }
        let identity = Association(memberScope: member, installationScope: phone, watchInstallationScope: q.watchInstallationScope, pairingIDSHA256: pair, phonePublicKeySHA256: keyHash, publicId: q.publicId, roundId: q.roundId, holeNumber: q.holeNumber)
        var state = old
        state.lastTrustedTime = q.now
        state.minimumEntitlementSequence = max(old.minimumEntitlementSequence, entitlement)
        state.minimumProviderUpdateSequence = max(old.minimumProviderUpdateSequence, update, sourceRevision)
        func denied(_ reason: DenialReason, _ invalidate: Bool = false) -> Outcome { .denied(Denied(reason: reason, association: identity, stateToPersist: state, invalidateLicensedSource: invalidate)) }
        if old.revoked { return denied(.revoked,true) }; if old.terminated { return denied(.terminated,true) }
        if entitlement < old.minimumEntitlementSequence || checked < old.latestAccessCheckedAt || (checked == old.latestAccessCheckedAt && old.latestAccessValidUntil > 0 && accessEnd > old.latestAccessValidUntil) { return denied(.staleAccess) }
        state.latestAccessCheckedAt = checked; state.latestAccessValidUntil = accessEnd
        guard (try x.flag("subscriptionActive")), (try x.flag("accountActive")), (try x.flag("memberActive")) else { state.terminated = true; return denied(.inactiveAccess,true) }
        if state.minimumProviderUpdateSequence > sourceRevision { return denied(.providerUpdate,true) }
        if update != sourceRevision { return denied(.staleAccess) }
        if entitlement < (try b.integer("minimumEntitlementSequence")) { return denied(.staleAccess) }
        if q.now >= expires { return denied(.sourceExpired,true) }
        if q.now >= accessEnd { return denied(.accessExpired) }
        guard (try b.flag("nativeSourceMembershipVerified")), (try b.flag("currentMemberVerified")), (try b.integer("providerUpdateSequence")) == sourceRevision, sequence >= old.minimumSequence else { return denied(.nativeBindingNotCurrent) }
        let context = Core.Context(publicId: q.publicId, memberScope: member, installationScope: phone, watchInstallationScope: q.watchInstallationScope,
            pairingIDSHA256: pair, roundId: q.roundId, sourceNormalizedSHA256: sourceHash,
            senderNativeIntegrationCommit: sender, receiverNativeIntegrationCommit: q.receiverNativeIntegrationCommit, selection: selection,
            originalFetchedAt: fetched, cacheExpiresAt: expires, accessValidUntil: accessEnd,
            pairAuthorizationUntil: min(pairEnd, profileEnd, rootDates.notAfter, clientDates.notAfter), now: q.now,
            lastTrustedTime: old.lastTrustedTime, minimumSequence: max(old.minimumSequence,sequence), minimumProviderUpdateSequence: state.minimumProviderUpdateSequence,
            minimumEntitlementSequence: state.minimumEntitlementSequence, pairingActive: q.currentPairActive, revoked: state.revoked, terminated: state.terminated)
        let permission: Core.Permission
        do { permission = try Core.verify(signed: envelope(bundle["signedDerivedPermission"]), pinnedCertificateDER: root, pinnedCertificateSHA256: pin, context: context) }
        catch { return denied(.derivedPermission) }
        guard permission.sourcePermissionSHA256 == permissionHash, permission.acquisitionPolicySHA256 == policyHash,
              permission.associationSourceSHA256 == associationHash, permission.nativeIntegrationCommit == sourceCommit,
              permission.sequence == sequence, permission.entitlementSequence == entitlement, permission.providerUpdateSequence == sourceRevision else { return denied(.sourceLineage) }
        state.minimumSequence = max(old.minimumSequence, sequence)
        return .authorized(Authorized(association: identity, stateToPersist: state, context: context, permission: permission, consumedChallengeSHA256: q.challengeSHA256))
    }
}
