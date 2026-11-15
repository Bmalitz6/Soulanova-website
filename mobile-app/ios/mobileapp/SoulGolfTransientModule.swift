import Foundation
import React
@objc(SoulGolfTransientModule)
final class SoulGolfTransientModule: NSObject {
    private let transport = SoulGolfTransientHTTPS()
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
    @objc func clear(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) { transport.clear(); resolve(true) }
}
