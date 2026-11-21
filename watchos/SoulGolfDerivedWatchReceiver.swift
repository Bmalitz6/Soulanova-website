import Foundation
import WatchConnectivity
import Combine

/// Watch-only verifier/receiver. It accepts a file only after the existing paired
/// Watch session initiated a fresh challenge. Source data stays in an encrypted,
/// non-backed-up Watch vault and never enters JavaScript or the workout mirror.
@MainActor final class SoulGolfDerivedWatchReceiver: ObservableObject {
    typealias Core = SoulGolfDerivedWatchPermission
    @Published private(set) var hole: SoulGolfDerivedHoleView.View?
    @Published private(set) var status = "Choose a course on your iPhone."
    @Published private(set) var licensedUntil: Int64 = 0
    static let shared = SoulGolfDerivedWatchReceiver()
    var memberScope: String? { currentRecord?.identity.member }
    var activeRoundId: String? { currentRecord?.identity.roundId }

    private struct Identity: Codable {
        let publicId, member, phone, watch, pairingHash, roundId, sourceHash: String
        let senderCommit, receiverCommit: String
        let fetchedAt, cacheExpiresAt, accessValidUntil, pairAuthorizationUntil: Int64
        let providerSequence, entitlementSequence: Int64
        let selection: StoredSelection
    }
    private struct Record: Codable {
        let schema: Int
        let identity: Identity
        let minimumSequence, lastTrustedTime, latestAccessCheckedAt, latestAccessValidUntil: Int64
        let minimumProviderSequence, minimumEntitlementSequence: Int64
        let revoked, terminated: Bool
        let bootstrap: Data
        let view: Data
    }

    // Persist a JSON-safe form because source IDs are typed string-or-number values.
    // The signed permission is reverified before this selection is used.
    private enum StoredID: Codable {
        case text(String), number(Int64)
        init(from decoder: Decoder) throws {
            let box=try decoder.singleValueContainer()
            if let value=try? box.decode(String.self) { self = .text(value) }
            else if let value=try? box.decode(Int64.self) { self = .number(value) }
            else { throw Core.Failure.schema }
        }
        func encode(to encoder: Encoder) throws {
            var box=encoder.singleValueContainer()
            switch self { case .text(let value):try box.encode(value);case .number(let value):try box.encode(value) }
        }
        init(_ value: Core.SourceID?) {
            switch value { case .text(let text):self = .text(text);case .number(let number):self = .number(number);case nil:self = .text("") }
        }
        var value: Core.SourceID? { switch self { case .text(let text):return text.isEmpty ? nil:.text(text);case .number(let number):return .number(number) } }
    }
    private struct StoredSelection: Codable {
        let courseId: StoredID
        let layoutId: StoredID
        let holeId, holeNumber, sourceRootHoleIndex: Int64
        var value: Core.Selection { Core.Selection(courseId: courseId.value, layoutId: layoutId.value, holeId: holeId, holeNumber: holeNumber, sourceRootHoleIndex: sourceRootHoleIndex) }
        init(_ value: Core.Selection) { courseId=StoredID(value.courseId);layoutId=StoredID(value.layoutId);holeId=value.holeId;holeNumber=value.holeNumber;sourceRootHoleIndex=value.sourceRootHoleIndex }
    }

    private var vault: SoulGolfWatchVault?
    private var currentRecord: Record?
    private let rootDER: Data?
    private let rootPin: String?
    private let receiverCommit: String?

    init(bundle: Bundle = .main) {
        rootDER = (bundle.object(forInfoDictionaryKey: "SoulGolfDerivedWatchRootDERBase64") as? String).flatMap { Data(base64Encoded: $0) }
        rootPin = bundle.object(forInfoDictionaryKey: "SoulGolfDerivedWatchRootSHA256") as? String
        receiverCommit = bundle.object(forInfoDictionaryKey: "SoulGolfNativeReceiverIntegrationCommit") as? String
        restore()
    }

    /// This request is called only by the Watch's existing WCSession delegate while
    /// SoulWalk is ready/completed. The nonce is born and persisted on the Watch.
    func prepare(message: [String: Any], session: WCSession) -> [String: Any]? {
        guard SoulWalkWorkout.shared.state == .ready || SoulWalkWorkout.shared.state == .completed,
              let round=message["roundId"] as? String, let publicId=message["publicId"] as? String,
              let hole=message["holeNumber"] as? Int,
              let reply=SoulGolfWatchInstallation.prepare(roundId:round, publicId:publicId, hole:hole, session:session) else { return nil }
        return reply
    }

    func receive(file: WCSessionFile, session: WCSession) -> Bool {
        guard session === WCSession.default, session.activationState == .activated,
              session.isCompanionAppInstalled, let pending=SoulGolfWatchInstallation.pendingRequest(),
              let receiverCommit,
              pending.receiverCommit == receiverCommit,
              let attrs=try? FileManager.default.attributesOfItem(atPath:file.fileURL.path),
              let size=attrs[.size] as? NSNumber, size.intValue>0, size.intValue<=1_650_000,
              let bytes=try? Data(contentsOf:file.fileURL,options:.mappedIfSafe), bytes.count==size.intValue else{return false}
        return receive(packetData:bytes,session:session)
    }

    func receive(packetData bytes:Data,session:WCSession)->Bool{
        guard session===WCSession.default,session.activationState == .activated,
              session.isCompanionAppInstalled,let pending=SoulGolfWatchInstallation.pendingRequest(),
              let rootDER,let rootPin,let receiverCommit,pending.receiverCommit==receiverCommit,
              bytes.count>0,bytes.count<=1_650_000,
              let packet=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any],
              Set(packet.keys)==["schemaVersion","bootstrapBase64","viewBase64"],
              packet["schemaVersion"] as? String=="soulgolf.native-derived-watch-packet.v1",
              let bootstrapText=packet["bootstrapBase64"] as? String,let bootstrap=Data(base64Encoded:bootstrapText),bootstrap.base64EncodedString()==bootstrapText,bootstrap.count<=131_072,
              let viewText=packet["viewBase64"] as? String,let viewData=Data(base64Encoded:viewText),viewData.base64EncodedString()==viewText,viewData.count<=1_048_576 else { return false }
        let now=Int64(Date().timeIntervalSince1970*1000)
        guard let scope=SoulGolfWatchInstallation.scope(), scope==pending.watchInstallation,
              let request=Self.localRequest(pending:pending,now:now,active:session.activationState == .activated&&session.isCompanionAppInstalled) else{return false}
        do {
            let previous=try loadRecord(scope:scope)
            let protected=previous.map(Self.protectedState) ?? .init()
            let outcome=try SoulGolfDerivedWatchBootstrap.evaluate(bundleData:bootstrap,pinnedCertificateDER:rootDER,pinnedCertificateSHA256:rootPin,request:request,protectedState:protected)
            switch outcome {
            case .denied(let denial):
                if let old=previous {
                    let denied=Record(schema:1,identity:old.identity,minimumSequence:denial.stateToPersist.minimumSequence,lastTrustedTime:denial.stateToPersist.lastTrustedTime,latestAccessCheckedAt:denial.stateToPersist.latestAccessCheckedAt,latestAccessValidUntil:denial.stateToPersist.latestAccessValidUntil,minimumProviderSequence:denial.stateToPersist.minimumProviderUpdateSequence,minimumEntitlementSequence:denial.stateToPersist.minimumEntitlementSequence,revoked:denial.stateToPersist.revoked,terminated:denial.stateToPersist.terminated,bootstrap:denial.invalidateLicensedSource ? Data() : old.bootstrap,view:denial.invalidateLicensedSource ? Data() : old.view)
                    try persist(denied,scope:scope);currentRecord=denied
                    if denial.invalidateLicensedSource { hole=nil;licensedUntil=0 }
                }
                status="Course view unavailable. Open SoulGolf on your iPhone."
                return false
            case .authorized(let authorized):
                if let old=previous {
                    guard Self.sameIdentity(old.identity,authorized.context),
                          authorized.permission.sequence>old.minimumSequence else { return false }
                }
                let view=try SoulGolfDerivedHoleView.decode(viewData,context:authorized.context,permission:authorized.permission)
                guard view.roundId==pending.roundId,view.publicId==pending.publicId,view.holeNumber==pending.hole else{return false}
                let identity=Self.identity(authorized.context,selection:authorized.context.selection)
                let record=Record(schema:1,identity:identity,minimumSequence:authorized.stateToPersist.minimumSequence,lastTrustedTime:authorized.stateToPersist.lastTrustedTime,latestAccessCheckedAt:authorized.stateToPersist.latestAccessCheckedAt,latestAccessValidUntil:authorized.stateToPersist.latestAccessValidUntil,minimumProviderSequence:authorized.stateToPersist.minimumProviderUpdateSequence,minimumEntitlementSequence:authorized.stateToPersist.minimumEntitlementSequence,revoked:authorized.stateToPersist.revoked,terminated:authorized.stateToPersist.terminated,bootstrap:bootstrap,view:viewData)
                try persist(record,scope:scope)
                guard SoulGolfWatchInstallation.consume(pending.sha) else{if let previous{try? persist(previous,scope:scope)}else{try? vault?.remove(Self.subject(scope))};return false}
                currentRecord=record;hole=view;licensedUntil=authorized.permission.validUntil;status="Verified course outline · not aerial imagery"
                return true
            }
        } catch {
            status="Course view unavailable. Open SoulGolf on your iPhone."
            return false
        }
    }

    func refreshExpiry() {
        guard let record=currentRecord else{return}
        do { guard let rootDER,let rootPin,let scope=SoulGolfWatchInstallation.scope(),let refreshed=try revalidate(record,root:rootDER,pin:rootPin,scope:scope) else{throw Core.Failure.context};currentRecord=refreshed;licensedUntil=refreshed.identity.accessValidUntil;status="Verified course outline · not aerial imagery" }
        catch { currentRecord=nil;hole=nil;licensedUntil=0;status="Course view expired. Choose a course on your iPhone.";if let scope=SoulGolfWatchInstallation.scope(){try? vault?.remove(Self.subject(scope))} }
    }

    private static func localRequest(pending: SoulGolfWatchInstallation.Request, now:Int64, active:Bool)->SoulGolfDerivedWatchBootstrap.LocalRequest? {
        SoulGolfDerivedWatchBootstrap.LocalRequest(watchInstallationScope:pending.watchInstallation,receiverNativeIntegrationCommit:pending.receiverCommit,challengeSHA256:pending.sha,roundId:pending.roundId,publicId:pending.publicId,holeNumber:Int64(pending.hole),challengeIssuedAt:pending.issuedAt,now:now,currentPairActive:active,challengeConsumed:pending.consumed,expectedMemberScope:nil,expectedPhoneInstallationScope:nil,expectedPhonePublicKeySHA256:nil,expectedPairingIDSHA256:nil,expectedSenderNativeIntegrationCommit:nil,expectedSourceNormalizedSHA256:nil,expectedSelection:nil)
    }
    private static func protectedState(_ r:Record)->SoulGolfDerivedWatchBootstrap.ProtectedState {
        .init(lastTrustedTime:r.lastTrustedTime,minimumSequence:r.minimumSequence,minimumProviderUpdateSequence:r.minimumProviderSequence,minimumEntitlementSequence:r.minimumEntitlementSequence,latestAccessCheckedAt:r.latestAccessCheckedAt,latestAccessValidUntil:r.latestAccessValidUntil,revoked:r.revoked,terminated:r.terminated)
    }
    private static func identity(_ c:Core.Context,selection:Core.Selection)->Identity {
        Identity(publicId:c.publicId,member:c.memberScope,phone:c.installationScope,watch:c.watchInstallationScope,pairingHash:c.pairingIDSHA256,roundId:c.roundId,sourceHash:c.sourceNormalizedSHA256,senderCommit:c.senderNativeIntegrationCommit,receiverCommit:c.receiverNativeIntegrationCommit,fetchedAt:c.originalFetchedAt,cacheExpiresAt:c.cacheExpiresAt,accessValidUntil:c.accessValidUntil,pairAuthorizationUntil:c.pairAuthorizationUntil,providerSequence:c.minimumProviderUpdateSequence,entitlementSequence:c.minimumEntitlementSequence,selection:StoredSelection(selection))
    }
    private static func sameIdentity(_ i:Identity,_ c:Core.Context)->Bool {
        i.publicId==c.publicId&&i.member==c.memberScope&&i.phone==c.installationScope&&i.watch==c.watchInstallationScope&&i.pairingHash==c.pairingIDSHA256&&i.roundId==c.roundId&&i.sourceHash==c.sourceNormalizedSHA256&&i.senderCommit==c.senderNativeIntegrationCommit&&i.receiverCommit==c.receiverNativeIntegrationCommit&&i.fetchedAt==c.originalFetchedAt&&i.cacheExpiresAt==c.cacheExpiresAt&&i.selection.value==c.selection
    }
    private static func subject(_ scope:String)->String { SoulGolfWatchVault.subject(["soulgolf-derived-course-source.v1",scope]) }
    private func store(scope:String)throws->SoulGolfWatchVault {
        if let vault{return vault}
        let base=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("SoulGolfDerivedCourseSource",isDirectory:true)
        let value=try SoulGolfWatchVault(directory:base,service:"com.soulanova.golf.watch-derived-source.v1");vault=value;return value
    }
    private func loadRecord(scope:String)throws->Record? {
        guard let data=try store(scope:scope).get(Self.subject(scope)) else{return nil}
        let value=try JSONDecoder().decode(Record.self,from:data)
        guard value.schema==1,value.identity.watch==scope,value.view.count<=1_048_576,value.bootstrap.count<=131_072 else{throw Core.Failure.encoding};return value
    }
    private func persist(_ record:Record,scope:String)throws{try store(scope:scope).put(JSONEncoder().encode(record),id:Self.subject(scope))}

    private func revalidate(_ r:Record,root:Data,pin:String,scope:String)throws->Record? {
        let now=Int64(Date().timeIntervalSince1970*1000)
        guard r.identity.watch==scope,!r.revoked,!r.terminated,now>=r.lastTrustedTime,
              let packet=try JSONSerialization.jsonObject(with:r.bootstrap) as? [String:Any],
              let envelope=packet["signedDerivedPermission"] as? [String:Any],Set(envelope.keys)==["algorithm","payloadBase64","signatureBase64"],
              let raw=try? Core.signedPayload(try JSONDecoder().decode(Core.Signed.self,from:JSONSerialization.data(withJSONObject:envelope)),certificateDER:root),
              let p=try? JSONDecoder().decode(Core.Permission.self,from:raw),
              p.publicId==r.identity.publicId,p.memberScope==r.identity.member,p.installationScope==r.identity.phone,p.watchInstallationScope==r.identity.watch,p.pairingIDSHA256==r.identity.pairingHash,p.roundId==r.identity.roundId,p.sourceNormalizedSHA256==r.identity.sourceHash,p.senderNativeIntegrationCommit==r.identity.senderCommit,p.receiverNativeIntegrationCommit==r.identity.receiverCommit,p.originalFetchedAt==r.identity.fetchedAt,p.cacheExpiresAt==r.identity.cacheExpiresAt,p.selection==r.identity.selection.value,
              now<p.validUntil,now<r.identity.accessValidUntil,now<r.identity.pairAuthorizationUntil,now<r.identity.cacheExpiresAt,
              p.sequence>=r.minimumSequence,p.providerUpdateSequence==r.minimumProviderSequence,p.entitlementSequence>=r.minimumEntitlementSequence,
              self.rootPin==pin else{return nil}
        let context=Core.Context(publicId:r.identity.publicId,memberScope:r.identity.member,installationScope:r.identity.phone,watchInstallationScope:r.identity.watch,pairingIDSHA256:r.identity.pairingHash,roundId:r.identity.roundId,sourceNormalizedSHA256:r.identity.sourceHash,senderNativeIntegrationCommit:r.identity.senderCommit,receiverNativeIntegrationCommit:r.identity.receiverCommit,selection:r.identity.selection.value,originalFetchedAt:r.identity.fetchedAt,cacheExpiresAt:r.identity.cacheExpiresAt,accessValidUntil:r.identity.accessValidUntil,pairAuthorizationUntil:r.identity.pairAuthorizationUntil,now:now,lastTrustedTime:r.lastTrustedTime,minimumSequence:r.minimumSequence,minimumProviderUpdateSequence:r.minimumProviderSequence,minimumEntitlementSequence:r.minimumEntitlementSequence,pairingActive:true,revoked:false,terminated:false)
        let verified=try Core.verify(signed:Core.Signed(algorithm:"ECDSA-SHA256",payloadBase64:envelope["payloadBase64"] as? String ?? "",signatureBase64:envelope["signatureBase64"] as? String ?? ""),pinnedCertificateDER:root,pinnedCertificateSHA256:pin,context:context)
        let view=try SoulGolfDerivedHoleView.decode(r.view,context:context,permission:verified)
        hole=view
        let state=SoulGolfDerivedWatchBootstrap.ProtectedState(lastTrustedTime:now,minimumSequence:max(r.minimumSequence,verified.sequence),minimumProviderUpdateSequence:verified.providerUpdateSequence,minimumEntitlementSequence:max(r.minimumEntitlementSequence,verified.entitlementSequence),latestAccessCheckedAt:r.latestAccessCheckedAt,latestAccessValidUntil:r.latestAccessValidUntil,revoked:false,terminated:false)
        return Record(schema:1,identity:r.identity,minimumSequence:state.minimumSequence,lastTrustedTime:state.lastTrustedTime,latestAccessCheckedAt:state.latestAccessCheckedAt,latestAccessValidUntil:state.latestAccessValidUntil,minimumProviderSequence:state.minimumProviderUpdateSequence,minimumEntitlementSequence:state.minimumEntitlementSequence,revoked:false,terminated:false,bootstrap:r.bootstrap,view:r.view)
    }
    private func restore(){
        guard let rootDER,let pin=rootPin,let scope=SoulGolfWatchInstallation.scope() else{return}
        do{guard let stored=try loadRecord(scope:scope),let current=try revalidate(stored,root:rootDER,pin:pin,scope:scope) else{status="Choose a course on your iPhone.";return};try persist(current,scope:scope);currentRecord=current;licensedUntil=current.identity.accessValidUntil;status="Verified course outline · not aerial imagery"}catch{hole=nil;currentRecord=nil;status="Choose a course on your iPhone."}
    }
}
