import Foundation
import Security
import CryptoKit
#if canImport(UIKit)
import UIKit
#endif

// Read-only authenticated cache proof transport. No course/API/download URL exists here.
final class SoulGolfDeviceCacheAccess: NSObject, URLSessionDataDelegate, @unchecked Sendable {
 enum Failure: Error { case closed }
 private let lock = NSRecursiveLock()
 private var session: URLSession?, task: URLSessionDataTask?, finish: ((Result<[String: Any], Error>) -> Void)?
 private var bytes = Data(), anchor: SecCertificate?, identity: SecIdentity?, profile: [String: Any] = [:]
 private var peer = false, client = false, expectedMember = "", expectedCourse = ""
 private var cache: SoulGolfDeviceCourseCache?
 private var signedPermission: SoulGolfDeviceCourseCache.Signed?, signedAccess: SoulGolfDeviceCourseCache.Signed?
 private var proofUntil: Int64 = 0, generation = 0, loadedMember = ""
 private var observers:[NSObjectProtocol]=[]
 override init(){super.init()
  #if canImport(UIKit)
  observers.append(NotificationCenter.default.addObserver(forName:UIApplication.willResignActiveNotification,object:nil,queue:nil){[weak self] _ in self?.clear()})
  #endif
 }
 deinit{for observer in observers{NotificationCenter.default.removeObserver(observer)};task?.cancel();session?.invalidateAndCancel()}
 private func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
 private func load(_ member: String) throws {
  guard member.range(of: "^[-A-Za-z0-9_]{1,150}$", options: .regularExpression) != nil else { throw Failure.closed }
  if loadedMember == member, cache != nil { return }
  cache?.logout(); cache = nil; signedAccess = nil; signedPermission = nil; proofUntil = 0
  var result: CFTypeRef?
  let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.soulanova.golf.gps.native-review.v1", kSecAttrAccount as String: "rhkaerduobytsmezllpe", kSecReturnData as String: true, kSecReturnAttributes as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
  guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let item = result as? [String: Any],
   item[kSecAttrAccessible as String] as? String == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String,
   let data = item[kSecValueData as String] as? Data, data.count <= 65536, var p = try JSONSerialization.jsonObject(with: data) as? [String: Any],
   p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2", p["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe", p["memberScope"] as? String == member,
   let install = p["installationScope"] as? String, let cert = p["caDERBase64"] as? String, let der = Data(base64Encoded: cert), let ca = SecCertificateCreateWithData(nil, der as CFData) else { throw Failure.closed }
  let signed = p["signedProfile"]; for key in ["sessionAuthorization", "signedProfile", "signedSession"] { p.removeValue(forKey: key) }
  // Historical signed trust/device binding is not the 30-minute acquisition authorization.
  try SoulGolfGPSV2.signed(signed, expected: p, ca: ca, limit: 16384)
  var identities: CFTypeRef?
  let iq: [String: Any] = [kSecClass as String: kSecClassIdentity, kSecAttrLabel as String: "com.soulanova.golf.gps.client-identity.v1", kSecReturnRef as String: true, kSecMatchLimit as String: kSecMatchLimitAll]
  guard SecItemCopyMatching(iq as CFDictionary, &identities) == errSecSuccess, let list = identities as? [SecIdentity], list.count <= 32 else { throw Failure.closed }
  var selected: SecIdentity?
  for value in list { var cert: SecCertificate?, key: SecKey?
   if SecIdentityCopyCertificate(value, &cert) == errSecSuccess, let cert, hash(SecCertificateCopyData(cert) as Data) == p["clientCertificateSHA256"] as? String,
    SecIdentityCopyPrivateKey(value, &key) == errSecSuccess, let key, let attributes = SecKeyCopyAttributes(key) as? [String: Any], attributes[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String { selected = value; break }
  }
  guard let selected else { throw Failure.closed }
  let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SoulGolfDeviceCourseCache", isDirectory: true)
  cache = try SoulGolfDeviceCourseCache(ca: ca, member: member, installation: install, directory: root, keychainService: "com.soulanova.golf.device-course-cache.v1")
  profile = p; anchor = ca; identity = selected; loadedMember = member
 }
 private func signed<T: Decodable>(_ value: Any, _: T.Type) throws -> T { try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: value)) }
 private func verified<T: Decodable>(_ value: SoulGolfDeviceCourseCache.Signed, _: T.Type) throws -> T {
  guard let ca = anchor, value.algorithm == "ECDSA-SHA256", value.payloadBase64.count <= 32768, value.signatureBase64.count <= 256,
   let data = Data(base64Encoded: value.payloadBase64), data.count <= 16384, let signature = Data(base64Encoded: value.signatureBase64), let key = SecCertificateCopyKey(ca), SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, data as CFData, signature as CFData, nil) else { throw Failure.closed }
  return try JSONDecoder().decode(T.self, from: data)
 }
 private func frame(_ course: String) throws -> [String: Any] {
  guard let cache, let access = signedAccess, let read = try cache.restore(publicId: course, access: access) else { return ["status": "miss"] }
  var result:[String:Any] = ["status": "hit", "schemaVersion": "soulgolf.device-course-cache-view.v1", "handle": UUID().uuidString, "memberScope": loadedMember, "installationScope": profile["installationScope"]!, "publicId": course, "originalFetchedAt": read.record.fetchedAt, "cacheExpiresAt": read.record.expiresAt, "accessValidUntil": read.accessValidUntil, "normalized": try JSONSerialization.jsonObject(with: read.normalized)]
  if let selected=read.selection {var value:[String:Any] = ["holeNumber":selected.holeNumber];if let c=selected.courseIdJSON{value["courseId"]=try JSONSerialization.jsonObject(with:Data(c.utf8),options:[.fragmentsAllowed])};if let t=selected.teeIdJSON{value["teeId"]=try JSONSerialization.jsonObject(with:Data(t.utf8),options:[.fragmentsAllowed])};result["selection"]=value};return result
 }
 func open(member: String, token: String, publicId: String, forceRefresh: Bool = false, completion: @escaping (Result<[String: Any], Error>) -> Void) {
  lock.lock(); defer { lock.unlock() }
  do {
   guard finish == nil, publicId.range(of: "^[-A-Za-z0-9_]{1,150}$", options: .regularExpression) != nil else { throw Failure.closed }
   try load(member)
   if expectedCourse != publicId { signedAccess=nil;signedPermission=nil;proofUntil=0;expectedCourse=publicId }
   if signedAccess == nil,let cache,let saved=try? cache.restoreAccess(publicId:publicId) {let a: SoulGolfDeviceCourseCache.Access=try verified(saved,SoulGolfDeviceCourseCache.Access.self);signedAccess=saved;proofUntil=a.validUntil}
   if !forceRefresh,signedAccess != nil,proofUntil > Int64(Date().timeIntervalSince1970 * 1000) {let result=try frame(publicId);if result["status"] as? String == "hit" {completion(.success(result));return}}

   guard !token.isEmpty, token.utf8.count <= 16384, !token.contains("\r"), !token.contains("\n"), let origin = profile["origin"] as? String, let base = URL(string: origin), base.scheme == "https", base.host != nil, base.user == nil, base.password == nil, base.query == nil, base.fragment == nil, base.path.isEmpty || base.path == "/", let url = URL(string: origin.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/session5/course-cache-access") else { throw Failure.closed }
   expectedMember = member; expectedCourse = publicId; peer = false; client = false; bytes = Data(); finish = completion
   var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 30)
   request.httpMethod = "POST"; request.httpBody = try JSONSerialization.data(withJSONObject: ["publicId": publicId]); request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization"); request.setValue("application/json", forHTTPHeaderField: "Content-Type"); request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
   let config = URLSessionConfiguration.ephemeral; config.urlCache = nil; config.httpCookieStorage = nil; config.urlCredentialStorage = nil; config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
   let session = URLSession(configuration: config, delegate: self, delegateQueue: nil); self.session = session; task = session.dataTask(with: request); task?.resume()
  } catch { completion(.failure(error)) }
 }
 func watchBinding(member:String,token:String,publicId:String,hole:Int,roundId:String,sequence:Int,completion:@escaping(Result<[String:Any],Error>)->Void){
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDerivedWatchEnabled") as? Bool == true else{completion(.failure(Failure.closed));return}
  // A fresh authenticated access request proves the current member; a historical saved access hit is insufficient.
  open(member:member,token:token,publicId:publicId,forceRefresh:true){[weak self] result in
   guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
   do{let value=try result.get();guard value["status"] as? String=="hit",self.loadedMember==member,self.expectedCourse==publicId,let cache=self.cache,let access=self.signedAccess,let permission=self.signedPermission,let identity=self.identity,let read=try cache.restore(publicId:publicId,access:access) else{throw Failure.closed}
    let a:SoulGolfDeviceCourseCache.Access=try self.verified(access,SoulGolfDeviceCourseCache.Access.self),p:SoulGolfDeviceCourseCache.Permission=try self.verified(permission,SoulGolfDeviceCourseCache.Permission.self)
    completion(.success(try SoulGolfDerivedWatchBinding.make(read:read,access:a,sourcePermission:p,profile:self.profile,identity:identity,holeNumber:hole,roundId:roundId,sequence:sequence,now:Int64(Date().timeIntervalSince1970*1000))))
   }catch{completion(.failure(error))}
  }
 }
 func commit(member: String, acquisition: [String: Any], normalized: String) throws -> [String: Any] {
  lock.lock(); defer { lock.unlock() }; try load(member)
  guard normalized.utf8.count <= 16_777_216, let cache, let permission = signedPermission, let access = signedAccess else { throw Failure.closed }
  try cache.commit(permission: permission, access: access, signedAcquisition: signed(acquisition, SoulGolfDeviceCourseCache.Signed.self), normalized: Data(normalized.utf8))
  return try frame(expectedCourse)
 }
 func select(member:String,publicId:String,selection:[String:Any])throws{
  lock.lock();defer{lock.unlock()};try load(member);guard let cache,let proof=signedAccess,publicId==expectedCourse,let hole=selection["holeNumber"] as? Int else{throw Failure.closed}
  func encoded(_ value:Any?)throws->String?{guard let value,!(value is NSNull) else{return nil};return String(data:try JSONSerialization.data(withJSONObject:value,options:[.fragmentsAllowed,.sortedKeys]),encoding:.utf8)}
  try cache.select(publicId:publicId,access:proof,selection:SoulGolfDeviceCourseCache.Selection(courseIdJSON:encoded(selection["courseId"]),teeIdJSON:encoded(selection["teeId"]),holeNumber:hole))
 }
 func clear() {
  lock.lock(); defer { lock.unlock() }; generation += 1; cache?.logout(); cache = nil; loadedMember = ""; signedAccess = nil; signedPermission = nil; proofUntil = 0; profile = [:]; identity = nil; anchor = nil
  let done = finish; finish = nil; task?.cancel(); task = nil; session?.invalidateAndCancel(); session = nil; bytes.removeAll(keepingCapacity: false); done?(.failure(Failure.closed))
 }
 private func complete(_ result: Result<[String: Any], Error>) { let done = finish; finish = nil; task = nil; session?.finishTasksAndInvalidate(); session = nil; bytes.removeAll(keepingCapacity: false); done?(result) }
 func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
 func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
  lock.lock(); defer { lock.unlock() }
  guard session === self.session, let host = URL(string: profile["origin"] as? String ?? "")?.host, challenge.protectionSpace.host == host else { completionHandler(.cancelAuthenticationChallenge, nil); return }
  if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = challenge.protectionSpace.serverTrust, let ca = anchor {
   SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, host as CFString)); SecTrustSetAnchorCertificates(trust, [ca] as CFArray); SecTrustSetAnchorCertificatesOnly(trust, true)
   guard SecTrustEvaluateWithError(trust, nil), let cert = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first, hash(SecCertificateCopyData(cert) as Data) == profile["serverCertificateSHA256"] as? String else { completionHandler(.cancelAuthenticationChallenge, nil); return }
   peer = true; completionHandler(.useCredential, URLCredential(trust: trust)); return
  }
  if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodClientCertificate, let identity { client = true; completionHandler(.useCredential, URLCredential(identity: identity, certificates: nil, persistence: .none)); return }
  completionHandler(.cancelAuthenticationChallenge, nil)
 }
 func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
  lock.lock(); defer { lock.unlock() }
  guard session === self.session, let http = response as? HTTPURLResponse, http.statusCode == 200, http.value(forHTTPHeaderField: "Cache-Control")?.lowercased().contains("no-store") == true else { completionHandler(.cancel); return }; completionHandler(.allow)
 }
 func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
  lock.lock(); defer { lock.unlock() }; guard session === self.session, bytes.count + data.count <= 65536 else { dataTask.cancel(); return }; bytes.append(data)
 }
 func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
  lock.lock(); defer { lock.unlock() }; guard session === self.session, finish != nil else { return }
  do {
   guard error == nil, peer, client, let response = try JSONSerialization.jsonObject(with: bytes) as? [String: Any], response["schemaVersion"] as? String == "soulgolf.course-cache-access-response.v1", response["providerRequests"] as? Int == 0, response["paidRequestsAuthorized"] as? Int == 0 else { throw Failure.closed }
   let permission: SoulGolfDeviceCourseCache.Signed = try signed(response["signedPermission"] as Any, SoulGolfDeviceCourseCache.Signed.self), access: SoulGolfDeviceCourseCache.Signed = try signed(response["signedAccess"] as Any, SoulGolfDeviceCourseCache.Signed.self)
   let p: SoulGolfDeviceCourseCache.Permission = try verified(permission, SoulGolfDeviceCourseCache.Permission.self), a: SoulGolfDeviceCourseCache.Access = try verified(access, SoulGolfDeviceCourseCache.Access.self)
   guard p.memberScope == expectedMember, p.installationScope == profile["installationScope"] as? String, p.publicId == expectedCourse, a.memberScope == expectedMember, a.installationScope == p.installationScope, a.publicId == expectedCourse, let raw = Data(base64Encoded: permission.payloadBase64), response["permissionSHA256"] as? String == hash(raw) else { throw Failure.closed }
   signedPermission = permission; signedAccess = access; proofUntil = a.validUntil
   complete(.success(try frame(expectedCourse)))
  } catch { complete(.failure(error)) }
 }
}
