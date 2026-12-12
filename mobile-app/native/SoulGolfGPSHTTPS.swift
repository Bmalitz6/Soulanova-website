import Foundation
import Security
import CryptoKit
#if canImport(UIKit)
import UIKit
#endif

// Signed v2 metadata only. No course data or private-key persistence.
enum SoulGolfGPSV2 {
 static func same(_ a: Any?, _ b: Any?) -> Bool {
  guard let a, let b, let x=try? JSONSerialization.data(withJSONObject:[a],options:[.sortedKeys]),let y=try? JSONSerialization.data(withJSONObject:[b],options:[.sortedKeys]) else{return false};return x==y
 }
 static func signed(_ wrapper: Any?, expected: [String:Any], ca: SecCertificate, limit: Int) throws {
  guard let w=wrapper as? [String:Any],w.count==3,w["algorithm"] as? String == "ECDSA-SHA256",let encoded=w["payloadBase64"] as? String,encoded.count<=limit*2,let data=Data(base64Encoded:encoded),data.count<=limit,let text=w["signatureBase64"] as? String,text.count<=256,let sig=Data(base64Encoded:text),let key=SecCertificateCopyKey(ca),SecKeyVerifySignature(key,.ecdsaSignatureMessageX962SHA256,data as CFData,sig as CFData,nil),let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any],same(obj,expected) else{throw SoulGolfGPSHTTPS.Failure.closed}
 }
 static func validate(profile p:[String:Any],session s:[String:Any],member:String,now:Double) throws -> [String:Any] {
  guard p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2",p["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",p["memberScope"] as? String==member,p["allowedSourceClass"] as? String=="SCHEMA_FIXTURE",p["maximumSyntheticSessionMs"] as? Double==28800000,
   let issued=p["issuedAt"] as? Double,let enrolled=p["enrollmentExpiresAt"] as? Double,issued<=now,enrolled>now,enrolled-issued<=2592000000,
   let rev=p["revocation"] as? [String:Any],rev["path"] as? String=="/session5/development-enrollment-status",rev["maxAgeMs"] as? Double==30000,
   s["schemaVersion"] as? String=="soulgolf.gps.synthetic-session.v2",same(s["enrollmentId"],p["enrollmentId"]),s["sourceClass"] as? String=="SCHEMA_FIXTURE",s["publicId"] as? String=="SYNTHETIC-OTTERKILL",s["maximumRequests"] as? Int==1,s["maximumCredits"] as? Int==0,
   let created=s["createdAt"] as? Double,created>=issued,created<=now,let end=s["expiresAt"] as? Double,end>now,end-created<=28800000,end<=enrolled,
   let b=s["binding"] as? [String:Any],b["memberScope"] as? String==member,same(b["installationScope"],p["installationScope"]),same(b["grantScope"],s["grantId"]),(s["grantId"] as? String)?.hasPrefix("SYNTHETIC-")==true,(s["sessionId"] as? String)?.hasPrefix("SYNTHETIC-")==true,
   let r=s["acquisitionReview"] as? [String:Any],same(r["binding"],b),r["sourceClass"] as? String=="SCHEMA_FIXTURE",r["publicId"] as? String=="SYNTHETIC-OTTERKILL",let until=r["displayUntil"] as? Double,until>now,until<=end,
   let fetched=r["fetchedAt"] as? Double,fetched>=created,fetched<until,
   ["licenseUntil","grantUntil","hostUntil"].allSatisfy({guard let v=r[$0] as? Double else{return false};return v>=until&&v<=end}),
   let reviews=s["permittedHostReviews"] as? [[String:Any]],reviews.count==1||reviews.count==18 else{throw SoulGolfGPSHTTPS.Failure.closed}
  if reviews.count==18 {
   guard let evidence=s["courseReviewEvidence"] as? String,!evidence.isEmpty,evidence.count<=256 else{throw SoulGolfGPSHTTPS.Failure.closed}
   var ids=Set<Int>(),numbers=Set<Int>();let initial=r["selection"] as? [String:Any]
   for h in reviews {guard let sel=h["selection"] as? [String:Any],let id=sel["holeId"] as? Int,id>0,ids.insert(id).inserted,let n=sel["holeNumber"] as? Int,(1...18).contains(n),numbers.insert(n).inserted,same(sel["sourceLayoutIndex"],initial?["sourceLayoutIndex"]),same(sel["sourceLayoutId"],initial?["sourceLayoutId"]) else{throw SoulGolfGPSHTTPS.Failure.closed};var a=h,c=r;var evidence=h["evidence"] as? [String:Any] ?? [:];guard let selectionEvidence=evidence["selection"] as? String,!selectionEvidence.isEmpty else{throw SoulGolfGPSHTTPS.Failure.closed};evidence.removeValue(forKey:"selection");var expectedEvidence=r["evidence"] as? [String:Any] ?? [:];expectedEvidence.removeValue(forKey:"selection");a["evidence"]=evidence;c["evidence"]=expectedEvidence;a.removeValue(forKey:"selection");c.removeValue(forKey:"selection");guard same(a,c) else{throw SoulGolfGPSHTTPS.Failure.closed}}
   guard reviews.contains(where:{same($0["selection"],r["selection"])}) else{throw SoulGolfGPSHTTPS.Failure.closed}
  } else {guard same(reviews.first,r) else{throw SoulGolfGPSHTTPS.Failure.closed}}
  return r
 }
}

// Separate GPS-only synthetic client. No provider credentials, body storage, logging, URLCache or redirects.
// Existing signing-key enrollment is NOT an mTLS identity. Profiles have no JS writer/importer.
final class SoulGolfGPSHTTPS: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    enum Failure: Error { case enrollmentRequired, reviewExpired, closed, response }
    private let lock = NSRecursiveLock()
    private var session: URLSession?
    private var task: URLSessionDataTask?
    private var bytes = Data()
    private var envelope: [String: Any]?
    private var verifiedReview: [String: Any]?
    private var profile: [String: Any]?
    private var identity: SecIdentity?
    private var ca: SecCertificate?
    private var completion: ((Result<[String: Any], Error>) -> Void)?
    private var statusMode = false
    private var statusUntil = 0.0
    private var attempted = false
    private var peerVerified = false
    private var clientVerified = false
    private var sentAt = 0.0
    private var sentUptime = 0.0
    private var deadlineTimer: DispatchSourceTimer?
    private var inactive: NSObjectProtocol?
    private var activeObserver: NSObjectProtocol?
    private var backgroundObserver: NSObjectProtocol?
    private var screenshotObserver: NSObjectProtocol?
    private var events: [[String:Any]] = []
    private var foreground = false
    private let now: () -> Double
    init(now: @escaping () -> Double = { Date().timeIntervalSince1970 * 1000 }) {
        self.now = now; super.init()
        #if canImport(UIKit)
        inactive = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: nil) { [weak self] _ in self?.setForeground(false) }
        backgroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object:nil,queue:nil){[weak self] _ in self?.record("background");self?.clear()}
        screenshotObserver = NotificationCenter.default.addObserver(forName: UIApplication.userDidTakeScreenshotNotification,object:nil,queue:nil){[weak self] _ in self?.record("screenshot-observed")}
        activeObserver = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { [weak self] _ in self?.setForeground(true) }
        DispatchQueue.main.async { [weak self] in self?.setForeground(UIApplication.shared.applicationState == .active) }
        #endif
    }
    deinit { if let backgroundObserver {NotificationCenter.default.removeObserver(backgroundObserver)};if let screenshotObserver {NotificationCenter.default.removeObserver(screenshotObserver)};if let inactive { NotificationCenter.default.removeObserver(inactive) }; if let activeObserver { NotificationCenter.default.removeObserver(activeObserver) }; deadlineTimer?.cancel(); task?.cancel(); session?.invalidateAndCancel() }
    private func record(_ event:String){lock.lock();defer{lock.unlock()};events.append(["event":event,"at":Int64(now())]);if events.count>16{events.removeFirst(events.count-16)}}
    func diagnostics()->[[String:Any]]{lock.lock();defer{lock.unlock()};return events}
    private func setForeground(_ active: Bool) {
        lock.lock();defer{lock.unlock()};foreground=active;record(active ? "foreground" : "inactive")
        guard !active else{return}
        // Retain only signed synthetic policy metadata during a brief interruption. Never retain a partial body.
        guard profile?["schemaVersion"] as? String=="soulgolf.gps.enrollment.v2",(profile?["review"] as? [String:Any])?["sourceClass"] as? String=="SCHEMA_FIXTURE",statusUntil>now() else{clear();return}
        let finish=completion;completion=nil;deadlineTimer?.cancel();deadlineTimer=nil;task?.cancel();task=nil;session?.invalidateAndCancel();session=nil;bytes.removeAll(keepingCapacity:false);envelope=nil;verifiedReview=nil;statusMode=false;peerVerified=false;clientVerified=false;finish?(.failure(Failure.closed))
    }
    private func clockCurrent() -> Bool { now() >= sentAt && abs((now() - sentAt) - (ProcessInfo.processInfo.systemUptime - sentUptime) * 1000) <= 2000 }
    private func digest(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
    private func object(_ data: Data, limit: Int) throws -> [String: Any] {
        guard data.count <= limit, let value = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw Failure.closed }; return value
    }
    private func same(_ a: Any?, _ b: Any?) -> Bool {
        guard let a, let b, JSONSerialization.isValidJSONObject([a]), JSONSerialization.isValidJSONObject([b]), let x = try? JSONSerialization.data(withJSONObject: [a], options: [.sortedKeys]), let y = try? JSONSerialization.data(withJSONObject: [b], options: [.sortedKeys]) else { return false }; return x == y
    }
    private func loadProfile() throws -> [String: Any] {
        var result: CFTypeRef?
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.soulanova.golf.gps.native-review.v1", kSecAttrAccount as String: "rhkaerduobytsmezllpe", kSecReturnData as String: true, kSecReturnAttributes as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let stored = result as? [String: Any], stored[kSecAttrAccessible as String] as? String == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String, let data = stored[kSecValueData as String] as? Data else { throw Failure.enrollmentRequired }
        return try object(data, limit: 65536)
    }
    func prepare(memberId: String, project: String) throws -> [String: Any] {
        lock.lock(); defer { lock.unlock() }; clear()
        #if DEBUG
        guard project == "rhkaerduobytsmezllpe", UUID(uuidString: memberId) != nil else { throw Failure.closed }
        var p = try loadProfile()
        var courseAuthority: [String:Any]?
        if p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2" {
            guard let s=p["sessionAuthorization"] as? [String:Any],let caString=p["caDERBase64"] as? String,let der=Data(base64Encoded:caString),let anchor=SecCertificateCreateWithData(nil,der as CFData),let signedProfile=p["signedProfile"] else{throw Failure.enrollmentRequired}
            if let expiry=s["expiresAt"] as? Double,expiry<=now(){throw Failure.reviewExpired}
            var stable=p;for k in ["sessionAuthorization","signedProfile","signedSession"]{stable.removeValue(forKey:k)}
            try SoulGolfGPSV2.signed(signedProfile,expected:stable,ca:anchor,limit:16384);try SoulGolfGPSV2.signed(p["signedSession"],expected:s,ca:anchor,limit:32768)
            let r=try SoulGolfGPSV2.validate(profile:stable,session:s,member:memberId,now:now());p["review"]=r
            if let reviews=s["permittedHostReviews"] as? [[String:Any]],reviews.count==18 {courseAuthority=["scope":"soulgolf.course-outline-ram.v1","courseReviewEvidence":s["courseReviewEvidence"]!,"acquisition":r,"permittedHoles":reviews]}
        }
        if let r = p["review"] as? [String: Any], let end = r["displayUntil"] as? Double, end <= now() { throw Failure.reviewExpired }
        guard p["developmentProjectRef"] as? String == project, let review = p["review"] as? [String: Any], review["sourceClass"] as? String == "SCHEMA_FIXTURE", (review["publicId"] as? String)?.hasPrefix("SYNTHETIC-") == true,
              let binding = review["binding"] as? [String: Any], binding["memberScope"] as? String == memberId,
              let end = review["displayUntil"] as? Double, end > now(), end - now() <= (p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2" ? 28800000 : 1800000),
              let enrolledUntil = p["enrollmentExpiresAt"] as? Double, enrolledUntil >= end,
              let origin = p["origin"] as? String, let url = URL(string: origin), url.scheme == "https", url.user == nil, url.password == nil, url.query == nil, url.fragment == nil, url.path.isEmpty || url.path == "/", let host = url.host, !["localhost", "127.0.0.1", "0.0.0.0", "::1"].contains(host),
              let caString = p["caDERBase64"] as? String, let caData = Data(base64Encoded: caString), let anchor = SecCertificateCreateWithData(nil, caData as CFData),
              let pin = p["serverCertificateSHA256"] as? String, pin.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { throw Failure.enrollmentRequired }
        var found: CFTypeRef?
        let query: [String: Any] = [kSecClass as String: kSecClassIdentity, kSecAttrLabel as String: "com.soulanova.golf.gps.client-identity.v1", kSecReturnRef as String: true, kSecMatchLimit as String: kSecMatchLimitAll]
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let candidates = found as? [SecIdentity], candidates.count <= 32 else { throw Failure.enrollmentRequired }
        var matched: SecIdentity?
        for candidate in candidates {
            var certificate: SecCertificate?; var privateKey: SecKey?
            if SecIdentityCopyCertificate(candidate, &certificate) == errSecSuccess, let certificate,
               digest(SecCertificateCopyData(certificate) as Data) == p["clientCertificateSHA256"] as? String,
               SecIdentityCopyPrivateKey(candidate, &privateKey) == errSecSuccess, let privateKey,
               let attributes = SecKeyCopyAttributes(privateKey) as? [String: Any], attributes[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String { matched = candidate; break }
        }
        guard let id = matched else { throw Failure.enrollmentRequired }
        identity = id; ca = anchor; profile = p; attempted = false
        var result:[String:Any] = ["ready": true, "policy": review,"requiresStatus":p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2"]
        if let courseAuthority {result["courseAuthorization"]=courseAuthority};return result
        #else
        throw Failure.closed
        #endif
    }
    func receive(memberId: String, accessToken: String, requestId: String, finish: @escaping (Result<[String: Any], Error>) -> Void) {
        lock.lock(); defer { lock.unlock() }
        #if DEBUG
        guard (statusMode || !attempted), completion == nil, let p = profile, let review = p["review"] as? [String: Any], let binding = review["binding"] as? [String: Any], binding["memberScope"] as? String == memberId,
              review["sourceClass"] as? String == "SCHEMA_FIXTURE", (review["publicId"] as? String)?.hasPrefix("SYNTHETIC-") == true,
              let end = review["displayUntil"] as? Double, end > now(), let origin = p["origin"] as? String,
              let url = URL(string: origin.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + (statusMode ? "/session5/development-enrollment-status" : "/session5/otterkill-gps-once")),
              !accessToken.isEmpty, accessToken.utf8.count <= 16384, !accessToken.contains("\n"), !accessToken.contains("\r"), requestId.range(of: "^[A-Za-z0-9_-]{1,150}$", options: .regularExpression) != nil,
              let selection = review["selection"] as? [String: Any], let publicId = review["publicId"] as? String else { finish(.failure(Failure.closed)); return }
        #if canImport(UIKit)
        guard foreground else { finish(.failure(Failure.closed)); return }
        #endif
        if !statusMode && p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2" && statusUntil <= now() { finish(.failure(Failure.closed));return }
        if !statusMode {attempted = true}; completion = finish; sentAt = now(); sentUptime = ProcessInfo.processInfo.systemUptime; bytes.removeAll(); peerVerified = false; clientVerified = false
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil; config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData; config.httpCookieStorage = nil; config.httpShouldSetCookies = false; config.urlCredentialStorage = nil; config.timeoutIntervalForRequest = min(30, (end - now()) / 1000); config.timeoutIntervalForResource = config.timeoutIntervalForRequest
        let s = URLSession(configuration: config, delegate: self, delegateQueue: nil); session = s
        var request = URLRequest(url: url); request.httpMethod = "POST"
        request.setValue("Bearer " + accessToken, forHTTPHeaderField: "Authorization"); request.setValue("application/json", forHTTPHeaderField: "Content-Type"); request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        guard let encoded = try? JSONSerialization.data(withJSONObject: statusMode ? ["enrollmentId":p["enrollmentId"] ?? "", "sessionId":(p["sessionAuthorization"] as? [String:Any])?["sessionId"] ?? ""] : ["publicId": publicId, "requestId": requestId, "selection": selection]), encoded.count <= 2048 else { clear(); return }; request.httpBody = encoded
        let timer = DispatchSource.makeTimerSource(); timer.schedule(deadline: .now() + max(0, min(30, (end - now()) / 1000))); timer.setEventHandler { [weak self] in self?.clear() }; deadlineTimer = timer; timer.resume()
        task = s.dataTask(with: request); task?.resume()
        #else
        finish(.failure(Failure.closed))
        #endif
    }
    func status(memberId:String,accessToken:String,finish:@escaping(Result<[String:Any],Error>)->Void){
        lock.lock();defer{lock.unlock()};guard completion==nil,profile?["schemaVersion"] as? String=="soulgolf.gps.enrollment.v2" else{finish(.failure(Failure.closed));return};statusMode=true
        receive(memberId:memberId,accessToken:accessToken,requestId:"native-status"){[weak self] result in if case .failure = result, self?.foreground == true {self?.clear()};finish(result)}
    }
    func clear() {
        lock.lock(); defer { lock.unlock() };record("clear");let finish = completion; completion = nil; deadlineTimer?.cancel(); deadlineTimer = nil
        statusMode=false;statusUntil=0;task?.cancel(); task = nil; session?.invalidateAndCancel(); session = nil; bytes.removeAll(keepingCapacity: false); envelope = nil; verifiedReview = nil; profile = nil; identity = nil; ca = nil; peerVerified = false; clientVerified = false
        finish?(.failure(Failure.closed))
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        lock.lock(); defer { lock.unlock() }
        guard session === self.session, let p = profile, let url = URL(string: p["origin"] as? String ?? ""), challenge.protectionSpace.host == url.host else { completionHandler(.cancelAuthenticationChallenge, nil); return }
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = challenge.protectionSpace.serverTrust, let ca {
            SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, url.host! as CFString)); SecTrustSetAnchorCertificates(trust, [ca] as CFArray); SecTrustSetAnchorCertificatesOnly(trust, true)
            guard SecTrustEvaluateWithError(trust, nil), let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate], let leaf = chain.first, digest(SecCertificateCopyData(leaf) as Data) == p["serverCertificateSHA256"] as? String else { completionHandler(.cancelAuthenticationChallenge, nil); return }
            peerVerified = true; completionHandler(.useCredential, URLCredential(trust: trust)); return
        }
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodClientCertificate, let identity {
            clientVerified = true; completionHandler(.useCredential, URLCredential(identity: identity, certificates: nil, persistence: .none)); return
        }
        completionHandler(.cancelAuthenticationChallenge, nil)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        lock.lock(); defer { lock.unlock() }
        if statusMode {
            guard session === self.session,clockCurrent(),peerVerified,clientVerified,let http=response as? HTTPURLResponse,http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=16384,http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().split(separator:",").map({$0.trimmingCharacters(in:.whitespaces)}).contains("no-store")==true else{completionHandler(.cancel);clear();return};completionHandler(.allow);return
        }
        guard session === self.session, clockCurrent(), peerVerified, clientVerified, let response = response as? HTTPURLResponse, response.statusCode == 200, response.mimeType == "application/json", response.expectedContentLength <= 8388608,
              response.value(forHTTPHeaderField: "Cache-Control")?.lowercased().split(separator: ",").map({ $0.trimmingCharacters(in: .whitespaces) }).contains("no-store") == true,
              let encoded = response.value(forHTTPHeaderField: "X-SoulGolf-Envelope"), encoded.utf8.count <= 8192, let data = Data(base64Encoded: encoded), let e = try? object(data, limit: 6144), let p = profile, var review = p["review"] as? [String: Any],
              e["schemaVersion"] as? String == "soulgolf.gps-delivery.v1", e["sourceClass"] as? String == "SCHEMA_FIXTURE", e["publicId"] as? String == review["publicId"] as? String,
              e["endpoint"] as? String == "/courses/getCourseGroupGPS", e["contractCommit"] as? String == "19ffb90f05d983eac16194dc87e494bcfdfe38ce", e["parserCommit"] as? String == "cbe43755dbffd68a60da860b4db34f17d78e4e88", e["devicePersistence"] as? Bool == false, e["serverPersistence"] as? Bool == false,
              same(e["selection"], review["selection"]), same(e["binding"], review["binding"]), let fetched = e["fetchedAt"] as? Double, fetched >= sentAt - 5000, fetched <= now(), let earliest = review["fetchedAt"] as? Double, fetched >= earliest,
              let expiry = e["displayUntil"] as? Double, let maxExpiry = review["displayUntil"] as? Double, expiry <= maxExpiry, expiry > now(), expiry > fetched else { completionHandler(.cancel); clear(); return }
        // This is an authenticated, pinned native receipt constrained by the independent enrollment policy.
        review["fetchedAt"] = fetched; review["displayUntil"] = expiry; envelope = e; verifiedReview = review; completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock(); defer { lock.unlock() }
        guard session === self.session, clockCurrent(), (statusMode || verifiedReview != nil), data.count <= (statusMode ? 16384 : 8388608), bytes.count <= (statusMode ? 16384 : 8388608) - data.count else { clear(); return }; bytes.append(data)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock(); defer { lock.unlock() }; guard session === self.session, completion != nil else { return }
        if statusMode {
            guard error==nil,clockCurrent(),peerVerified,clientVerified,let p=profile,let s=p["sessionAuthorization"] as? [String:Any],let o=try? object(bytes,limit:16384),o["schemaVersion"] as? String=="soulgolf.gps.enrollment-status.v1",o["active"] as? Bool==true,same(o["enrollmentId"],p["enrollmentId"]),same(o["sessionId"],s["sessionId"]),same(o["clientCertificateSHA256"],p["clientCertificateSHA256"]),same(o["binding"],s["binding"]),let checked=o["checkedAt"] as? Double,checked>=sentAt-5000,checked<=now(),let until=o["validUntil"] as? Double,until>now(),until<=checked+30000,let end=s["expiresAt"] as? Double,until<=end else{clear();return}
            record("status-pass");statusUntil=until;statusMode=false;let finish=completion;completion=nil;deadlineTimer?.cancel();deadlineTimer=nil;bytes.removeAll(keepingCapacity:false);self.task=nil;session.finishTasksAndInvalidate();self.session=nil;finish?(.success(["active":true,"validUntil":until]));return
        }
        guard error == nil, clockCurrent(), peerVerified, clientVerified, let review = verifiedReview, let end = review["displayUntil"] as? Double, end > now(), let envelope, let body = String(data: bytes, encoding: .utf8) else { clear(); return }
        let finish = completion; completion = nil; deadlineTimer?.cancel(); deadlineTimer = nil; bytes.removeAll(keepingCapacity: false); self.envelope = nil; verifiedReview = nil; self.task = nil; session.finishTasksAndInvalidate(); self.session = nil
        record("receive-complete");finish?(.success(["body": body, "envelope": envelope, "review": review, "peerVerified": true, "identityVerified": true]))
    }
}
