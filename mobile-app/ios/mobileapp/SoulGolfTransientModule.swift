import Foundation
import React
import WatchConnectivity
import CryptoKit
import CoreFoundation
#if canImport(UIKit)
import UIKit
#endif
#if canImport(GoogleMaps)
import GoogleMaps
#endif

/// In-memory correlation for one volatile Watch display acknowledgment. The
/// member identifier and sequence are never persisted; only the owner-only,
/// data-free diagnostic event is written to the bounded local ring.
final class SoulGolfMemberCourseV2Trace {
    static let shared = SoulGolfMemberCourseV2Trace()
    private let lock = NSLock()
    private var pending: (member: String, sequence: Int64)?
    func record(member: String, stage: String, code: String) {
        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member: member, stage: stage, code: code, route: "watch_v2_delivery")
    }
    func expectDisplay(member: String, sequence: Int64) {
        lock.lock(); defer { lock.unlock() }; pending = (member, sequence)
    }
    func member(for sequence: Int64) -> String? {
        lock.lock(); defer { lock.unlock() }
        return pending?.sequence == sequence ? pending?.member : nil
    }
    func consumeDisplay(sequence: Int64) -> String? {
        lock.lock(); defer { lock.unlock() }
        guard let value = pending, value.sequence == sequence else { return nil }
        pending = nil
        return value.member
    }
}

@objc(SoulGolfTransientModule)
final class SoulGolfTransientModule: NSObject {
    @objc func cachedCoursePreviewLaunchId(_ memberId:String,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock) {
        #if SOULGOLF_OWNER_FIELD_TEST
        let info=Bundle.main.infoDictionary
        if info?["SoulGolfDevelopmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
           info?["SoulGolfFieldOwnerUUID"] as? String==memberId,
           let publicId=ProcessInfo.processInfo.environment["SOULGOLF_CACHED_OVERVIEW_PUBLIC_ID"],
           publicId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil {
            resolve(publicId)
            return
        }
        #endif
        resolve(nil)
    }

    @objc func satelliteConfiguration(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if canImport(GoogleMaps)
        // React Native can call this promise method from its TurboModule queue.
        DispatchQueue.main.async {
            resolve(["configured": SoulGolfGoogleMapsConfiguration.configured, "legalNotices": GMSServices.openSourceLicenseInfo()])
        }
        #else
        resolve(["configured": false])
        #endif
    }
    @objc func setKeepScreenAwake(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock) {
        #if canImport(UIKit)
        guard let enabled=config["enabled"] as? Bool else{reject("GOLF_SCREEN_AWAKE_INPUT","Screen-awake preference is invalid",nil);return}
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
            resolve(true)
        }
        #else
        resolve(false)
        #endif
    }
    private let transport = SoulGolfTransientHTTPS()
    private let gpsTransport = SoulGolfGPSHTTPS()
    private let courseTransport = SoulGolfMemberCourses()
    private let completeTransport = SoulGolfMemberCourses(completeCourse:true)
    private let memberCourseV2 = SoulGolfMemberCourseAcquisitionV2()
    private let gpsProvisioning = SoulGolfGPSProvisioning()
    private let deviceCache = SoulGolfDeviceCacheAccess()
    private var ownerFieldTestCacheEnabled: Bool {
        #if SOULGOLF_OWNER_FIELD_TEST
        true
        #else
        false
        #endif
    }
    private func ownerLocalSnapshotValidationAllowed(member:String)->Bool {
        SoulGolfLocalSnapshotGatePolicy.permitsOwnerLocalValidation(
            ownerFieldBuild: ownerFieldTestCacheEnabled,
            localValidationEnabled: Bundle.main.object(forInfoDictionaryKey:"SoulGolfLocalSnapshotValidationEnabled") as? String == "YES",
            projectRef: Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String,
            signerEnvironment: Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment") as? String,
            configuredOwner: Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
            member: member
        )
    }
    @objc func deviceCacheOpen(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if DEBUG
        let cacheAccessEnabled = true
        #else
        let cacheAccessEnabled = ownerFieldTestCacheEnabled
        #endif
        guard cacheAccessEnabled, config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let id=config["publicId"] as? String else{reject("GOLF_CACHE_CLOSED","Saved course access unavailable",nil);return}
        let publishableKey=config["publishableKey"] as? String ?? ""
#if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        if config["diagnostic"] as? Bool == true {
            guard ownerFieldTestCacheEnabled,
                  Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String == "rhkaerduobytsmezllpe",
                  let ownerUUID=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
                  member == ownerUUID else{reject("GOLF_DIAGNOSTICS_CLOSED","Owner-only diagnostics unavailable.",nil);return}
            deviceCache.diagnose(member:member,token:token,apiKey:publishableKey){snapshot in DispatchQueue.main.async{resolve(snapshot)}}
            return
        }
#endif
        deviceCache.open(member:member,token:token,publicId:id,apiKey:publishableKey){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_CACHE_SUSPENDED","Saved course access could not be verified. No download was made.",nil)}}
    }
#if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
    /// Development customer operations are member-scoped by the verified JWT
    /// and signed device/cache envelopes, not by the field owner's UUID.
    private func developmentCustomerMember(_ config:NSDictionary)->String?{
        guard ownerFieldTestCacheEnabled,
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil,
              let token=config["accessToken"] as? String,!token.isEmpty,token.utf8.count<=16384,
              UIApplication.shared.applicationState == .active else{return nil}
        return member
    }
    @objc func deviceCacheReplacementAuthority(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),
              let token=config["accessToken"] as? String,!token.isEmpty,
              let acquisition=config["signedAcquisition"] as? [String:Any] else{reject("GOLF_CACHE_AUTHORITY_CLOSED","Signed cache permission is unavailable.",nil);return}
        deviceCache.replacementAuthority(member:member,token:token,signedAcquisition:acquisition){result in
            DispatchQueue.main.async{switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_CACHE_AUTHORITY_FAILED","Signed course-cache permission could not be verified. The current cache was preserved.",nil)}}
        }
    }
    @objc func deviceCacheReplacementPreflight(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let token=config["accessToken"] as? String,!token.isEmpty,
              let policyHash=config["acquisitionPolicySHA256"] as? String,
              config["publicId"] as? String=="2XS4FGGP" else{reject("GOLF_CACHE_PREFLIGHT_CLOSED","Signed cache permission preflight is unavailable.",nil);return}
        deviceCache.replacementPermissionPreflight(member:member,token:token,acquisitionPolicySHA256:policyHash){result in
            DispatchQueue.main.async{switch result{case .success(let ok):resolve(["ready":ok,"providerRequests":0]);case .failure:reject("GOLF_CACHE_PERMISSION_PREFLIGHT_FAILED","A current signed Development cache permission is not available. No course request was made.",nil)}}
        }
    }
    @objc func deviceCacheReplacementStage(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let permission=config["signedPermission"] as? [String:Any],
              let access=config["signedAccess"] as? [String:Any],let acquisition=config["signedAcquisition"] as? [String:Any],
              let normalized=config["normalizedJSON"] as? String else{reject("GOLF_CACHE_REPLACEMENT_CLOSED","Encrypted replacement is unavailable.",nil);return}
        do{resolve(try deviceCache.stageCacheReplacement(member:member,signedPermission:permission,signedAccess:access,signedAcquisition:acquisition,normalizedJSON:normalized))}
        catch{reject("GOLF_CACHE_REPLACEMENT_STAGE_FAILED","The encrypted candidate failed signature, binding, expiry, or readback validation. The active cache was preserved.",nil)}
    }
    @objc func deviceCacheReplacementSignProof(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let stageId=config["stageId"] as? String,
              let challenge=config["signedChallenge"] as? [String:Any] else{reject("GOLF_CACHE_REPLACEMENT_PROOF_CLOSED","Replacement proof is unavailable.",nil);return}
        do{resolve(try deviceCache.signCacheReplacementChallenge(member:member,stageId:stageId,signedChallenge:challenge))}
        catch{reject("GOLF_CACHE_REPLACEMENT_PROOF_FAILED","The signed challenge did not match the fully read-back candidate or enrolled identity.",nil)}
    }
    @objc func deviceCacheReplacementRecordProof(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let stageId=config["stageId"] as? String,
              let challengeId=config["challengeId"] as? String,
              let challengeRaw=config["signedChallenge"] as? [String:Any],let proofRaw=config["deviceProof"] as? [String:Any],
              let challenge=try? JSONDecoder().decode(SoulGolfDeviceCourseCache.Signed.self,from:JSONSerialization.data(withJSONObject:challengeRaw)),
              let proof=try? JSONDecoder().decode(SoulGolfDeviceCourseCache.Signed.self,from:JSONSerialization.data(withJSONObject:proofRaw)) else{reject("GOLF_CACHE_REPLACEMENT_JOURNAL_CLOSED","The signed replacement recovery record is unavailable.",nil);return}
        do{try deviceCache.recordCacheReplacementProof(member:member,stageId:stageId,challengeId:challengeId,signedChallenge:challenge,deviceProof:proof);resolve(true)}
        catch{reject("GOLF_CACHE_REPLACEMENT_JOURNAL_FAILED","The signed replacement proof could not be safely retained for recovery.",nil)}
    }
    @objc func deviceCacheReplacementMarkCommitAttempted(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let stageId=config["stageId"] as? String else{reject("GOLF_CACHE_REPLACEMENT_JOURNAL_CLOSED","Commit recovery is unavailable.",nil);return}
        do{try deviceCache.markCacheReplacementCommitAttempted(member:member,stageId:stageId);resolve(true)}
        catch{reject("GOLF_CACHE_REPLACEMENT_JOURNAL_FAILED","The commit recovery state could not be recorded; no commit request was sent.",nil)}
    }
    @objc func deviceCacheReplacementPending(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config) else{reject("GOLF_CACHE_REPLACEMENT_JOURNAL_CLOSED","Replacement recovery is unavailable.",nil);return}
        resolve(deviceCache.pendingCacheReplacement(member:member) ?? NSNull())
    }
    @objc func deviceCacheReplacementV2Readback(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let stageId=config["stageId"] as? String,
              let token=config["accessToken"] as? String,let apiKey=config["publishableKey"] as? String,
              config["publicId"] as? String=="2XS4FGGP" else{reject("GOLF_CACHE_REPLACEMENT_READBACK_CLOSED","Signed server readback is unavailable.",nil);return}
        deviceCache.replacementV2Readback(member:member,token:token,apiKey:apiKey,stageId:stageId){result in
            switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_CACHE_REPLACEMENT_READBACK_MISMATCH","Authenticated server readback does not match the staged course. The current cache remains intact.",nil)}
        }
    }
    @objc func deviceCacheReplacementActivate(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let stageId=config["stageId"] as? String,
              let readback=config["serverReadback"] as? [String:Any],let signedDecision=readback["signedDecision"] as? [String:Any] else{reject("GOLF_CACHE_REPLACEMENT_ACTIVATE_CLOSED","Verified replacement cannot be activated.",nil);return}
        do{resolve(try deviceCache.activateCacheReplacement(member:member,stageId:stageId,signedDecision:signedDecision))}
        catch{reject("GOLF_CACHE_REPLACEMENT_RECOVERY_REQUIRED","Server binding is committed; the encrypted candidate is retained for forward recovery.",nil)}
    }
    @objc func deviceCacheReplacementDiscard(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=developmentCustomerMember(config),let stageId=config["stageId"] as? String else{reject("GOLF_CACHE_REPLACEMENT_DISCARD_CLOSED","Staged replacement cannot be discarded.",nil);return}
        do{try deviceCache.discardCacheReplacement(member:member,stageId:stageId);resolve(true)}
        catch{reject("GOLF_CACHE_REPLACEMENT_DISCARD_FAILED","Staged candidate recovery state could not be updated.",nil)}
    }
    @objc func deviceCacheWatchV3DiagnosticRecord(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,member==Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
              let stage=config["stage"] as? String,let code=config["code"] as? String,let route=config["route"] as? String,
              let timestamp=(config["timestamp"] as? NSNumber)?.int64Value else{reject("GOLF_WATCH_V3_DIAGNOSTIC_CLOSED","Owner Development diagnostics unavailable.",nil);return}
        let status=(config["httpStatus"] as? NSNumber)?.intValue
        let operation=config["operation"] as? String
        let errorDomain=config["errorDomain"] as? String
        let errorCode=(config["errorCode"] as? NSNumber)?.intValue
        let validationCategory=config["validationCategory"] as? String
        SoulGolfDirectCacheWatchV3Diagnostics.record(stage:stage,code:code,route:route,httpStatus:status,operation:operation,errorDomain:errorDomain,errorCode:errorCode,validationCategory:validationCategory,attemptId:config["attemptId"] as? String,timestamp:timestamp)
        resolve(true)
    }
    @objc func deviceCacheWatchV3DiagnosticRead(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,member==Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String else{reject("GOLF_WATCH_V3_DIAGNOSTIC_CLOSED","Owner Development diagnostics unavailable.",nil);return}
        resolve(["events":SoulGolfDirectCacheWatchV3Diagnostics.read()])
    }
    @objc func deviceCacheExportOwnerMetadata(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,
              let accessToken=config["accessToken"] as? String,
              let publishableKey=config["publishableKey"] as? String else{reject("GOLF_METADATA_EXPORT_CLOSED","Verified owner metadata export unavailable.",nil);return}
        deviceCache.ownerEnrollmentExportData(accessToken:accessToken,publishableKey:publishableKey){[weak self] result in
            guard let self else{reject("GOLF_METADATA_EXPORT_CLOSED","Verified owner metadata export unavailable.",nil);return}
            switch result {
            case .failure: reject("GOLF_METADATA_EXPORT_CLOSED","Owner identity or Stony Ford receipt could not be verified. No file was created.",nil)
            case .success(let data): DispatchQueue.main.async {
                guard self.ownerFieldTestCacheEnabled,UIApplication.shared.applicationState == .active,
                      let presenter=self.ownerMetadataPresenter(),data.count<=65536 else{reject("GOLF_METADATA_EXPORT_CLOSED","Verified owner metadata export unavailable.",nil);return}
                var url=FileManager.default.temporaryDirectory.appendingPathComponent("Soulanova-Stony-Ford-owner-trust-metadata-"+UUID().uuidString+".json")
                do {
                    try data.write(to:url,options:[.atomic,.completeFileProtection])
                    try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
                    var values=URLResourceValues();values.isExcludedFromBackup=true;try url.setResourceValues(values)
                    let sheet=UIActivityViewController(activityItems:[url],applicationActivities:nil)
                    sheet.excludedActivityTypes=[.postToFacebook,.postToTwitter,.message,.mail,.print,.copyToPasteboard,.assignToContact,.saveToCameraRoll,.addToReadingList]
                    sheet.completionWithItemsHandler={_,completed,_,_ in
                        try? FileManager.default.removeItem(at:url)
                        if completed {resolve(["status":"exported"])} else {reject("GOLF_METADATA_EXPORT_CANCELLED","Export cancelled; temporary file removed.",nil)}
                    }
                    sheet.popoverPresentationController?.sourceView=presenter.view
                    presenter.present(sheet,animated:true)
                } catch { try? FileManager.default.removeItem(at:url);reject("GOLF_METADATA_EXPORT_CLOSED","Secure local export could not be prepared.",nil) }
            }
            }
        }
    }

    // V3 sends only signed metadata/digests to the owner-local issuer. The
    // native cache reader alone constructs the 18-hole Watch payload.
    @objc func deviceCacheWatchV3Snapshot(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled else{reject("GOLF_WATCH_V3_SNAPSHOT_OWNER_FIELD_GATE","Direct Watch authorization is unavailable.",nil);return}
        guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES" else{reject("GOLF_WATCH_V3_SNAPSHOT_DEVELOPMENT_CONFIGURATION","Direct Watch authorization is unavailable.",nil);return}
        guard let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner else{reject("GOLF_WATCH_V3_SNAPSHOT_MEMBER_CONTEXT","Direct Watch authorization is unavailable.",nil);return}
        guard let course=config["courseId"] as? String,let tee=config["teeId"] as? String else{reject("GOLF_WATCH_V3_SNAPSHOT_COURSE_SELECTION","Direct Watch authorization is unavailable.",nil);return}
        // A Watch can announce its signed installation proof just after the
        // phone foregrounds. Wait briefly for that existing proof; never create
        // or replace an identity, and keep every retry behind the same native
        // reachability/freshness/binding checks.
        func readSnapshot(_ attemptsRemaining:Int) {
            do{resolve(["holesSnapshotSHA256":try deviceCache.directV3SnapshotDigest(member:member,courseId:course,teeId:tee)])}
            catch let failure as SoulGolfDeviceCacheAccess.DirectWatchSnapshotFailure {
                guard failure.transientPairingReadiness,attemptsRemaining>0 else {
                    reject(failure.diagnosticCode,"The existing Stony Ford course access could not be verified.",nil);return
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(250)) { readSnapshot(attemptsRemaining - 1) }
            }
            catch{reject("GOLF_WATCH_V3_SNAPSHOT_UNCLASSIFIED","The existing Stony Ford course access could not be verified.",nil)}
        }
        readSnapshot(12)
    }
    /// Local-only Build 77 owner control. It runs the same native encrypted-cache
    /// read/schema validator as V3 preparation and intentionally has no access
    /// token input or calls to renewal, challenge, authorization, or Watch send.
    @objc func deviceCacheWatchV3ValidateSnapshot(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled else{reject("GOLF_WATCH_V3_SNAPSHOT_OWNER_FIELD_GATE","Snapshot validation is unavailable.",nil);return}
        guard let member=config["memberId"] as? String,ownerLocalSnapshotValidationAllowed(member:member) else{reject("GOLF_WATCH_V3_SNAPSHOT_DEVELOPMENT_CONFIGURATION","Snapshot validation is unavailable.",nil);return}
        guard let course=config["courseId"] as? String,let tee=config["teeId"] as? String else{reject("GOLF_WATCH_V3_SNAPSHOT_COURSE_SELECTION","Snapshot validation is unavailable.",nil);return}
        do{resolve(try deviceCache.directV3SnapshotValidation(member:member,courseId:course,teeId:tee))}
        catch let failure as SoulGolfDeviceCacheAccess.DirectWatchSnapshotFailure {
            reject(failure.diagnosticCode,"The existing Stony Ford course snapshot could not be verified.",nil)
        }
        catch{reject("GOLF_WATCH_V3_SNAPSHOT_UNCLASSIFIED","The existing Stony Ford course snapshot could not be verified.",nil)}
    }
    /// Internal member-flow preflight. It verifies the selected signed cache
    /// locally and returns only the digest needed by later round-bound Watch
    /// authorization. It performs no renewal, network request, or Watch send.
    @objc func deviceCacheValidateAuthorizedSnapshot(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,let member=config["memberId"] as? String,
              ownerLocalSnapshotValidationAllowed(member:member) else{reject("GOLF_WATCH_V3_SNAPSHOT_DEVELOPMENT_CONFIGURATION","Course details could not be verified on this iPhone.",nil);return}
        guard let course=config["courseId"] as? String,let tee=config["teeId"] as? String else{reject("GOLF_WATCH_V3_SNAPSHOT_COURSE_SELECTION","Course details could not be verified on this iPhone.",nil);return}
        do{resolve(try deviceCache.directV3ValidateLocalSnapshot(member:member,courseId:course,teeId:tee))}
        catch let failure as SoulGolfDeviceCacheAccess.DirectWatchSnapshotFailure {
            reject(failure.diagnosticCode,"Course details could not be verified on this iPhone.",nil)
        }
        catch{reject("GOLF_WATCH_V3_SNAPSHOT_UNCLASSIFIED","Course details could not be verified on this iPhone.",nil)}
    }
    @objc func deviceCacheWatchV3Challenge(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES",
              let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let token=config["accessToken"] as? String,let round=config["roundId"] as? String,
              let revision=(config["roundRevision"] as? NSNumber)?.int64Value,let course=config["courseId"] as? String,
              let tee=config["teeId"] as? String,let digest=config["holesSnapshotSHA256"] as? String else{reject("GOLF_WATCH_V3_CLOSED","Direct Watch challenge is unavailable.",nil);return}
        deviceCache.directV3Challenge(member:member,token:token,roundId:round,roundRevision:revision,courseId:course,teeId:tee,digest:digest){result in
            switch result{
            case .success(let value): resolve(value)
            case .failure(let error):
                if let failure=error as? SoulGolfDirectCacheWatchV3Transport.Failure {
                    switch failure {
                    case .serviceUnavailable: reject("GOLF_WATCH_V3_SERVICE_UNAVAILABLE","Development course authorization is temporarily unavailable. Your iPhone course and round remain saved; try again later.",nil)
                    case .authenticationRequired: reject("GOLF_WATCH_V3_AUTH_REQUIRED","Sign in to the enrolled account before starting Watch authorization.",nil)
                    case .sourceExpired: reject("GOLF_WATCH_V3_SOURCE_EXPIRED","Stony Ford authorization has expired. Refresh it through the approved course access flow before sending to Watch.",nil)
                    case .sourceRejected: reject("GOLF_WATCH_V3_SOURCE_REJECTED","Stony Ford source evidence could not be verified. No course data was sent.",nil)
                    case .closed: reject("GOLF_WATCH_V3_CHALLENGE_FAILED","Signed Development challenge was not verified.",nil)
                    }
                } else { reject("GOLF_WATCH_V3_CHALLENGE_FAILED","Signed Development challenge was not verified.",nil) }
            }
        }
    }
    /// Metadata-only profile/session renewal. This has its own Development
    /// gate; it cannot authorize a Watch packet or send course data.
    @objc func deviceCacheRenewV3Profile(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfProfileRenewalDevelopmentEnabled") as? String=="YES",
              let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let token=config["accessToken"] as? String,let round=config["roundId"] as? String,
              let revision=(config["roundRevision"] as? NSNumber)?.int64Value,let course=config["courseId"] as? String,
              let tee=config["teeId"] as? String,let digest=config["holesSnapshotSHA256"] as? String else{
            reject("GOLF_PROFILE_RENEWAL_CLOSED","Course access renewal is unavailable.",nil);return
        }
        deviceCache.directV3EnsureProfile(member:member,token:token,roundId:round,roundRevision:revision,courseId:course,teeId:tee,digest:digest){result in
            switch result{
            case .success: resolve(["status":"verified","providerRequests":0,"courseDataRead":false])
            case .failure: reject("GOLF_PROFILE_RENEWAL_FAILED","Course access could not be refreshed. Your saved round remains on this iPhone.",nil)
            }
        }
    }
    /// First-time-safe endpoint migration. This requires the existing enrolled
    /// mTLS identity and authenticated member, but no round, cache, acquisition
    /// envelope, provider policy, or Watch state.
    @objc func deviceCacheMigrateEnrollmentProfile(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        func gateError(_ operation:String,_ code:Int)->NSError{
            NSError(domain:"SoulGolfProfileMigration.NativeGate",code:code,userInfo:["soulGolfOperation":operation,"soulGolfErrorDomain":"SoulGolfProfileMigration.NativeGate","soulGolfErrorCode":code])
        }
        guard ownerFieldTestCacheEnabled else{let error=gateError("native_owner_field_build_gate",2001);reject("GOLF_PROFILE_MIGRATION_CLOSED","Device profile renewal is unavailable in this build.",error);return}
        guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfProfileRenewalDevelopmentEnabled") as? String=="YES" else{let error=gateError("native_profile_renewal_gate",2002);reject("GOLF_PROFILE_MIGRATION_CLOSED","Device profile renewal is unavailable in this build.",error);return}
        guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe" else{let error=gateError("native_development_project_binding",2003);reject("GOLF_PROFILE_MIGRATION_CLOSED","Device profile renewal is not configured for this Development account.",error);return}
        guard let member=config["memberId"] as? String,UUID(uuidString:member) != nil else{let error=gateError("authenticated_member_binding",2004);reject("GOLF_PROFILE_MIGRATION_CLOSED","Device profile renewal is not available for this account.",error);return}
        guard let token=config["accessToken"] as? String,!token.isEmpty else{let error=gateError("authenticated_bearer_missing",2005);reject("GOLF_PROFILE_MIGRATION_CLOSED","Sign in again to refresh this device profile.",error);return}
        deviceCache.migrateEndpointProfile(member:member,token:token){result in
            switch result{
            case .success:resolve(["status":"verified","providerRequests":0,"courseDataRead":false])
            case .failure(let error):
                let failure=SoulGolfProfileMigrationFailure.wrapping(error,operation:"native_profile_migration")
                reject("GOLF_PROFILE_MIGRATION_FAILED","Secure device profile renewal failed.",failure.bridgeError)
            }
        }
    }
    /// Normal Development member path: renew a currently stored signed profile,
    /// or create a first-time Secure Enclave enrollment when none exists. The
    /// first-time branch never calls profile migration and never reads course
    /// data. The server derives member identity and entitlement from the JWT.
    @objc func deviceCacheEnsureEnrollmentProfile(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        let diagnosticMember=config["memberId"] as? String
        if let diagnosticMember {
            SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:diagnosticMember,stage:"profile_state_check_started",code:"profile_state_check_started",route:"profile_renewal",operation:"device_enrollment_profile_state")
        }
        func deny(_ operation:String,_ code:Int,_ message:String){
            if let diagnosticMember {
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:diagnosticMember,stage:"profile_state_check_completed",code:"profile_state_check_rejected",route:"profile_renewal",operation:operation,errorDomain:"SoulGolfDeviceEnrollment.NativeGate",errorCode:code)
            }
            let error=NSError(domain:"SoulGolfDeviceEnrollment.NativeGate",code:code,userInfo:["soulGolfOperation":operation,"soulGolfErrorDomain":"SoulGolfDeviceEnrollment.NativeGate","soulGolfErrorCode":code])
            reject("GOLF_DEVICE_ENROLLMENT_UNAVAILABLE",message,error)
        }
        guard ownerFieldTestCacheEnabled,
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDeviceEnrollmentV3Enabled") as? String=="YES" else{
            deny("native_device_enrollment_v3_gate",2101,"Secure device setup is unavailable in this Development build.");return
        }
        guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil,
              config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
              let token=config["accessToken"] as? String,!token.isEmpty,token.utf8.count<=16384,
              UIApplication.shared.applicationState == .active else{
            deny("native_device_enrollment_member_or_session",2102,"Sign in again before setting up this device.");return
        }
        do{
            let enrollFresh:()->Void={ [weak self] in
                guard let self else{deny("device_enrollment_host_unavailable",2105,"Secure device setup could not complete. Your saved data is unchanged.");return}
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"enrollment_initiation_started",code:"first_time_enrollment",route:"profile_renewal",operation:"enrollment_preflight")
                self.gpsProvisioning.enrollFirstTime(member:member,project:"rhkaerduobytsmezllpe",accessToken:token){result in
                    switch result{
                    case .success(let value):
                        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"profile_state_check_completed",code:"first_time_profile_persisted",route:"profile_renewal",operation:"enrollment_profile_persistence")
                        resolve(value)
                    case .failure(let enrollmentError):
                        let error=SoulGolfEnrollmentNativeError.wrap(enrollmentError,operation:"enrollment_native_preparation")
                        let info=(error as NSError).userInfo
                        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_transport_failed",code:"enrollment_failed",route:"profile_renewal",httpStatus:info["soulGolfHTTPStatus"] as? Int,operation:info["soulGolfOperation"] as? String,errorDomain:info["soulGolfErrorDomain"] as? String,errorCode:info["soulGolfErrorCode"] as? Int,validationCategory:info["soulGolfValidationCategory"] as? String)
                        reject("GOLF_DEVICE_ENROLLMENT_FAILED","Secure device setup could not complete. Your account and saved rounds are unchanged.",error)
                    }
                }
            }
            if try gpsProvisioning.resumePendingRevokedEnrollmentRecovery(member:member,project:"rhkaerduobytsmezllpe"){
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"profile_state_check_completed",code:"revoked_recovery_pending",route:"profile_renewal",operation:"pending_revoked_enrollment_recovery")
                try deviceCache.invalidateEnrollmentContextPreservingPairing(member:member)
                enrollFresh()
                return
            }
            if try gpsProvisioning.hasEnrollmentProfile(member:member,project:"rhkaerduobytsmezllpe"){
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"profile_state_check_completed",code:"existing_profile_present",route:"profile_renewal",operation:"enrollment_existing_profile_check")
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"enrollment_initiation_started",code:"existing_profile_renewal",route:"profile_renewal",operation:"native_profile_migration")
                deviceCache.migrateEndpointProfile(member:member,token:token){result in
                    switch result{
                    case .success:
                        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"profile_state_check_completed",code:"existing_profile_renewed",route:"profile_renewal",operation:"native_profile_migration")
                        resolve(["status":"verified","mode":"existing-profile-renewal","providerRequests":0,"courseDataRead":false])
                    case .failure(let error):
                        let failure=SoulGolfProfileMigrationFailure.wrapping(error,operation:"existing_profile_renewal")
                        if failure.httpStatus==410 && failure.serverCode=="DEVICE_ENROLLMENT_REVOKED"{
                            do{
                                _ = try self.gpsProvisioning.resetServerRevokedDevelopmentEnrollment(member:member,project:"rhkaerduobytsmezllpe",httpStatus:410,serverCode:"DEVICE_ENROLLMENT_REVOKED")
                                try self.deviceCache.invalidateEnrollmentContextPreservingPairing(member:member)
                                enrollFresh()
                            }catch{
                                deny("revoked_device_recovery_failed",2106,"Secure device recovery could not complete. Your account and saved rounds are unchanged.")
                            }
                        }else{
                            reject("GOLF_PROFILE_MIGRATION_FAILED","Secure device profile renewal could not complete. Your rounds remain saved.",failure.bridgeError)
                        }
                    }
                }
            }else{
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"profile_state_check_completed",code:"profile_absent",route:"profile_renewal",operation:"enrollment_existing_profile_check")
                enrollFresh()
            }
        }catch{
            if let diagnosticMember {
                let nativeError=error as NSError
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:diagnosticMember,stage:"profile_state_check_completed",code:"profile_state_check_failed",route:"profile_renewal",operation:"device_enrollment_state_check",errorDomain:nativeError.domain,errorCode:nativeError.code)
            }
            deny("device_enrollment_state_check_failed",2104,"Secure device setup could not complete. Your account and saved rounds are unchanged.")
        }
    }
    @objc func deviceCacheVerifyWatchV3Challenge(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let round=config["roundId"] as? String,let revision=(config["roundRevision"] as? NSNumber)?.int64Value,
              let course=config["courseId"] as? String,let tee=config["teeId"] as? String,let digest=config["holesSnapshotSHA256"] as? String,
              let challenge=config["signedChallenge"] as? [String:Any] else{resolve(false);return}
        do{resolve(try deviceCache.directV3VerifyChallenge(member:member,roundId:round,roundRevision:revision,courseId:course,teeId:tee,digest:digest,signedChallenge:challenge))}catch{resolve(false)}
    }
    @objc func deviceCacheCreateWatchV3Proof(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let round=config["roundId"] as? String,let revision=(config["roundRevision"] as? NSNumber)?.int64Value,
              let course=config["courseId"] as? String,let tee=config["teeId"] as? String,let digest=config["holesSnapshotSHA256"] as? String,
              let challenge=config["signedChallenge"] as? [String:Any] else{reject("GOLF_WATCH_V3_PROOF_FAILED","Device-bound proof could not be created.",nil);return}
        do{resolve(try deviceCache.directV3CreateProof(member:member,roundId:round,roundRevision:revision,courseId:course,teeId:tee,digest:digest,signedChallenge:challenge))}
        catch{reject("GOLF_WATCH_V3_PROOF_FAILED","Device-bound proof could not be created.",nil)}
    }
    @objc func deviceCacheAuthorizeWatchV3(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let token=config["accessToken"] as? String,let round=config["roundId"] as? String,
              let revision=(config["roundRevision"] as? NSNumber)?.int64Value,let course=config["courseId"] as? String,
              let tee=config["teeId"] as? String,let digest=config["holesSnapshotSHA256"] as? String,
              let challenge=config["signedChallenge"] as? [String:Any],let proof=config["phoneProof"] as? [String:Any] else{reject("GOLF_WATCH_V3_AUTHORIZATION_FAILED","Direct Watch authorization could not be verified.",nil);return}
        deviceCache.directV3Authorize(member:member,token:token,roundId:round,roundRevision:revision,courseId:course,teeId:tee,digest:digest,signedChallenge:challenge,phoneProof:proof){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_WATCH_V3_AUTHORIZATION_FAILED","Signed Watch authorization was not issued or verified.",nil)}}
    }
    @objc func deviceCacheVerifyWatchV3Authorization(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let round=config["roundId"] as? String,let revision=(config["roundRevision"] as? NSNumber)?.int64Value,
              let course=config["courseId"] as? String,let tee=config["teeId"] as? String,let digest=config["holesSnapshotSHA256"] as? String,
              let signed=config["signedAuthorization"] as? [String:Any],let context=config["context"] as? [String:Any] else{resolve(false);return}
        do{resolve(try deviceCache.directV3VerifyAuthorization(member:member,roundId:round,roundRevision:revision,courseId:course,teeId:tee,digest:digest,signedAuthorization:signed,context:context))}catch{resolve(false)}
    }
    @objc func deviceCacheSendAuthorizedWatchV3(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard ownerFieldTestCacheEnabled,let member=config["memberId"] as? String,let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
              let round=config["roundId"] as? String,let course=config["courseId"] as? String,let tee=config["teeId"] as? String,
              let digest=config["holesSnapshotSHA256"] as? String,let signed=config["signedAuthorization"] as? [String:Any],
              let proof=config["phoneProof"] as? [String:Any],let context=config["context"] as? [String:Any] else{resolve(["accepted":false,"reason":"direct-v3-context-invalid"]);return}
        deviceCache.directV3Send(member:member,roundId:round,courseId:course,teeId:tee,digest:digest,signedAuthorization:signed,phoneProof:proof,context:context){result in switch result{case .success(let value):resolve(value);case .failure:resolve(["accepted":false,"reason":"direct-v3-cache-or-identity-invalid"])}}
    }
    private func ownerMetadataPresenter()->UIViewController?{
        var controller=UIApplication.shared.connectedScenes.compactMap{$0 as? UIWindowScene}.flatMap{$0.windows}.first{$0.isKeyWindow}?.rootViewController
        while let next=controller?.presentedViewController{controller=next}
        return controller
    }
#endif
    @objc func deviceCacheWatchBinding(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
        guard config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let id=config["publicId"] as? String,let hole=config["holeNumber"] as? Int,let round=config["roundId"] as? String,let sequence=config["sequence"] as? Int else{reject("GOLF_WATCH_BINDING_CLOSED","Watch source binding unavailable",nil);return}
        deviceCache.watchBinding(member:member,token:token,publicId:id,hole:hole,roundId:round,sequence:sequence){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_WATCH_BINDING_CLOSED","Verified paired Watch source is unavailable",nil)}}
        #else
        reject("GOLF_WATCH_BINDING_CLOSED","Development only",nil)
        #endif
    }
    @objc func deviceCacheCreateScorecardProof(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        guard ownerFieldTestCacheEnabled,
              config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
              let ownerUUID=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
              let member=config["memberId"] as? String,member==ownerUUID,
              config["publicId"] as? String == "2XS4FGGP",
              let challenge=config["signedChallenge"] as? [String:Any] else{
            reject("GOLF_SCORECARD_PROOF_CLOSED","Authorized device-local scorecard proof unavailable.",nil);return
        }
        do{resolve(try deviceCache.createDeviceLocalScorecardProof(member:member,publicId:"2XS4FGGP",signedChallenge:challenge))}
        catch{reject("GOLF_SCORECARD_PROOF_CLOSED","The selected scorecard proof failed cache, identity, challenge, or expiry validation.",nil)}
        #else
        reject("GOLF_SCORECARD_PROOF_CLOSED","Owner-field Development proof generation is unavailable.",nil)
        #endif
    }
    @objc func deviceCacheReadWatchPairingIdentity(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        guard ownerFieldTestCacheEnabled,
              config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil else{
            reject("GOLF_WATCH_PAIRING_CLOSED","Owner-field Watch pairing is unavailable.",nil);return
        }
        do{resolve(try deviceCache.watchPairingEnrollmentIdentity(member:member))}
        catch{reject("GOLF_WATCH_PAIRING_CLOSED","The enrolled Development device identity could not be verified.",nil)}
        #else
        reject("GOLF_WATCH_PAIRING_CLOSED","Owner-field Development pairing is unavailable.",nil)
        #endif
    }
    @objc func deviceCacheCreateWatchPairingAttestation(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        guard ownerFieldTestCacheEnabled,
              config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil,
              let challenge=config["signedChallenge"] as? [String:Any] else{
            resolve(["status":"diagnostic","stage":"native-context","code":"native-attestation-context-unavailable"]);return
        }
        do { resolve(try deviceCache.createWatchPairingAttestation(member:member,signedChallenge:challenge)) }
        catch let error as SoulGolfDeviceCacheAccess.WatchPairingAttestationFailure {
            let diagnostic=error.diagnostic
            resolve(["status":"diagnostic","stage":diagnostic.stage,"code":diagnostic.code])
        }
        catch { resolve(["status":"diagnostic","stage":"native-execution","code":"native-attestation-execution-failed"]) }
        #else
        resolve(["status":"diagnostic","stage":"native-context","code":"native-attestation-context-unavailable"])
        #endif
    }
    @objc func deviceCacheSendWatch(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
        guard config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,let token=config["accessToken"] as? String,
              let publicId=config["publicId"] as? String,let hole=config["holeNumber"] as? Int,
              let round=config["roundId"] as? String,let sequence=config["sequence"] as? Int,
              let session=WCSession.isSupported() ? WCSession.default : nil else{
            reject("GOLF_WATCH_UNAVAILABLE","Development Watch delivery is unavailable.",nil);return
        }
        guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDerivedWatchEnabled") as? String == "YES",
              session.activationState == .activated,session.isPaired,session.isWatchAppInstalled,session.isReachable else{
            reject("GOLF_WATCH_UNAVAILABLE","Paired Watch is not ready for this hole.",nil);return
        }
        let selection=config["selection"] as? [String:Any]
        if let selection,selection["holeNumber"] as? Int != hole{reject("GOLF_WATCH_SELECTION","Selected hole did not match.",nil);return}
        let prepare:[String:Any] = ["type":"soulgolf-derived-watch-prepare-v1","roundId":round,"publicId":publicId,"holeNumber":hole]
        session.sendMessage(prepare,replyHandler:{[weak self] answer in
            guard let self,answer["accepted"] as? Bool == true,
                  SoulGolfPairedWatch.receive(answer,session:session),
                  let pair=SoulGolfPairedWatch.current(),pair.roundId==round,pair.publicId==publicId,pair.holeNumber==hole else{
                reject("GOLF_WATCH_CHALLENGE","The Watch did not approve this selected hole.",nil);return
            }
            self.deviceCache.issueWatchPacket(member:member,token:token,publicId:publicId,hole:hole,roundId:round,sequence:sequence,selection:selection){result in
                switch result{
                case .failure:reject("GOLF_WATCH_PERMISSION","The Watch course view could not be authorized.",nil)
                case .success(let value):self.sendWatchPacket(value.0,holeNumber:hole,session:session,resolve:resolve,reject:reject)
                }
            }
        },errorHandler:{_ in reject("GOLF_WATCH_CHALLENGE","The paired Watch did not respond.",nil)})
        #else
        reject("GOLF_WATCH_UNAVAILABLE","Development Watch delivery is unavailable.",nil)
        #endif
    }
    #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
    private func sendWatchPacket(_ packet:Data,holeNumber:Int,session:WCSession,resolve:@escaping RCTPromiseResolveBlock,reject:@escaping RCTPromiseRejectBlock){
        guard !packet.isEmpty,packet.count<=1_650_000,session.activationState == .activated,session.isReachable else{reject("GOLF_WATCH_UNAVAILABLE","Watch connection was lost before delivery.",nil);return}
        let batch=UUID().uuidString.lowercased(),digest=SoulGolfDerivedWatchPermission.digest(packet),size=32_768,total=(packet.count+size-1)/size
        guard (1...52).contains(total) else{reject("GOLF_WATCH_SIZE","The permitted hole view exceeded its transfer limit.",nil);return}
        func send(_ index:Int){
            guard index<total,session.activationState == .activated,session.isReachable else{reject("GOLF_WATCH_UNAVAILABLE","Watch connection was lost during delivery.",nil);return}
            let start=index*size,end=min(packet.count,start+size),header=Data("SGW1:\(batch):\(index):\(total):\(digest)\n".utf8)
            var body=header;body.append(packet[start..<end])
            session.sendMessageData(body,replyHandler:{ack in
                guard let receipt=try? JSONSerialization.jsonObject(with:ack) as? [String:Any],receipt["accepted"] as? Bool == true else{reject("GOLF_WATCH_RECEIPT","The Watch rejected the selected-hole transfer.",nil);return}
                if index+1<total{guard receipt["committed"] as? Bool == false,receipt["nextIndex"] as? Int==index+1 else{reject("GOLF_WATCH_RECEIPT","The Watch transfer receipt was incomplete.",nil);return};send(index+1)}
                else{guard receipt["committed"] as? Bool == true,receipt["reason"] as? String=="verified-and-persisted" else{reject("GOLF_WATCH_RECEIPT","The Watch did not confirm saving the permitted hole view.",nil);return};resolve(["accepted":true,"status":"verified-and-persisted","holeNumber":holeNumber])}
            },errorHandler:{_ in reject("GOLF_WATCH_RECEIPT","The Watch transfer was interrupted. No provider retry was made.",nil)})
        }
        send(0)
    }
    #endif
    @objc func deviceCacheCommit(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        #if DEBUG
        guard let member=config["memberId"] as? String,let acquisition=config["signedAcquisition"] as? [String:Any],let normalized=config["normalizedJSON"] as? String else{reject("GOLF_CACHE_CLOSED","Saved course unavailable",nil);return}
        do{resolve(try deviceCache.commit(member:member,acquisition:acquisition,normalized:normalized))}catch{reject("GOLF_CACHE_CLOSED","Course cache provenance could not be verified",nil)}
        #else
        reject("GOLF_CACHE_CLOSED","Development only",nil)
        #endif
    }
    @objc func deviceCacheSelect(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        #if DEBUG
        let cacheAccessEnabled = true
        #else
        let cacheAccessEnabled = ownerFieldTestCacheEnabled
        #endif
        guard cacheAccessEnabled else{reject("GOLF_CACHE_CLOSED","Saved course access unavailable",nil);return}
        guard let member=config["memberId"] as? String,let id=config["publicId"] as? String,let selection=config["selection"] as? [String:Any] else{reject("GOLF_CACHE_CLOSED","Selection unavailable",nil);return}
        do{try deviceCache.select(member:member,publicId:id,selection:selection);resolve(true)}catch{reject("GOLF_CACHE_CLOSED","Selection was not saved",nil)}
    }
    @objc func deviceCacheClear(_ resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){deviceCache.clear();resolve(true)}
    @objc func constantsToExport() -> [AnyHashable:Any]! {
        #if DEBUG
        var values:[AnyHashable:Any] = ["supportedCompleteCourseDiscoveryProviders":["OpenGolf","SoulanovaVerifiedDirectory"]]
        if Bundle.main.object(forInfoDictionaryKey:"SoulGolfDeviceCacheEnabled") as? Bool == true {values["deviceCourseCacheVersion"]="soulgolf.device-course-cache.v1"}
        return values
        #else
        return ownerFieldTestCacheEnabled && Bundle.main.object(forInfoDictionaryKey:"SoulGolfDeviceCacheEnabled") as? Bool == true ? ["deviceCourseCacheVersion":"soulgolf.device-course-cache.v1"] : [:]
        #endif
    }
    @objc static func requiresMainQueueSetup() -> Bool { false }
    @objc func begin(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        #if DEBUG
        guard config["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe", let origin = config["origin"] as? String, let deadline = config["until"] as? Double, deadline.isFinite else { reject("GOLF_CLOSED","Development delivery unavailable",nil); return }
        do { let publicKey = try transport.begin(origin: origin, until: Date(timeIntervalSince1970: deadline / 1000), development: true, scopeClass: config["scopeClass"] as? String ?? "SYNTHETIC", memberId:config["memberId"] as? String); resolve(["installationPublicKey":publicKey]) } catch { reject("GOLF_CLOSED","Development delivery unavailable",nil) }
        #else
        reject("GOLF_CLOSED","Development delivery unavailable",nil)
        #endif
    }
    @objc func request(_ config: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        #if DEBUG
        guard let token = config["accessToken"] as? String, let body = config["body"] as? String, let grant = config["grantId"] as? String else { reject("GOLF_CLOSED","Delivery unavailable",nil); return }
        transport.request(accessToken:token,body:body,grantId:grant) { result in
            switch result { case .success(let value): resolve(["status":200,"body":value.0,"headers":value.1]); case .failure: reject("GOLF_DELIVERY","Delivery unavailable; no retry",nil) }
        }
        #else
        reject("GOLF_CLOSED","Development delivery unavailable",nil)
        #endif
    }
    @objc func enroll(_ config: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        #if DEBUG
        guard let token = config["accessToken"] as? String, let pairing = config["pairingCode"] as? String else { reject("GOLF_CLOSED","Enrollment unavailable",nil); return }
        transport.enroll(accessToken:token,pairingCode:pairing) { result in
            switch result { case .success(let value): resolve(["status":200,"body":value.0,"headers":value.1]); case .failure: reject("GOLF_ENROLLMENT","Enrollment unavailable; no retry",nil) }
        }
        #else
        reject("GOLF_CLOSED","Development enrollment unavailable",nil)
        #endif
    }
    @objc func device(_ config: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        #if DEBUG
        guard let token=config["accessToken"] as? String, let action=config["action"] as? String else { reject("GOLF_CLOSED","Connection unavailable",nil);return }
        transport.device(action:action,accessToken:token,pairingCode:config["pairingCode"] as? String) { result in
            switch result { case .success(let value):resolve(["status":200,"body":value.0,"headers":value.1]);case .failure(let error):
                let code:String
                switch error as? SoulGolfTransientHTTPS.Failure { case .enrollmentRequired:code="GOLF_ENROLLMENT_REQUIRED";case .expired:code="GOLF_EXPIRED";case .revoked:code="GOLF_REVOKED";case .signedOut:code="GOLF_SIGNED_OUT";default:code="GOLF_DISCONNECTED" }
                reject(code,"Development connection unavailable",nil)
            }
        }
        #else
        reject("GOLF_CLOSED","Development connection unavailable",nil)
        #endif
    }
    @objc func gpsShareEnrollment(_ config: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard let member = config["memberId"] as? String, let project = config["developmentProjectRef"] as? String else { reject("GOLF_GPS_CLOSED", "Enrollment unavailable", nil); return }
        gpsProvisioning.createLocalRequest(member: member, project: project) { result in switch result { case .success(let shared): resolve(shared); case .failure: reject("GOLF_GPS_ENROLLMENT", "Public enrollment request unavailable", nil) } }
    }
    @objc func gpsImportEnrollment(_ config: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard let member = config["memberId"] as? String, let project = config["developmentProjectRef"] as? String else { reject("GOLF_GPS_CLOSED", "Enrollment unavailable", nil); return }
        gpsProvisioning.importProfile(member: member, project: project) { result in switch result { case .success(let imported): resolve(imported); case .failure: reject("GOLF_GPS_ENROLLMENT", "Public provisioning import unavailable", nil) } }
    }
    @objc func gpsPrepare(_ config: NSDictionary, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard let member = config["memberId"] as? String, let project = config["developmentProjectRef"] as? String else { reject("GOLF_GPS_CLOSED", "Native GPS review unavailable", nil); return }
        do { resolve(try gpsTransport.prepare(memberId: member, project: project)) } catch { let code = (error as? SoulGolfGPSHTTPS.Failure) == .reviewExpired ? "GOLF_GPS_REVIEW_EXPIRED" : "GOLF_GPS_ENROLLMENT_REQUIRED"; reject(code, "Native review unavailable; device identity retained", nil) }
    }
    @objc func gpsCoursePrepare(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",let course=config["course"] as? [String:Any] else{reject("GOLF_COURSE_CLOSED","Course unavailable",nil);return}
        courseTransport.prepare(member:member,token:token,course:course){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_CLOSED","Secure course delivery unavailable",nil)}}
    }
    @objc func gpsCourseDiscover(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let query=config["query"] as? [String:Any] else{reject("GOLF_COURSE_CLOSED","Discovery unavailable",nil);return}
        courseTransport.discover(member:member,token:token,query:query){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_DISCOVERY","Course search unavailable",nil)}}
    }
    @objc func gpsCourseReceive(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let ticket=config["ticket"] as? String else{reject("GOLF_COURSE_CLOSED","Course unavailable",nil);return}
        courseTransport.receive(member:member,token:token,ticket:ticket){result in switch result{case .success(let value):resolve(value);case .failure(let error):let code=(error as? SoulGolfCourseGeometry.Failure)?.rawValue ?? "GOLF_COURSE_DELIVERY";reject(code,"Course delivery did not complete at "+code+". No automatic retry.",nil)}}
    }
    @objc func gpsCourseStatus(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let ticket=config["ticket"] as? String else{reject("GOLF_COURSE_CLOSED","Status unavailable",nil);return}
        courseTransport.status(member:member,token:token,ticket:ticket){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_STATUS","Course status unavailable",nil)}}
    }
    @objc func gpsCourseClear(_ resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){courseTransport.clear();resolve(true)}
    @objc func completeCoursePrepare(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if DEBUG
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",let course=config["course"] as? [String:Any] else{reject("GOLF_COURSE_CLOSED","Course unavailable",nil);return}
        completeTransport.prepare(member:member,token:token,course:course){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_CLOSED","Secure course delivery unavailable",nil)}}
        #elseif SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        guard ownerFieldTestCacheEnabled, let member=developmentCustomerMember(config),let token=config["accessToken"] as? String,
              config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",let course=config["course"] as? [String:Any] else{reject("GOLF_COURSE_CLOSED","Owner-field course acquisition is unavailable.",nil);return}
        completeTransport.prepare(member:member,token:token,course:course){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_CLOSED","Signed Development course acquisition is unavailable.",nil)}}
        #else
        reject("GOLF_COURSE_CLOSED","Course acquisition is not available in this build.",nil)
        #endif
    }
    @objc func completeCourseReceive(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if DEBUG
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let ticket=config["ticket"] as? String else{reject("GOLF_COURSE_CLOSED","Course unavailable",nil);return}
        completeTransport.receive(member:member,token:token,ticket:ticket){result in switch result{case .success(let value):resolve(value);case .failure(let error):let code=(error as? SoulGolfCourseGeometry.Failure)?.rawValue ?? "GOLF_COURSE_DELIVERY";reject(code,"Course delivery did not complete at "+code+". No automatic retry.",nil)}}
        #elseif SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        guard ownerFieldTestCacheEnabled,let member=developmentCustomerMember(config),let token=config["accessToken"] as? String,let ticket=config["ticket"] as? String else{reject("GOLF_COURSE_CLOSED","Owner-field course acquisition is unavailable.",nil);return}
        completeTransport.receive(member:member,token:token,ticket:ticket){result in switch result{case .success(let value):resolve(value);case .failure(let error):let code=(error as? SoulGolfCourseGeometry.Failure)?.rawValue ?? "GOLF_COURSE_DELIVERY";reject(code,"Course delivery did not complete at "+code+". No automatic retry.",nil)}}
        #else
        reject("GOLF_COURSE_CLOSED","Course acquisition is not available in this build.",nil)
        #endif
    }
    @objc func completeCourseStatus(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        #if DEBUG
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String,let ticket=config["ticket"] as? String else{reject("GOLF_COURSE_CLOSED","Status unavailable",nil);return}
        completeTransport.status(member:member,token:token,ticket:ticket){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_STATUS","Course status unavailable",nil)}}
        #elseif SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
        guard ownerFieldTestCacheEnabled,let member=developmentCustomerMember(config),let token=config["accessToken"] as? String,let ticket=config["ticket"] as? String else{reject("GOLF_COURSE_CLOSED","Owner-field course status is unavailable.",nil);return}
        completeTransport.status(member:member,token:token,ticket:ticket){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_COURSE_STATUS","Course status unavailable",nil)}}
        #else
        reject("GOLF_COURSE_CLOSED","Course status is not available in this build.",nil)
        #endif
    }
    /// Normal authenticated member acquisition. Authorization comes from the
    /// Supabase bearer token and server membership check; no enrollment profile,
    /// owner approval, local signed policy, or client certificate is required.
    @objc func memberCourseV2Acquire(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil,
              let token=config["accessToken"] as? String,let publicId=config["publicId"] as? String,
              let requestId=config["requestId"] as? String else{reject("GOLF_MEMBER_COURSE_CONTEXT","Sign in to load this course.",nil);return}
        let discoveryReceipt=config["discoveryReceipt"] as? NSDictionary
        memberCourseV2.acquire(member:member,accessToken:token,publicId:publicId,requestId:requestId,discoveryReceipt:discoveryReceipt){result in
            DispatchQueue.main.async{switch result{case .success(let value):resolve(value);case .failure(let error):
                let status=(error as? SoulGolfMemberCourseAcquisitionV2.Failure).flatMap{if case .http(let value)=$0{return value};return nil}
                reject(status.map{"GOLF_MEMBER_COURSE_HTTP_\($0)"} ?? "GOLF_MEMBER_COURSE_UNAVAILABLE","Course details could not be loaded. No automatic retry was made.",nil)
            }}
        }
    }
    @objc func memberCourseV2Store(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil,let publicId=config["publicId"] as? String,
              let requestId=config["requestId"] as? String,
              let body=config["body"] as? String,let receipt=config["sourceReceipt"] as? String,
              let peer=config["peerCertificateDERBase64"] as? String else{reject("GOLF_MEMBER_COURSE_CACHE_CONTEXT","Encrypted course cache is unavailable.",nil);return}
        do{resolve(try memberCourseV2.store(member:member,publicId:publicId,requestId:requestId,rawBody:body,sourceReceipt:receipt,peerCertificateDERBase64:peer))}
        catch{reject("GOLF_MEMBER_COURSE_CACHE_REJECTED","Course source verification or encrypted cache storage failed.",nil)}
    }
    @objc func memberCourseV2Open(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
              let member=config["memberId"] as? String,UUID(uuidString:member) != nil,let publicId=config["publicId"] as? String else{reject("GOLF_MEMBER_COURSE_CACHE_CONTEXT","Saved course access is unavailable.",nil);return}
        do{resolve(try memberCourseV2.open(member:member,publicId:publicId))}
        catch{reject("GOLF_MEMBER_COURSE_CACHE_INVALID","Saved course data could not be verified.",nil)}
    }
    private func memberCourseV2SourceID(_ value:Any?)->String? {
        if let value=value as? String,!value.isEmpty,value.utf8.count<=150{return value}
        guard let number=value as? NSNumber,CFGetTypeID(number) != CFBooleanGetTypeID(),number.doubleValue.isFinite,
              number.doubleValue.rounded()==number.doubleValue,number.doubleValue>0,number.doubleValue<=9_007_199_254_740_991 else{return nil}
        return String(number.int64Value)
    }
    private func memberCourseV2Number(_ value:Any?)->Double? {
        guard let number=value as? NSNumber,CFGetTypeID(number) != CFBooleanGetTypeID(),number.doubleValue.isFinite else{return nil};return number.doubleValue
    }
    private func memberCourseV2Coordinate(_ latitude:Double,_ longitude:Double)->Bool {
        // The signed source receipt binds the selected course and every source
        // coordinate. Validate geographic ranges here; do not impose a fixed
        // two-course regional fence on supported provider courses worldwide.
        latitude.isFinite && longitude.isFinite && (-90...90).contains(latitude) && (-180...180).contains(longitude)
    }
    private func memberCourseV2FairwayMapperThumbnailValid(_ value:Any,publicId:String,holeNumber:Int,now:Int64)->Bool {
        let baseKeys:Set<String>=["courseId","sourceSHA256","sourceURL","attribution","scope","fetchedAt","expiresAt","shapes"]
        guard let row=value as? [String:Any],
              row["courseId"] as? String==publicId,row["sourceURL"] as? String=="https://api.fairwaymapper.com/api/interpreter",
              let hash=row["sourceSHA256"] as? String,hash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
              let attribution=row["attribution"] as? String,attribution.contains("OpenStreetMap contributors"),attribution.contains("ODbL"),
              let scope=row["scope"] as? String,
              (scope=="active-hole" ? Set(row.keys)==baseKeys.union(["holeNumber"]) && row["holeNumber"] as? Int==holeNumber :
                ["hole-one","course-overview"].contains(scope) && Set(row.keys)==baseKeys),
              let fetched=row["fetchedAt"] as? Int64,fetched>0,fetched<=now,
              let expires=row["expiresAt"] as? Int64,expires>now,
              let shapes=row["shapes"] as? [[String:Any]],(1...80).contains(shapes.count) else{return false}
        var total=0
        for shape in shapes {
            guard Set(shape.keys)==Set(["kind","closed","points"]),let kind=shape["kind"] as? String,!kind.isEmpty,kind.utf8.count<=64,
                  let closed=shape["closed"] as? Bool,let points=shape["points"] as? [[String:Any]],
                  (closed ? (4...4096).contains(points.count):(2...4096).contains(points.count)) else{return false}
            var values:[(Double,Double)]=[]
            for point in points {
                guard Set(point.keys)==Set(["latitude","longitude"]),let lat=memberCourseV2Number(point["latitude"]),let lon=memberCourseV2Number(point["longitude"]),(-90...90).contains(lat),(-180...180).contains(lon) else{return false}
                values.append((lat,lon))
            }
            if closed,let first=values.first,let last=values.last,(first.0 != last.0 || first.1 != last.1){return false}
            total+=points.count;if total>6000{return false}
        }
        return true
    }
    /// Bind the JS projection back to the exact receipt-verified source body.
    /// This prevents a well-formed but caller-invented map from riding a valid receipt.
    private func memberCourseV2ProjectionMatchesSource(_ hole:[String:Any],body:String,publicId:String,courseId:String,teeId:String,holeNumber:Int)->Bool {
        guard let bodyData=body.data(using:.utf8),bodyData.count<=8*1024*1024,
              let root=try? JSONSerialization.jsonObject(with:bodyData) as? [String:Any],root["publicId"] as? String==publicId,
              let roots=root["holes"] as? [[String:Any]],roots.count<=500,
              let holeID=(hole["holeId"] as? NSNumber).flatMap({CFGetTypeID($0) != CFBooleanGetTypeID() && $0.doubleValue.rounded()==$0.doubleValue ? $0.intValue:nil}),holeID>0,
              roots.filter({memberCourseV2SourceID($0["holeId"])==String(holeID)}).count==1,
              let rootHole=roots.first(where:{memberCourseV2SourceID($0["holeId"])==String(holeID)}),
              memberCourseV2SourceID(rootHole["holeNumber"])==String(holeNumber),
              let courses=root["courses"] as? [[String:Any]],courses.count<=64,
              courses.filter({memberCourseV2SourceID($0["courseId"])==courseId}).count==1,
              let course=courses.first(where:{memberCourseV2SourceID($0["courseId"])==courseId}),
              let tees=course["tees"] as? [[String:Any]],tees.count<=100,
              tees.filter({memberCourseV2SourceID($0["teeId"])==teeId}).count==1,
              let tee=tees.first(where:{memberCourseV2SourceID($0["teeId"])==teeId}),
              let teeName=tee["teeName"] as? String,teeName==(hole["teeName"] as? String),
              let courseName=root["name"] as? String,courseName==(hole["courseName"] as? String) else{return false}
        let teeRows=tee["holes"] as? [[String:Any]] ?? []
        guard teeRows.count<=72,teeRows.filter({memberCourseV2SourceID($0["holeId"])==String(holeID)}).count<=1 else{return false}
        let teeHole=teeRows.first(where:{memberCourseV2SourceID($0["holeId"])==String(holeID)})
        func fact(_ field:String,limit:Double)->Double?{
            func valid(_ row:[String:Any]?)->Double? {
                guard let number=row.flatMap({memberCourseV2Number($0[field])}),number>0,number<=limit,number.rounded()==number else{return nil};return number
            }
            return valid(teeHole) ?? valid(rootHole)
        }
        for (payload,source,limit) in [("par","par",10.0),("handicap","allocation",18.0),("publishedDistance","yardage",100_000.0)] {
            let actual=memberCourseV2Number(hole[payload]),expected=fact(source,limit:limit)
            if let actual{guard actual==expected else{return false}}else if expected != nil{return false}
        }
        guard hole["publishedUnit"] as? String=="provider-unconfirmed",
              let actualRefs=hole["references"] as? [String:[String:Double]],
              Set(actualRefs.keys).isSubset(of:["tee-reference","approach-reference","green-reference"]) else{return false}
        let sourceRows=(teeHole.map{[$0]} ?? [])+[rootHole]
        for (role,field) in [("tee-reference","teeGPSCoordinate"),("approach-reference","approachGPSCoordinate"),("green-reference","greenGPSCoordinate")] {
            let expected=sourceRows.compactMap{row->(Double,Double)? in
                guard let point=row[field] as? [String:Any],let lat=memberCourseV2Number(point["latitude"]),let lon=memberCourseV2Number(point["longitude"]),
                      self.memberCourseV2Coordinate(lat,lon) else{return nil};return(lat,lon)
            }.first
            if let actual=actualRefs[role]{guard let expected,actual["latitude"]==expected.0,actual["longitude"]==expected.1 else{return false}}
            else if expected != nil{return false}
        }
        // Optional outlines can be omitted as a whole to fit the transport.
        // Required facts and every reference above still match the signed source.
        if let detail=hole["chainDetail"]{
            return detail as? String=="omitted-size" && (hole["chains"] as? [[String:Any]])?.isEmpty==true
        }
        var gps=root["gpsItems"] as? [[String:Any]] ?? []
        if let encoded=root["data"] as? String,!encoded.isEmpty {
            guard encoded.utf8.count<=8*1024*1024,let packed=Data(base64Encoded:encoded+String(repeating:"=",count:(4-encoded.count%4)%4)),
                  let inflated=try? SoulGolfCourseGeometry.inflate(packed),let decoded=try? SoulGolfCourseGeometry.json(inflated) as? [[String:Any]],decoded.count<=2_000 else{return false};gps=decoded
        }
        guard gps.count<=2_000,let chains=hole["chains"] as? [[String:Any]],chains.count<=256 else{return false}
        let acceptedKinds=SoulGolfDerivedHoleView.kinds
        var actualKeys=Set<String>(),pointTotal=0
        for chain in chains {
            guard let key=chain["key"] as? String,actualKeys.insert(key).inserted,
                  let kind=chain["kind"] as? String,acceptedKinds.contains(kind) else{return false}
            let parts=key.split(separator:":",omittingEmptySubsequences:false)
            guard parts.count==2,let itemIndex=Int(parts[0]),let shapeIndex=Int(parts[1]),itemIndex>=0,itemIndex<gps.count,shapeIndex>=0 else{return false}
            let source=gps[itemIndex]
            guard memberCourseV2SourceID(source["holeId"])==String(holeID),source["gpsType"] as? String==kind,
                  let shapes=source["shapes"] as? [[Any]],shapes.count<=32,shapeIndex<shapes.count,
                  let sourcePoints=shapes[shapeIndex] as? [[String:Any]],(2...256).contains(sourcePoints.count),
                  let sentPoints=chain["points"] as? [[String:Double]],sentPoints.count==sourcePoints.count else{return false}
            pointTotal+=sourcePoints.count;guard pointTotal<=16_384 else{return false}
            var coords:[(Double,Double)]=[]
            for point in sourcePoints {
                guard let lat=memberCourseV2Number(point["latitude"]),let lon=memberCourseV2Number(point["longitude"]),
                      memberCourseV2Coordinate(lat,lon) else{return false}
                coords.append((lat,lon))
            }
            guard coords.dropFirst().contains(where:{$0.0 != coords[0].0 || $0.1 != coords[0].1}) else{return false}
            for index in coords.indices where sentPoints[index]["latitude"] != coords[index].0 || sentPoints[index]["longitude"] != coords[index].1{return false}
        }
        var expectedKeys=Set<String>()
        for (index,source) in gps.enumerated() where memberCourseV2SourceID(source["holeId"])==String(holeID) {
            guard let kind=source["gpsType"] as? String,acceptedKinds.contains(kind),let shapes=source["shapes"] as? [[Any]],shapes.count<=32 else{continue}
            for (shapeIndex,shape) in shapes.enumerated() {
                guard let points=shape as? [[String:Any]],(2...256).contains(points.count) else{continue}
                let valid=points.allSatisfy{p in guard let lat=memberCourseV2Number(p["latitude"]),let lon=memberCourseV2Number(p["longitude"]) else{return false};return memberCourseV2Coordinate(lat,lon)}
                if valid,points.dropFirst().contains(where:{p in guard let lat=memberCourseV2Number(p["latitude"]),let lon=memberCourseV2Number(p["longitude"]),let firstLat=memberCourseV2Number(points[0]["latitude"]),let firstLon=memberCourseV2Number(points[0]["longitude"]) else{return false};return lat != firstLat || lon != firstLon}){expectedKeys.insert("\(index):\(shapeIndex)")}
            }
        }
        return actualKeys==expectedKeys
    }
    /// Sends one selected hole directly over the existing paired WatchConnectivity
    /// session. The native method reopens and verifies the encrypted member cache
    /// immediately before sending; no Watch grant, profile, queued transfer, or
    /// provider request is involved.
    @objc func memberCourseV2SendWatch(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        let traceMember=config["memberId"] as? String
        if let traceMember { SoulGolfMemberCourseV2Trace.shared.record(member:traceMember,stage:"v2_native_send_started",code:"native_sender_entered") }
        let attemptId=config["resumeAttemptId"] as? String
        func invalid(_ code:String) {
            if let traceMember {
                SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:traceMember,stage:"v2_native_payload_checked",code:code,route:"watch_v2_delivery",attemptId:attemptId)
            }
            resolve(["accepted":false,"reason":"invalid-hole-payload"])
        }
        guard config["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",
              Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe" else { invalid("watch_project_mismatch");return }
        guard let member=config["memberId"] as? String,UUID(uuidString:member) != nil else { invalid("watch_member_id_invalid");return }
        guard let publicId=config["publicId"] as? String else { invalid("watch_public_course_id_missing");return }
        guard let roundId=config["roundId"] as? String,roundId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil else { invalid("watch_round_id_invalid");return }
        guard let courseId=config["courseId"] as? String,!courseId.isEmpty,courseId.utf8.count<=150 else { invalid("watch_course_id_invalid");return }
        guard let teeId=config["teeId"] as? String,!teeId.isEmpty,teeId.utf8.count<=150 else { invalid("watch_tee_id_invalid");return }
        guard let holeNumber=config["holeNumber"] as? Int,(1...18).contains(holeNumber) else { invalid("watch_hole_number_invalid");return }
        guard let sequence=config["sequence"] as? Int64,sequence>0 else { invalid("watch_sequence_invalid");return }
        guard let hole=config["hole"] as? [String:Any] else { invalid("watch_hole_payload_missing");return }
        let requiredHoleKeys:Set<String>=["courseName","teeName","holeId","holeNumber","par","handicap","publishedDistance","publishedUnit","references","chains"]
        guard requiredHoleKeys.isSubset(of:Set(hole.keys)),Set(hole.keys).isSubset(of:requiredHoleKeys.union(["fairwayMapperThumbnail","chainDetail"])) else { invalid("watch_hole_keys_invalid");return }
        guard hole["holeNumber"] as? Int==holeNumber else { invalid("watch_payload_hole_mismatch");return }
        guard let refs=hole["references"] as? [String:Any],Set(refs.keys).isSubset(of:["tee-reference","approach-reference","green-reference"]) else { invalid("watch_reference_roles_invalid");return }
        guard let chains=hole["chains"] as? [[String:Any]],chains.count<=256 else { invalid("watch_chains_invalid");return }
        if let detail=hole["chainDetail"],detail as? String != "omitted-size" || !chains.isEmpty { invalid("watch_chain_detail_invalid");return }
        guard let serializedHole=try? JSONSerialization.data(withJSONObject:hole,options:[.sortedKeys]) else { invalid("watch_hole_serialization_failed");return }
        guard serializedHole.count<=48_000 else { invalid("watch_hole_size_exceeded");return }
        SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"v2_native_payload_checked",code:"watch_payload_shape_verified",route:"watch_v2_delivery",attemptId:attemptId)
        do{
            guard let cached=try memberCourseV2.open(member:member,publicId:publicId) as? [String:Any],
                  cached["status"] as? String=="hit",cached["memberId"] as? String==member,
                  cached["publicId"] as? String==publicId,let raw=cached["rawBody"] as? String,
                  let receipt=cached["sourceReceipt"] as? String,let peer=cached["peerCertificateDERBase64"] as? String,
                  let requestId=cached["requestId"] as? String,
                  let installation=cached["installationScope"] as? String,
                  let acquired=cached["acquiredAt"] as? Int64,let expires=cached["expiresAt"] as? Int64,
                  let body=raw.data(using:.utf8),let envelopeBytes=Data(base64Encoded:receipt),
                  let envelope=try JSONSerialization.jsonObject(with:envelopeBytes) as? [String:Any],
                  let payloadText=envelope["payloadBase64"] as? String,let payloadBytes=Data(base64Encoded:payloadText),
                  let signed=try JSONSerialization.jsonObject(with:payloadBytes) as? [String:Any],
                  signed["sourceDataSHA256"] as? String==SHA256.hash(data:body).map({String(format:"%02x",$0)}).joined(),
                  signed["watchDelivery"] as? String=="paired-device-direct-volatile",signed["watchPersistence"] as? Bool==false,
                  signed["serverPersistence"] as? Bool==false,signed["noAITransfer"] as? Bool==true,
                  signed["courseExpiresAt"] as? Int64==expires,signed["acquiredAt"] as? Int64==acquired,
                  expires>Int64(Date().timeIntervalSince1970*1000) else{
                SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_prepare_rejected",code:"verified_course_cache_unavailable")
                resolve(["accepted":false,"reason":"verified-course-cache-unavailable"]);return
            }
            SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_cache_reopened",code:"encrypted_cache_verified")
            if let geometry=hole["fairwayMapperThumbnail"],!memberCourseV2FairwayMapperThumbnailValid(geometry,publicId:publicId,holeNumber:holeNumber,now:Int64(Date().timeIntervalSince1970*1000)){
                SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_prepare_rejected",code:"fairwaymapper_thumbnail_invalid")
                resolve(["accepted":false,"reason":"fairwaymapper-thumbnail-invalid"]);return
            }
            guard memberCourseV2ProjectionMatchesSource(hole,body:raw,publicId:publicId,courseId:courseId,teeId:teeId,holeNumber:holeNumber) else{
                SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_prepare_rejected",code:"course_projection_source_mismatch")
                resolve(["accepted":false,"reason":"course-projection-source-mismatch"]);return
            }
            SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_preparation_ready",code:"cache_projection_verified")
            // The paired Watch may save score-only events and request the next
            // hole. Register only encrypted round identity metadata from this
            // receipt-verified cache; no licensed geometry is persisted here.
            let bindingRoot=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("SoulGolfRoundBindings",isDirectory:true)
            try FileManager.default.createDirectory(at:bindingRoot,withIntermediateDirectories:true,attributes:[.protectionKey:FileProtectionType.complete,.posixPermissions:0o700])
            let bindingStore=try SoulGolfRoundBindingStore(directory:bindingRoot)
            try bindingStore.register(memberScope:member,publicId:publicId,roundId:roundId,
                sourceHash:signed["sourceDataSHA256"] as? String ?? "",validThrough:expires,
                courseId:courseId,teeId:teeId,holeNumber:holeNumber)
            var payload:[String:Any]=["type":"soulgolf.member-course-watch.v2","schemaVersion":2,"phoneCacheReopened":true,"memberId":member,
                "phoneInstallationScope":installation,"roundId":roundId,"publicId":publicId,"courseId":courseId,"teeId":teeId,
                "holeNumber":holeNumber,"sequence":sequence,"issuedAt":Int64(Date().timeIntervalSince1970*1000),
                "acquiredAt":acquired,"courseExpiresAt":expires,"requestId":requestId,"sourceDataSHA256":signed["sourceDataSHA256"]!,
                "sourceReceipt":receipt,"peerCertificateDERBase64":peer,"hole":hole,
                "holeProjectionSHA256":SHA256.hash(data:serializedHole).map({String(format:"%02x",$0)}).joined()]
            guard let bytes=try? JSONSerialization.data(withJSONObject:payload,options:[.sortedKeys]),bytes.count<=60_000 else{SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_prepare_rejected",code:"watch_packet_too_large");resolve(["accepted":false,"reason":"watch-packet-too-large"]);return}
            let session=WCSession.default
            guard WCSession.isSupported(),session.activationState == .activated,session.isPaired,session.isWatchAppInstalled,session.isReachable else{SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_prepare_rejected",code:"paired_watch_unreachable");resolve(["accepted":false,"reason":"paired-watch-unreachable"]);return}
            SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_watch_challenge_sent",code:"challenge_request_sent")
            SoulGolfReachableWatchTransport.send(["type":"soulgolf.member-course-watch-v2-challenge","schemaVersion":1],on:session,timeout:8){result in
                guard case .success(let reply)=result else {
                    let code:String
                    if case .failure(.replyTimedOut)=result { code="challenge_reply_timed_out" }
                    else { code="challenge_transport_failed" }
                    SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_watch_challenge_returned",code:code)
                    resolve(["accepted":false,"reason":"watch-challenge-unavailable"]);return
                }
                guard reply["accepted"] as? Bool==true,let challenge=reply["challenge"] as? String,UUID(uuidString:challenge) != nil else{SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_watch_challenge_returned",code:"challenge_rejected");resolve(["accepted":false,"reason":"watch-challenge-unavailable"]);return}
                SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_watch_challenge_returned",code:"challenge_accepted")
                payload["challenge"]=challenge
                SoulGolfMemberCourseV2Trace.shared.expectDisplay(member:member,sequence:sequence)
                SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_packet_transmission_started",code:"reachable_send_message")
                SoulGolfReachableWatchTransport.send(payload,on:session){result in
                    switch result {
                    case .success(let answer):
                        let accepted=answer["accepted"] as? Bool==true
                        let rawCode=answer["diagnosticCode"] as? String
                        let code=rawCode.flatMap{$0.range(of:"^[a-z0-9_-]{1,64}$",options:.regularExpression) != nil ? $0 : nil} ?? (accepted ? "watch_packet_validated" : "watch_rejected")
                        let watchStages=answer["diagnosticStages"] as? [String] ?? []
                        for stage in watchStages where ["v2_watch_packet_received","v2_watch_signature_validated","v2_watch_signature_rejected","v2_watch_payload_validated","v2_watch_payload_rejected","v2_watch_display_model_published"].contains(stage) {
                            SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:stage,code:code)
                        }
                        SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:accepted ? "v2_watch_packet_acknowledged" : "v2_watch_packet_rejected",code:code)
                        SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_native_send_returned",code:accepted ? "receiver_acknowledged" : "receiver_rejected")
                        resolve(["accepted":accepted,"reason":answer["reason"] as? String ?? "watch-rejected"])
                    case .failure:
                        SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_watch_packet_rejected",code:"wc_session_send_failed")
                        SoulGolfMemberCourseV2Trace.shared.record(member:member,stage:"v2_native_send_returned",code:"wc_session_send_failed")
                        resolve(["accepted":false,"reason":"paired-watch-unreachable"])
                    }
                }
            }
        }catch{if let traceMember {SoulGolfMemberCourseV2Trace.shared.record(member:traceMember,stage:"v2_prepare_rejected",code:"encrypted_cache_read_failed")};resolve(["accepted":false,"reason":"verified-course-cache-unavailable"])}
    }
    @objc func completeCourseRecordEvent(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let ticket=config["ticket"] as? String,let event=config["event"] as? [String:Any] else{reject("GOLF_EVENT_CLOSED","Event unavailable",nil);return}
        do{try completeTransport.recordEvent(member:member,ticket:ticket,event:event);resolve(true)}catch{reject("GOLF_EVENT_CLOSED","Event unavailable",nil)}
    }
    @objc func completeCourseRecordDiagnostic(_ config:NSDictionary,resolver resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let ticket=config["ticket"] as? String,let summary=config["summary"] as? [String:Any] else{reject("GOLF_DIAGNOSTIC_CLOSED","Receipt unavailable",nil);return}
        do{try completeTransport.recordDiagnostic(member:member,ticket:ticket,summary:summary);resolve(true)}catch{reject("GOLF_DIAGNOSTIC_CLOSED","Receipt unavailable",nil)}
    }
    @objc func completeCourseClear(_ resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){completeTransport.clear();resolve(true)}
    @objc func gpsDiagnostics(_ resolve:RCTPromiseResolveBlock,rejecter reject:RCTPromiseRejectBlock){
        #if DEBUG
        resolve(gpsTransport.diagnostics())
        #else
        resolve([])
        #endif
    }
    @objc func gpsStatus(_ config:NSDictionary,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock){
        guard let member=config["memberId"] as? String,let token=config["accessToken"] as? String else{reject("GOLF_GPS_CLOSED","Status unavailable",nil);return}
        gpsTransport.status(memberId:member,accessToken:token){result in switch result{case .success(let value):resolve(value);case .failure:reject("GOLF_GPS_STATUS","Enrollment status unavailable",nil)}}
    }
    @objc func gpsReceive(_ config: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard let member = config["memberId"] as? String, let token = config["accessToken"] as? String, let requestId = config["requestId"] as? String else { reject("GOLF_GPS_CLOSED", "Native GPS review unavailable", nil); return }
        gpsTransport.receive(memberId: member, accessToken: token, requestId: requestId) { result in
            switch result { case .success(let value): resolve(value); case .failure: reject("GOLF_GPS_DELIVERY", "Synthetic delivery unavailable; no automatic retry", nil) }
        }
    }
    @objc func gpsClear(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) { gpsTransport.clear(); resolve(true) }
    @objc func clear(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) { transport.clear(); resolve(true) }
}
