import Foundation
import CryptoKit
import Security
#if canImport(UIKit)
import UIKit
#endif

// Only the account/origin-bound device signing key is Keychain-persisted. No course/JWT/pairing persistence.
// No URLCache, cookies, URL credential store, files, background sessions or request/response logging.
// Foundation and JS buffers are released, not claimed to be physically zeroed.
final class SoulGolfTransientHTTPS: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let lock = NSRecursiveLock()
    private var key: Curve25519.Signing.PrivateKey?
    private var scopeClass = "SYNTHETIC"
    private var keychainAccount: String?
    private let keychainService = "com.soulanova.golf.development.enrollment.v1"
    private var origin: URL?
    private var deadline: Date?
    private var task: URLSessionDataTask?
    private var session: URLSession?
    private var data = Data()
    private var responseHeaders: [String: String] = [:]
    private var completion: ((Result<(String, [String: String]), Error>) -> Void)?
    private var attempted = false
    private var enrollmentAttempted = false
    private var expiryTimer: DispatchSourceTimer?
    private var backgroundObserver: NSObjectProtocol?
    private let now: () -> Date
    enum Failure: Error { case unavailable, enrollmentRequired, expired, revoked, signedOut, disconnected }
    init(now: @escaping () -> Date = Date.init) {
        self.now = now
        super.init()
        #if canImport(UIKit)
        backgroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { [weak self] _ in self?.clear() }
        #endif
    }
    deinit { expiryTimer?.cancel(); if let observer = backgroundObserver { NotificationCenter.default.removeObserver(observer) }; task?.cancel(); session?.invalidateAndCancel() }
    func begin(origin: String, until: Date, development: Bool, scopeClass: String = "SYNTHETIC", memberId: String? = nil) throws -> String {
        lock.lock(); defer { lock.unlock() }
        clear()
        guard ["SYNTHETIC", "SCHEMA_FIXTURE", "STRACKA_INTERNAL"].contains(scopeClass), development, let url = URL(string: origin), url.scheme == "https", url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.path.isEmpty || url.path == "/", let host = url.host, !["localhost","127.0.0.1","0.0.0.0","::1","[::1]"].contains(host),
              until > now(), until.timeIntervalSince(now()) <= 600 else { throw Failure.unavailable }
        self.scopeClass = scopeClass; self.origin = url; deadline = until
        if scopeClass != "SYNTHETIC" {
            guard let memberId, UUID(uuidString: memberId) != nil, host == "golf-dev.soulanova.com" else { throw Failure.unavailable }
            let binding = "rhkaerduobytsmezllpe\n" + url.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "\n" + memberId
            let account = SHA256.hash(data: Data(binding.utf8)).map { String(format: "%02x", $0) }.joined()
            keychainAccount = account; key = try deviceKey(account)
        } else { key = Curve25519.Signing.PrivateKey() }
        attempted = false; enrollmentAttempted = false
        scheduleExpiry(until)
        return key!.publicKey.rawRepresentation.base64EncodedString() // Public enrollment proof only, not automatic authorization.
    }
    func request(accessToken: String, body: String, grantId: String, finish: @escaping (Result<(String, [String: String]), Error>) -> Void) {
        lock.lock(); defer { lock.unlock() }
        guard !attempted, task == nil, origin != nil, let deadline, deadline > now(), let key, !accessToken.isEmpty, accessToken.utf8.count <= 8192,
              let bytes = body.data(using: .utf8), bytes.count <= 2048,
              let input = try? JSONSerialization.jsonObject(with: bytes) as? [String: String], Set(input.keys) == Set(["publicId","requestId"]),
              let publicId = input["publicId"], let requestId = input["requestId"], [publicId,requestId,grantId].allSatisfy({ $0.range(of: "^[A-Za-z0-9_-]{1,150}$", options: .regularExpression) != nil }) else { finish(.failure(Failure.unavailable)); return }
        attempted = true // Never auto-reset after ambiguous delivery.
        let canonical = "{\"publicId\":\"\(publicId)\",\"requestId\":\"\(requestId)\"}"
        let timestamp = String(Int64(now().timeIntervalSince1970 * 1000)), nonce = UUID().uuidString
        func sha(_ value: String) -> String { SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined() }
        let proof = ["soulgolf-native-proof-v1","POST","/course-once",sha(canonical),grantId,timestamp,nonce,sha(accessToken)].joined(separator: "\n")
        guard let signature = try? key.signature(for: Data(proof.utf8)) else { finish(.failure(Failure.unavailable)); return }
        sendRequest(path: "course-once", body: canonical, headers: ["Authorization":"Bearer " + accessToken,"X-SoulGolf-Time":timestamp,"X-SoulGolf-Nonce":nonce,"X-SoulGolf-Request":requestId,"X-SoulGolf-Grant":grantId,"X-SoulGolf-Proof":signature.base64EncodedString()], finish: finish)
    }
    func enroll(accessToken: String, pairingCode: String, finish: @escaping (Result<(String, [String: String]), Error>) -> Void) {
        lock.lock(); defer { lock.unlock() }
        guard !enrollmentAttempted, task == nil, origin != nil, let deadline, deadline > now(), let key, !accessToken.isEmpty, accessToken.utf8.count <= 8192,
              pairingCode.range(of: "^[A-Za-z0-9_-]{32,100}$", options: .regularExpression) != nil else { finish(.failure(Failure.unavailable)); return }
        enrollmentAttempted = true
        var input: [String: Any] = ["installationPublicKey":key.publicKey.rawRepresentation.base64EncodedString(),"sentAt":Int64(now().timeIntervalSince1970 * 1000),"until":Int64(deadline.timeIntervalSince1970 * 1000),"nonce":UUID().uuidString]
        if scopeClass != "SYNTHETIC" { input["scopeClass"] = scopeClass }
        guard let data = try? JSONSerialization.data(withJSONObject: input, options: [.sortedKeys]), let body = String(data: data, encoding: .utf8) else { finish(.failure(Failure.unavailable)); return }
        func sha(_ value: String) -> String { SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined() }
        let proof = ["soulgolf-native-enroll-v1",sha(body),sha(accessToken),sha(pairingCode)].joined(separator: "\n")
        guard let signature = try? key.signature(for: Data(proof.utf8)) else { finish(.failure(Failure.unavailable)); return }
        sendRequest(path:"enroll",body:body,headers:["Authorization":"Bearer " + accessToken,"X-SoulGolf-Pairing":pairingCode,"X-SoulGolf-Proof":signature.base64EncodedString()],finish:finish)
    }
    // WhenUnlocked/ThisDeviceOnly: no iCloud sync or migration; inaccessible while phone is locked.
    private func deviceKey(_ account: String) throws -> Curve25519.Signing.PrivateKey {
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:keychainService,kSecAttrAccount as String:account,kSecAttrSynchronizable as String:false]
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query.merging([kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]) { a,_ in a } as CFDictionary, &result)
        if status == errSecSuccess, let bytes = result as? Data { return try Curve25519.Signing.PrivateKey(rawRepresentation: bytes) }
        guard status == errSecItemNotFound else { throw Failure.unavailable }
        let key = Curve25519.Signing.PrivateKey()
        let add = query.merging([kSecValueData as String:key.rawRepresentation,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { a,_ in a }
        let saved = SecItemAdd(add as CFDictionary,nil)
        if saved == errSecDuplicateItem { return try deviceKey(account) }
        guard saved == errSecSuccess else { throw Failure.unavailable }; return key
    }
    func device(action: String, accessToken: String, pairingCode: String?, finish: @escaping (Result<(String,[String:String]),Error>)->Void) {
        lock.lock(); defer { lock.unlock() }
        guard ["status","connect","enroll","revoke"].contains(action), scopeClass != "SYNTHETIC", keychainAccount != nil, task == nil, let key, let deadline, deadline > now(), !accessToken.isEmpty, accessToken.utf8.count <= 8192 else { finish(.failure(Failure.unavailable));return }
        let code = pairingCode ?? ""
        guard action == "enroll" ? code.range(of:"^[A-Za-z0-9_-]{32,100}$",options:.regularExpression) != nil : code.isEmpty else { finish(.failure(Failure.unavailable));return }
        let input:[String:Any] = ["installationPublicKey":key.publicKey.rawRepresentation.base64EncodedString(),"scopeClass":scopeClass,"sentAt":Int64(now().timeIntervalSince1970*1000),"until":Int64(deadline.timeIntervalSince1970*1000),"nonce":UUID().uuidString]
        guard let data = try? JSONSerialization.data(withJSONObject:input,options:[.sortedKeys]),let body=String(data:data,encoding:.utf8) else { finish(.failure(Failure.unavailable));return }
        func sha(_ v:String)->String { SHA256.hash(data:Data(v.utf8)).map{String(format:"%02x",$0)}.joined() }
        let path="device/"+action, proof=["soulgolf-device-v1","/"+path,sha(body),sha(accessToken),sha(code)].joined(separator:"\n")
        guard let signature=try? key.signature(for:Data(proof.utf8)) else { finish(.failure(Failure.unavailable));return }
        var headers=["Authorization":"Bearer "+accessToken,"X-SoulGolf-Proof":signature.base64EncodedString()];if !code.isEmpty { headers["X-SoulGolf-Pairing"]=code }
        sendRequest(path:path,body:body,headers:headers,finish:finish)
    }
    private func sendRequest(path: String, body: String, headers: [String: String], finish: @escaping (Result<(String, [String: String]), Error>) -> Void) {
        guard let origin, let deadline, deadline > now(), task == nil else { finish(.failure(Failure.unavailable)); return }
        var request = URLRequest(url: origin.appendingPathComponent(path), cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: min(30, deadline.timeIntervalSince(now())))
        request.setValue(scopeClass, forHTTPHeaderField: "X-SoulGolf-Client-Scope")
        request.httpMethod = "POST"; request.httpBody = Data(body.utf8)
        for (name,value) in headers.merging(["Content-Type":"application/json","Accept":"application/json","Cache-Control":"no-store"], uniquingKeysWith: { first,_ in first }) { request.setValue(value, forHTTPHeaderField: name) }
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = []; config.urlCache = nil; config.httpCookieStorage = nil; config.httpShouldSetCookies = false; config.urlCredentialStorage = nil
        config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData; config.timeoutIntervalForRequest = 30; config.timeoutIntervalForResource = 35
        let queue = OperationQueue(); queue.maxConcurrentOperationCount = 1
        completion = finish; data.removeAll(keepingCapacity: false); responseHeaders = [:]
        session = URLSession(configuration: config, delegate: self, delegateQueue: queue)
        task = session!.dataTask(with: request); task!.resume()
    }
    private func scheduleExpiry(_ date: Date) {
        expiryTimer?.cancel()
        let timer = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
        timer.schedule(deadline: .now() + max(0, date.timeIntervalSince(now())))
        timer.setEventHandler { [weak self] in self?.clear() }
        expiryTimer = timer; timer.resume()
    }
    func clear() {
        lock.lock(); defer { lock.unlock() }
        let callback = completion; completion = nil
        expiryTimer?.cancel(); expiryTimer = nil
        task?.cancel(); session?.invalidateAndCancel(); task = nil; session = nil
        data.removeAll(keepingCapacity: false); responseHeaders = [:]; key = nil; origin = nil; deadline = nil; scopeClass = "SYNTHETIC"; keychainAccount = nil
        callback?(.failure(Failure.unavailable))
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        lock.lock(); defer { lock.unlock() }
        if let r=response as? HTTPURLResponse, r.statusCode != 200, task === dataTask {
            let state: Failure
            switch r.statusCode { case 428:state = .enrollmentRequired;case 403:state = dataTask.originalRequest?.url?.path == "/device/enroll" ? .enrollmentRequired : .disconnected;case 419:state = .expired;case 410:state = .revoked;case 401:state = .signedOut;default:state = .disconnected }
            let callback=completion;completion=nil;completionHandler(.cancel);callback?(.failure(state));return
        }
        guard task === dataTask, let deadline, deadline > now(), let r = response as? HTTPURLResponse, r.statusCode == 200,
              r.mimeType == "application/json", r.expectedContentLength <= 8 * 1024 * 1024,
              r.value(forHTTPHeaderField: "Cache-Control")?.lowercased().split(separator: ",").contains(where: { $0.trimmingCharacters(in: .whitespaces).split(separator: ";").first == "no-store" }) == true,
              r.value(forHTTPHeaderField: "X-SoulGolf-Device-Persistence") == "disabled",
              let fetched = Double(r.value(forHTTPHeaderField: "X-SoulGolf-Fetched-At") ?? ""), fetched.isFinite, fetched >= 0, fetched <= now().timeIntervalSince1970 * 1000,
              let until = Double(r.value(forHTTPHeaderField: "X-SoulGolf-Display-Until") ?? ""), until.isFinite, until > now().timeIntervalSince1970 * 1000, until > fetched, until <= deadline.timeIntervalSince1970 * 1000 else { completionHandler(.cancel); return }
        self.deadline = Date(timeIntervalSince1970: until / 1000); scheduleExpiry(self.deadline!)
        responseHeaders = ["cache-control":"private, no-store","x-soulgolf-device-persistence":"disabled","x-soulgolf-fetched-at":String(fetched),"x-soulgolf-display-until":String(until)]
        completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive chunk: Data) {
        lock.lock(); defer { lock.unlock() }
        guard task === dataTask, let deadline, now() < deadline, data.count + chunk.count <= 8 * 1024 * 1024 else { clear(); return }
        data.append(chunk)
    }
    func urlSession(_ session: URLSession, task completedTask: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock(); defer { lock.unlock() }
        guard task === completedTask else { return }
        let callback = completion; completion = nil
        let result: Result<(String, [String: String]), Error>
        if error == nil, !responseHeaders.isEmpty, let deadline, now() < deadline, let body = String(data: data, encoding: .utf8) { result = .success((body,responseHeaders)) } else { result = .failure(Failure.unavailable) }
        task = nil; session.finishTasksAndInvalidate(); self.session = nil; data.removeAll(keepingCapacity: false); responseHeaders = [:]
        callback?(result)
    }
}
