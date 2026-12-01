import Foundation
import Security
import CryptoKit

private func check(_ value: Bool, _ message: String) {
    if !value { fatalError("FAIL: \(message)") }
}

private func idJSON(_ value: Int) -> String { "\(value)" }
private func row(_ number: Int, _ id: Int, distance: Int) -> [String: Any] {
    ["canonicalHoleNumber": number, "holeId": id,
     "facts": ["par": ["providedBy": "STRACKA_GI", "value": number % 4 == 0 ? 5 : 4],
               "publishedDistance": ["providedBy": "STRACKA_GI", "unit": "yards", "value": distance]]]
}
private func makeCard(_ tee: Int, numbers: ClosedRange<Int>, ids: [Int], offset: Int) -> [String: Any] {
    ["courseId": 101, "teeId": tee, "teeName": "TEE-\(tee)", "holes": numbers.map { row($0, ids[$0 - 1], distance: 300 + $0 + offset) }]
}
private func normalized(cards: [[String: Any]], ids: [Int], geometry: Bool = false,
                       rootOrder: [Int]? = nil, includeRootCanonicalNumbers: Bool = true) -> Data {
    let holes = (rootOrder ?? Array(1...18)).map { number -> [String: Any] in
        var value: [String: Any] = ["holeId": ids[number - 1]]
        if includeRootCanonicalNumbers { value["canonicalHoleNumber"] = number }
        if geometry && number <= 2 { value["geometry"] = [["kind": "fixture-only"]] }
        return value
    }
    return try! JSONSerialization.data(withJSONObject: ["schemaVersion": "soulgolf.complete-course-normalized.v1",
        "publicId": "2XS4FGGP", "scorecardUnit": ["unit": "yards"], "holes": holes, "teeCards": cards])
}
private func read(_ normalized: Data, selection: SoulGolfDeviceCourseCache.Selection) -> SoulGolfDeviceCourseCache.Read {
    let now: Int64 = 1_795_130_336_364, digest = SoulGolfDirectCacheWatchV3.sha(normalized)
    let access: [String: Any] = ["schemaVersion": "soulgolf.course-cache-access.v2", "decision": "allow", "purge": false,
        "signerKeyId": String(repeating: "a", count: 64), "publicId": "2XS4FGGP", "memberScope": "fixture-member",
        "installationScope": "fixture-install", "sourcePermissionSHA256": String(repeating: "b", count: 64),
        "devicePublicKeyX963SHA256": String(repeating: "c", count: 64), "clientCertificateSHA256": String(repeating: "d", count: 64),
        "normalizedSHA256": digest, "checkedAt": now, "courseFetchedAt": now - 1_000, "courseExpiresAt": now + 31_535_999_000,
        "providerUpdateSequence": 1, "providerStatusActive": true, "memberActive": true, "accountActive": true,
        "deviceActive": true, "providerStatusRevision": 1, "memberEntitlementRevision": 1, "decisionSequence": 1,
        "validUntil": now + 60_000, "providerRequests": 0, "serverCoursePayloadPersistence": false]
    let accessData = try! JSONSerialization.data(withJSONObject: access)
    do { _ = try JSONDecoder().decode(SoulGolfDeviceCourseCache.CloudDecision.self, from: accessData) }
    catch { fatalError("fixture CloudDecision decode failed: \(error)") }
    let signed = SoulGolfDeviceCourseCache.Signed(algorithm: "ECDSA-SHA256", payloadBase64: accessData.base64EncodedString(), signatureBase64: "fixture")
    let permission = SoulGolfDeviceCourseCache.Signed(algorithm: "ECDSA-SHA256", payloadBase64: Data("permission".utf8).base64EncodedString(), signatureBase64: "fixture")
    let acquisition = SoulGolfDeviceCourseCache.Signed(algorithm: "ECDSA-SHA256", payloadBase64: Data("acquisition".utf8).base64EncodedString(), signatureBase64: "fixture")
    let record = SoulGolfDeviceCourseCache.Record(schemaVersion: "soulgolf.course-device-cache-record.v1", publicId: "2XS4FGGP",
        memberScope: "fixture-member", installationScope: "fixture-install", acquisitionPolicySHA256: String(repeating: "e", count: 64),
        associationSourceSHA256: String(repeating: "f", count: 64), fetchedAt: now - 1_000, expiresAt: now + 31_535_999_000,
        normalizedSHA256: digest, providerUpdateSequence: 1, representation: "normalized")
    return .init(signedPermission: permission, signedAcquisition: acquisition, signedAccessDecision: signed,
        signedAccessSignerKeyId: access["signerKeyId"] as? String, normalized: normalized, record: record,
        permissionSHA256: String(repeating: "1", count: 64), accessValidUntil: now + 60_000, selection: selection)
}
private func snapshot(_ source: SoulGolfDeviceCourseCache.Read, tee: String = "502") throws -> SoulGolfDirectCacheWatchV3.Snapshot {
    try SoulGolfDirectCacheWatchV3.snapshot(read: source, courseId: "101", teeId: tee)
}
private func failure(_ source: SoulGolfDeviceCourseCache.Read, tee: String = "502") -> SoulGolfDirectCacheWatchV3.SelectionFailure? {
    do { _ = try snapshot(source, tee: tee); return nil }
    catch SoulGolfDirectCacheWatchV3.Failure.selectionDetail(let value) { return value }
    catch { return nil }
}

// The actual production proof builder is exercised here independently of cache
// or Watch state. A software key is used only as a synthetic signature fixture;
// the phone caller separately enforces its enrolled Secure Enclave identity.
do {
    let attrs:[String:Any]=[kSecAttrKeyType as String:kSecAttrKeyTypeECSECPrimeRandom,kSecAttrKeySizeInBits as String:256]
    var error:Unmanaged<CFError>?
    guard let privateKey=SecKeyCreateRandomKey(attrs as CFDictionary,&error),let publicKey=SecKeyCopyPublicKey(privateKey),
          let point=SecKeyCopyExternalRepresentation(publicKey,nil) as Data? else{fatalError("synthetic migration signing key creation failed")}
    let digest:(Data)->String={SHA256.hash(data:$0).map{String(format:"%02x",$0)}.joined()}
    let nonce=Data(repeating:0x5a,count:32),member="12345678-1234-1234-1234-123456789abc",installation="GPS-TEST-IDENTITY",
        enrollment="DEV-EXISTING-ENROLLMENT",cert=String(repeating:"a",count:64),prior=String(repeating:"b",count:64),leaf=String(repeating:"c",count:64)
    let challenge:[String:Any]=["schemaVersion":"soulgolf.gps.endpoint-profile-renewal.v1.challenge.v1","challengeId":String(repeating:"d",count:48),
        "nonceBase64":nonce.base64EncodedString(),"memberScope":member,"installationScope":installation,"enrollmentId":enrollment,
        "clientCertificateSHA256":cert,"publicKeyX963SHA256":digest(point),"priorProfileSHA256":prior,"priorProfileRevision":1,
        "targetOrigin":"https://golf-dev.soulanova.com","targetServerCertificateSHA256":leaf,
        "tlsTrust":"system-pki-hostname-validated+signed-leaf-sha256","issuedAt":1_000,"expiresAt":61_000]
    let challengeBytes=try JSONSerialization.data(withJSONObject:challenge,options:[.sortedKeys,.withoutEscapingSlashes])
    let proof=try SoulGolfDirectCacheWatchV3.endpointProfileMigrationProof(challenge:challenge,challengeBytes:challengeBytes,member:member,
        installation:installation,enrollmentId:enrollment,clientCertificateSHA256:cert,publicKeyX963SHA256:digest(point),
        priorProfileSHA256:prior,peerLeafSHA256:leaf,signingKey:privateKey,now:2_000)
    check(SoulGolfDirectCacheWatchV3.exact(proof,SoulGolfDirectCacheWatchV3.endpointProfileMigrationProofKeys),"profile-only proof has exact Session 5 V1 fields")
    check(proof["challengePayloadSHA256"] as? String==digest(challengeBytes),"proof binds exact CA-signed challenge payload bytes")
    check(proof["nonceSHA256"] as? String==digest(nonce),"proof binds exact challenge nonce")
    let signature=Data(base64Encoded:proof["signatureDerBase64"] as! String)!
    var unsigned=proof;unsigned.removeValue(forKey:"signatureDerBase64")
    let canonical=try JSONSerialization.data(withJSONObject:unsigned,options:[.sortedKeys,.withoutEscapingSlashes])
    check(SecKeyVerifySignature(publicKey,.ecdsaSignatureMessageX962SHA256,canonical as CFData,signature as CFData,nil),"proof signature validates with existing identity public key")
    do{_ = try SoulGolfDirectCacheWatchV3.endpointProfileMigrationProof(challenge:challenge,challengeBytes:challengeBytes,member:member,
        installation:installation,enrollmentId:enrollment,clientCertificateSHA256:cert,publicKeyX963SHA256:digest(point),
        priorProfileSHA256:prior,peerLeafSHA256:String(repeating:"e",count:64),signingKey:privateKey,now:2_000);fatalError("wrong TLS peer leaf was accepted")}
    catch SoulGolfDirectCacheWatchV3.Failure.identity{}
    do{_ = try SoulGolfDirectCacheWatchV3.endpointProfileMigrationProof(challenge:challenge,challengeBytes:challengeBytes,member:member,
        installation:installation,enrollmentId:enrollment,clientCertificateSHA256:cert,publicKeyX963SHA256:digest(point),
        priorProfileSHA256:prior,peerLeafSHA256:leaf,signingKey:privateKey,now:61_000);fatalError("expired profile challenge was accepted")}
    catch SoulGolfDirectCacheWatchV3.Failure.identity{}
    print("PASS independent endpoint profile proof: signed, exact bindings, wrong peer and expiry rejected")
} catch { fatalError("endpoint profile proof fixture failed: \(error)") }

let ids = Array(1_001...1_018)
let sixCards = [makeCard(501, numbers: 1...9, ids: ids, offset: 0), makeCard(502, numbers: 1...9, ids: ids, offset: 5),
                makeCard(503, numbers: 1...9, ids: ids, offset: 10), makeCard(601, numbers: 10...18, ids: ids, offset: 0),
                makeCard(602, numbers: 10...18, ids: ids, offset: 5), makeCard(603, numbers: 10...18, ids: ids, offset: 10)]
let selection = SoulGolfDeviceCourseCache.Selection(courseIdJSON: idJSON(101), teeIdJSON: idJSON(502), holeNumber: 1,
    frontTeeIdJSON: idJSON(502), backTeeIdJSON: idJSON(602))
let paired = try snapshot(read(normalized(cards: sixCards, ids: ids, geometry: true), selection: selection))
let validRead = read(normalized(cards: sixCards, ids: ids, geometry: true), selection: selection)
let validDiagnostic = SoulGolfDirectCacheWatchV3.ownerStructuralDiagnostic(read: validRead, courseId: "101", roundTeeId: "502")
let validDiagnosticHoles = validDiagnostic["holes"] as! [[String: Any]]
check(validDiagnosticHoles.count == 18, "owner structural diagnostic returns all eighteen holes")
check(validDiagnosticHoles.allSatisfy { ($0["mismatches"] as? [String])?.isEmpty == true }, "valid 9+9 rows report all exact associations: \(validDiagnosticHoles.prefix(3))")
check(validDiagnostic["nativeSnapshotValidationFailure"] as? String == "none", "diagnostic independently runs the strict production snapshot validator")
check(validDiagnostic["cryptographicCacheReadVerified"] as? Bool == true && validDiagnostic["readOnly"] as? Bool == true,
      "structural report is explicitly tied to an already verified read-only cache restore")
check((validDiagnostic["frontCardRows"] as? [[String: Any]])?.count == 9 && (validDiagnostic["backCardRows"] as? [[String: Any]])?.count == 9,
      "diagnostic returns every stored selected-card row, not only aggregate coverage")
let validDiagnosticJSON = String(data: try! JSONSerialization.data(withJSONObject: validDiagnostic), encoding: .utf8)!
check(!validDiagnosticJSON.contains("latitude") && !validDiagnosticJSON.contains("longitude") && !validDiagnosticJSON.contains("facts") && !validDiagnosticJSON.contains("fixture-only"),
      "owner structural report omits licensed geometry and course facts")
let pairedHoles = paired.courseData["holes"] as! [[String: Any]]
check(pairedHoles.count == 18, "explicit front/back selection must produce eighteen rows")
check((pairedHoles.first?["id"] as? String) == "1001" && (pairedHoles.last?["id"] as? String) == "1018", "paired rows must follow verified root hole order")
check(pairedHoles.allSatisfy { ($0["distanceUnit"] as? String) == "yd" }, "paired scorecard facts remain source verified")
check(paired.selectedTeeIDs == ["502", "602"] && paired.selectedTeeNames == ["TEE-502", "TEE-602"], "diagnostic retains the exact verified selected tee IDs and source labels")
check(paired.geometryHoleCount == 2 && paired.courseDisplayName == nil, "diagnostic reports only a count of cached geometry, not geometry coordinates or rows")

// Reproduce the actual stale-cache structure from the Build 85 failure: root hole rows are
// associated by provider hole ID, while only the selected tee scorecards carry
// canonical 1...18 numbering. Root ordering and numbering are not canonical.
let providerIds = [9_901, 41, 8_203, 7_777, 15, 5_555, 6_661, 77, 3_003,
                   2_222, 8, 4_444, 1_010, 6, 7_070, 3, 5_050, 99_999]
let structuralCards = [makeCard(501, numbers: 1...9, ids: providerIds, offset: 0), makeCard(502, numbers: 1...9, ids: providerIds, offset: 5),
                       makeCard(503, numbers: 1...9, ids: providerIds, offset: 10), makeCard(601, numbers: 10...18, ids: providerIds, offset: 0),
                       makeCard(602, numbers: 10...18, ids: providerIds, offset: 5), makeCard(603, numbers: 10...18, ids: providerIds, offset: 10)]
let structuralFixture = read(normalized(cards: structuralCards, ids: providerIds, geometry: true,
    rootOrder: Array((1...18).reversed()), includeRootCanonicalNumbers: false), selection: selection)
let structuralSnapshot = try snapshot(structuralFixture)
let structuralHoles = structuralSnapshot.courseData["holes"] as! [[String: Any]]
check(structuralHoles.count == 18 && structuralHoles.enumerated().allSatisfy { index, hole in
    hole["number"] as? Int == index + 1 && hole["id"] as? String == String(providerIds[index])
}, "canonical tee-card numbering joins arbitrary provider hole IDs despite absent/reordered root numbering")
let structuralReport = SoulGolfDirectCacheWatchV3.ownerStructuralDiagnostic(read: structuralFixture, courseId: "101", roundTeeId: "502")
check(structuralReport["nativeSnapshotValidationFailure"] as? String == "none" && structuralReport["rootIdentitySetValid"] as? Bool == true,
      "actual structural diagnostic accepts valid root identity membership without requiring root canonical numbers")
check((structuralReport["rootNumbers"] as? [Any])?.allSatisfy { $0 is NSNull } == true,
      "diagnostic retains absent root numbering as evidence and does not synthesize signed source fields")

let singleNine = SoulGolfDeviceCourseCache.Selection(courseIdJSON: idJSON(101), teeIdJSON: idJSON(502), holeNumber: 1)
check(failure(read(normalized(cards: sixCards, ids: ids), selection: singleNine)) == .teeCardHoleCountInvalid,
      "legacy single-nine selection must report the actual missing 18-row card condition")
let wrongRoundTee = SoulGolfDeviceCourseCache.Selection(courseIdJSON: idJSON(101), teeIdJSON: idJSON(501), holeNumber: 1,
    frontTeeIdJSON: idJSON(502), backTeeIdJSON: idJSON(602))
check(failure(read(normalized(cards: sixCards, ids: ids), selection: wrongRoundTee)) == .teePairIdentityMismatch,
      "round tee ID must equal the explicit pair's front identity")
let mismatchedBack = SoulGolfDeviceCourseCache.Selection(courseIdJSON: idJSON(101), teeIdJSON: idJSON(502), holeNumber: 1,
    frontTeeIdJSON: idJSON(502), backTeeIdJSON: idJSON(699))
check(failure(read(normalized(cards: sixCards, ids: ids), selection: mismatchedBack)) == .teeCardMissing,
      "unknown selected back tee must fail closed")
let badIds = ids.enumerated().map { $0.offset == 9 ? $0.element + 100 : $0.element }
check(failure(read(normalized(cards: sixCards, ids: badIds), selection: selection)) == .teePairHoleAssociationInvalid,
      "every selected row must join to its exact root hole identity")
let mismatchDiagnostic = SoulGolfDirectCacheWatchV3.ownerStructuralDiagnostic(
    read: read(normalized(cards: sixCards, ids: badIds), selection: selection), courseId: "101", roundTeeId: "502")
let mismatchHoles = mismatchDiagnostic["holes"] as! [[String: Any]]
check(mismatchHoles.count == 18, "failed validation still reports every independently inspectable hole")
check((mismatchHoles[9]["mismatches"] as? [String])?.contains("tee_hole_id_not_in_root_collection") == true &&
      !((mismatchHoles[9]["mismatches"] as? [String]) ?? []).contains("front_hole_id_does_not_match_root"),
      "diagnostic identifies the exact root/back mismatch at hole ten")
check((mismatchHoles.enumerated().filter { !(($0.element["mismatches"] as? [String]) ?? []).isEmpty }.map { $0.offset + 1 }) == [10],
      "diagnostic does not attribute the mismatch to other holes")
check(mismatchDiagnostic["nativeSnapshotValidationFailure"] as? String == "selection_tee_pair_hole_association_invalid",
      "diagnostic preserves the production validator failure category")

let fullCard = makeCard(702, numbers: 1...18, ids: ids, offset: 0)
let fullSelection = SoulGolfDeviceCourseCache.Selection(courseIdJSON: idJSON(101), teeIdJSON: idJSON(702), holeNumber: 1)
let full = try snapshot(read(normalized(cards: [fullCard], ids: ids), selection: fullSelection), tee: "702")
check((full.courseData["holes"] as? [[String: Any]])?.count == 18, "existing single 18-hole tee cards remain supported")
print("PASS native direct-cache snapshot: paired 9+9, reordered/un-numbered roots, ID-based association, exhaustive report, exact mismatch, fail-closed selection, and single 18-hole tee")
