import Foundation
import Security
import CryptoKit
import CoreFoundation

/// Sanitized error details for the owner-field profile-only migration path.
/// Never carries request/response bodies, bearer tokens, certificates, or profile data.
struct SoulGolfProfileMigrationFailure: Error {
 let operation: String
 let errorDomain: String
 let errorCode: Int
 let httpStatus: Int?
 let serverCode: String?

 init(operation: String, errorDomain: String, errorCode: Int, httpStatus: Int?, serverCode: String? = nil) {
  self.operation = operation
  self.errorDomain = errorDomain
  self.errorCode = errorCode
  self.httpStatus = httpStatus
  self.serverCode = serverCode
 }

 static func wrapping(_ error: Error, operation: String, httpStatus: Int? = nil) -> SoulGolfProfileMigrationFailure {
  if let failure = error as? SoulGolfProfileMigrationFailure { return failure }
  let value = error as NSError
  return SoulGolfProfileMigrationFailure(operation: operation, errorDomain: value.domain, errorCode: value.code, httpStatus: httpStatus)
 }

 var bridgeUserInfo: [String: Any] {
  var value: [String: Any] = ["soulGolfOperation": operation, "soulGolfErrorDomain": errorDomain, "soulGolfErrorCode": errorCode]
  if let httpStatus { value["soulGolfHTTPStatus"] = httpStatus }
  if serverCode == "DEVICE_ENROLLMENT_REVOKED" { value["soulGolfServerCode"] = serverCode! }
  return value
 }
 var bridgeError: NSError { NSError(domain:errorDomain,code:errorCode,userInfo:bridgeUserInfo) }
}
#if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
import UIKit
#endif
#if canImport(UIKit)
import UIKit
#endif
#if canImport(WatchConnectivity)
import WatchConnectivity
#endif

// Read-only authenticated cache proof transport. No course/API/download URL exists here.
final class SoulGolfDeviceCacheAccess: NSObject, URLSessionDataDelegate, @unchecked Sendable {
 private var ownerFieldTestCacheEnabled: Bool {
  #if SOULGOLF_OWNER_FIELD_TEST
  true
  #else
  false
  #endif
 }
 enum Failure: Error { case closed }
 enum DirectWatchSnapshotFailure: Error {
  case ownerFieldGate
  case memberContext, developmentConfiguration, deviceProfile, trustAnchor, pairingBinding
  case pairingSessionUnavailable, pairingSessionInactive, pairingWatchUnpaired, pairingWatchAppMissing
  case pairingWatchUnreachable, pairingProofMissing, pairingProofClockInvalid, pairingProofStale
  case signerPin, encryptedCacheOrSignedAccess, cacheAccessRejected, cacheAccessSuspended, cacheExpired, cacheClock, cacheStorage, cacheBinding, phoneCertificate
  case sourcePermissionOrCourseFacts, sourceEvidence, sourceUnitEvidence, courseFacts, holeIdentity, courseSelection, courseSelectionDetail(SoulGolfDirectCacheWatchV3.SelectionFailure), snapshotSchema, snapshotSignature, snapshotExpiry, snapshotEncoding
  var diagnosticCode: String {
   switch self {
   case .ownerFieldGate: return "GOLF_WATCH_V3_SNAPSHOT_OWNER_FIELD_GATE"
   case .memberContext: return "GOLF_WATCH_V3_SNAPSHOT_MEMBER_CONTEXT"
   case .developmentConfiguration: return "GOLF_WATCH_V3_SNAPSHOT_DEVELOPMENT_CONFIGURATION"
   case .deviceProfile: return "GOLF_WATCH_V3_SNAPSHOT_DEVICE_PROFILE"
   case .trustAnchor: return "GOLF_WATCH_V3_SNAPSHOT_TRUST_ANCHOR"
   case .pairingBinding: return "GOLF_WATCH_V3_SNAPSHOT_PAIRING_BINDING"
   case .pairingSessionUnavailable: return "GOLF_WATCH_V3_PAIRING_SESSION_UNAVAILABLE"
   case .pairingSessionInactive: return "GOLF_WATCH_V3_PAIRING_SESSION_INACTIVE"
   case .pairingWatchUnpaired: return "GOLF_WATCH_V3_PAIRING_WATCH_UNPAIRED"
   case .pairingWatchAppMissing: return "GOLF_WATCH_V3_PAIRING_WATCH_APP_MISSING"
   case .pairingWatchUnreachable: return "GOLF_WATCH_V3_PAIRING_WATCH_UNREACHABLE"
   case .pairingProofMissing: return "GOLF_WATCH_V3_PAIRING_PROOF_MISSING"
   case .pairingProofClockInvalid: return "GOLF_WATCH_V3_PAIRING_PROOF_CLOCK_INVALID"
   case .pairingProofStale: return "GOLF_WATCH_V3_PAIRING_PROOF_STALE"
   case .signerPin: return "GOLF_WATCH_V3_SNAPSHOT_SIGNER_PIN"
   case .encryptedCacheOrSignedAccess: return "GOLF_WATCH_V3_SNAPSHOT_ENCRYPTED_CACHE_OR_ACCESS"
   case .cacheAccessRejected: return "GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_REJECTED"
   case .cacheAccessSuspended: return "GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_SUSPENDED"
   case .cacheExpired: return "GOLF_WATCH_V3_SNAPSHOT_CACHE_EXPIRED"
   case .cacheClock: return "GOLF_WATCH_V3_SNAPSHOT_TRUSTED_CLOCK"
   case .cacheStorage: return "GOLF_WATCH_V3_SNAPSHOT_CACHE_STORAGE"
   case .cacheBinding: return "GOLF_WATCH_V3_SNAPSHOT_CACHE_BINDING"
   case .phoneCertificate: return "GOLF_WATCH_V3_SNAPSHOT_PHONE_CERTIFICATE"
   case .sourcePermissionOrCourseFacts: return "GOLF_WATCH_V3_SNAPSHOT_SOURCE_FACTS"
   case .sourceEvidence: return "GOLF_WATCH_V3_SNAPSHOT_SOURCE_EVIDENCE"
   case .sourceUnitEvidence: return "GOLF_WATCH_V3_SNAPSHOT_SOURCE_UNIT_EVIDENCE"
   case .courseFacts: return "GOLF_WATCH_V3_SNAPSHOT_COURSE_FACTS"
   case .holeIdentity: return "GOLF_WATCH_V3_SNAPSHOT_HOLE_IDENTITY"
   case .courseSelection: return "GOLF_WATCH_V3_SNAPSHOT_COURSE_SELECTION"
   case .courseSelectionDetail(let detail): return "GOLF_WATCH_V3_" + detail.rawValue.uppercased()
   case .snapshotSchema: return "GOLF_WATCH_V3_SNAPSHOT_SCHEMA"
   case .snapshotSignature: return "GOLF_WATCH_V3_SNAPSHOT_SIGNATURE"
   case .snapshotExpiry: return "GOLF_WATCH_V3_SNAPSHOT_EXPIRY"
   case .snapshotEncoding: return "GOLF_WATCH_V3_SNAPSHOT_ENCODING"
   }
  }
  static func map(_ failure: SoulGolfDirectCacheWatchV3.Failure) -> Self {
   switch failure {
   case .selection: return .courseSelection
   case .selectionDetail(let detail): return .courseSelectionDetail(detail)
   case .schema: return .snapshotSchema
   case .signature: return .snapshotSignature
   case .expiry: return .snapshotExpiry
   case .encoding: return .snapshotEncoding
   case .source: return .sourcePermissionOrCourseFacts
   case .sourceEvidence: return .sourceEvidence
   case .sourceUnitEvidence: return .sourceUnitEvidence
   case .courseFacts: return .courseFacts
   case .holeIdentity: return .holeIdentity
   case .identity: return .cacheBinding
   }
  }
  var transientPairingReadiness: Bool {
   switch self {
   case .pairingSessionInactive, .pairingWatchUnreachable, .pairingProofMissing, .pairingProofStale: return true
   default: return false
   }
  }
 }
 enum WatchPairingAttestationFailure: Error {
  case developmentChallengeSignatureInvalid
  case developmentSignerPinMissingOrUntrusted
  case challengePayloadNonceIdentityOrExpiryMismatch
  case secureEnclaveKeyOrCertificateLookupFailed
  case secureEnclaveSigningFailed
  case phoneAttestationSerializationOrFormatFailed
  var diagnostic: (stage: String, code: String) {
   switch self {
   case .developmentChallengeSignatureInvalid: return ("development-challenge-signature", "development-challenge-signature-invalid")
   case .developmentSignerPinMissingOrUntrusted: return ("development-signer-pin", "development-signer-pin-missing-or-untrusted")
   case .challengePayloadNonceIdentityOrExpiryMismatch: return ("challenge-validation", "challenge-payload-nonce-identity-or-expiry-mismatch")
   case .secureEnclaveKeyOrCertificateLookupFailed: return ("secure-enclave-identity-lookup", "secure-enclave-key-or-certificate-lookup-failed")
   case .secureEnclaveSigningFailed: return ("secure-enclave-signing", "secure-enclave-signing-failed")
   case .phoneAttestationSerializationOrFormatFailed: return ("phone-attestation-format", "phone-attestation-serialization-or-format-failed")
   }
  }
 }
 private enum CloudFailure: Error { case network, denied, invalid }
 private final class CloudTransport: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private struct Challenge: Decodable { let schemaVersion, nonce, publicId, installationScope: String; let issuedAt, expiresAt: Int64 }
  private struct Envelope: Decodable { let schemaVersion: String; let providerRequests: Int; let signedDecision: SoulGolfDeviceCourseCache.Signed }
  private let endpoint = URL(string: "https://rhkaerduobytsmezllpe.supabase.co/functions/v1/soulgolf-course-cache-access")!
  private let member, installation, token, apiKey: String
  private let identity: SecIdentity
  private let callback: (Result<SoulGolfDeviceCourseCache.Signed, Error>, [String: Any]) -> Void
  private var session: URLSession?, task: URLSessionDataTask?, responseOK = false, responseStatus = 0, body = Data(), stage = "challenge", completed = false
  private var trace: [String: Any] = ["challengeRequest":"not_started", "secureEnclaveSignature":"not_started", "authorizeRequest":"not_started", "signedDecision":"not_received", "failureStage":"none"]
  init(member:String, installation:String, token:String, apiKey:String, identity:SecIdentity, callback:@escaping(Result<SoulGolfDeviceCourseCache.Signed,Error>,[String:Any])->Void) {
   self.member=member;self.installation=installation;self.token=token;self.apiKey=apiKey;self.identity=identity;self.callback=callback
  }
  func start() {
   guard endpoint.host == "rhkaerduobytsmezllpe.supabase.co", token.utf8.count <= 16384, !token.isEmpty,
    apiKey.utf8.count <= 512, !apiKey.isEmpty, !token.contains("\r"), !token.contains("\n"), !apiKey.contains("\r"), !apiKey.contains("\n") else { trace["failureStage"] = "request_configuration"; finish(.failure(Failure.closed)); return }
   let config=URLSessionConfiguration.ephemeral;config.urlCache=nil;config.httpCookieStorage=nil;config.urlCredentialStorage=nil;config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
   let session=URLSession(configuration:config,delegate:self,delegateQueue:nil);self.session=session
   post(["action":"challenge","publicId":"2XS4FGGP","installationScope":installation])
  }
  func cancel(){task?.cancel();session?.invalidateAndCancel();finish(.failure(Failure.closed))}
  private func post(_ value:[String:Any]) {
   guard let session, !completed, let data=try? JSONSerialization.data(withJSONObject:value,options:[.sortedKeys]) else { finish(.failure(Failure.closed)); return }
   var request=URLRequest(url:endpoint,cachePolicy:.reloadIgnoringLocalAndRemoteCacheData,timeoutInterval:20);request.httpMethod="POST";request.httpBody=data
   request.setValue(apiKey,forHTTPHeaderField:"apikey");request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization");request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("no-store",forHTTPHeaderField:"Cache-Control")
   body.removeAll(keepingCapacity:false);responseOK=false;responseStatus=0
   trace[stage == "challenge" ? "challengeRequest" : "authorizeRequest"] = "sent"
   task=session.dataTask(with:request);task?.resume()
  }
  func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){completionHandler(nil)}
  func urlSession(_ session:URLSession,task:URLSessionTask,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
   guard session === self.session,challenge.protectionSpace.host==endpoint.host,challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust else{completionHandler(.cancelAuthenticationChallenge,nil);return}
   completionHandler(.performDefaultHandling,nil)
  }
  func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive response:URLResponse,completionHandler:@escaping(URLSession.ResponseDisposition)->Void){
   guard session === self.session,let http=response as? HTTPURLResponse else{completionHandler(.cancel);return}
   responseStatus=http.statusCode
   trace[stage == "challenge" ? "challengeHTTPStatus" : "authorizeHTTPStatus"] = http.statusCode
   let cacheControl=(http.value(forHTTPHeaderField:"Cache-Control") ?? "").lowercased()
   guard http.statusCode==200,cacheControl.contains("private"),cacheControl.contains("no-store"),cacheControl.contains("max-age=0") else{trace["failureStage"] = stage == "challenge" ? "challenge_http_or_cache_policy" : "authorize_http_or_cache_policy";completionHandler(.cancel);return}
   responseOK=true;completionHandler(.allow)
  }
  func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive data:Data){guard session === self.session,body.count+data.count<=65536 else{dataTask.cancel();return};body.append(data)}
  func urlSession(_ session:URLSession,task:URLSessionTask,didCompleteWithError error:Error?){
   guard session === self.session,!completed else{return}
   do {
    guard error==nil,responseOK else{if let error=error as NSError?,error.domain==NSURLErrorDomain{throw CloudFailure.network};if responseStatus==401 || responseStatus==403{throw CloudFailure.denied};throw CloudFailure.invalid}
    if stage=="challenge" {
     let challenge=try JSONDecoder().decode(Challenge.self,from:body),now=Int64(Date().timeIntervalSince1970*1000)
     guard challenge.schemaVersion=="soulgolf.device-cache-challenge.v1",challenge.publicId=="2XS4FGGP",challenge.installationScope==installation,
      challenge.issuedAt>=0,challenge.expiresAt==challenge.issuedAt+120_000,now>=challenge.issuedAt,now<challenge.expiresAt else{throw Failure.closed}
     trace["challengeRequest"] = "verified"
     let signature=try SoulGolfDeviceCourseCache.signChallenge(nonce:challenge.nonce,member:member,installation:installation,publicId:challenge.publicId,issuedAt:challenge.issuedAt,identity:identity)
     trace["secureEnclaveSignature"] = "created"
     stage="authorize"
     post(["action":"authorize","publicId":challenge.publicId,"installationScope":installation,"issuedAt":challenge.issuedAt,"nonce":challenge.nonce,"signatureDerBase64":signature])
    } else {
     let envelope=try JSONDecoder().decode(Envelope.self,from:body)
     guard envelope.schemaVersion=="soulgolf.course-cache-access-response.v2",envelope.providerRequests==0,
      envelope.signedDecision.algorithm=="ECDSA-SHA256",Data(base64Encoded:envelope.signedDecision.payloadBase64) != nil,
      Data(base64Encoded:envelope.signedDecision.signatureBase64) != nil else{throw Failure.closed}
     trace["signedDecision"] = "received"
     finish(.success(envelope.signedDecision))
    }
   } catch { if trace["failureStage"] as? String == "none" {
    if stage == "challenge" { trace["failureStage"] = trace["challengeRequest"] as? String == "verified" ? "secure_enclave_signature" : "challenge_validation" }
    else { trace["failureStage"] = "authorize_transport_or_validation" }
   };finish(.failure(error)) }
  }
  private func finish(_ result:Result<SoulGolfDeviceCourseCache.Signed,Error>){guard !completed else{return};completed=true;task=nil;session?.finishTasksAndInvalidate();session=nil;callback(result,trace)}
 }
 private final class CacheAuthorityTransport:NSObject,URLSessionDataDelegate,@unchecked Sendable{
  private let url:URL,host:String,serverHash:String,anchor:SecCertificate,identity:SecIdentity,token:String,permissionSHA256:String?
  private let callback:(Result<[String:Any],Error>)->Void
  private var session:URLSession?,task:URLSessionDataTask?,body=Data(),responseOK=false,peer=false,client=false,finished=false
  init(origin:String,serverHash:String,anchor:SecCertificate,identity:SecIdentity,token:String,permissionSHA256:String?,
       callback:@escaping(Result<[String:Any],Error>)->Void)throws{
   guard let base=URL(string:origin),base.scheme=="https",let host=base.host,base.user==nil,base.password==nil,base.query==nil,base.fragment==nil,
         let endpoint=URL(string:"/session5/course-cache-access",relativeTo:base)?.absoluteURL else{throw Failure.closed}
   self.url=endpoint;self.host=host;self.serverHash=serverHash;self.anchor=anchor;self.identity=identity;self.token=token;self.permissionSHA256=permissionSHA256;self.callback=callback
  }
  func start(){
   let config=URLSessionConfiguration.ephemeral;config.urlCache=nil;config.httpCookieStorage=nil;config.urlCredentialStorage=nil;config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
   let session=URLSession(configuration:config,delegate:self,delegateQueue:nil);self.session=session
   var payload:[String:Any]=["publicId":"2XS4FGGP"]
   if let permissionSHA256 { payload["permissionSHA256"]=permissionSHA256 }
   guard let bytes=try? JSONSerialization.data(withJSONObject:payload,options:[.sortedKeys]) else{finish(.failure(Failure.closed));return}
   var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalAndRemoteCacheData,timeoutInterval:15);request.httpMethod="POST";request.httpBody=bytes
   request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization");request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("no-store",forHTTPHeaderField:"Cache-Control")
   task=session.dataTask(with:request);task?.resume()
  }
  func cancel(){task?.cancel();session?.invalidateAndCancel();finish(.failure(Failure.closed))}
  func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){completionHandler(nil)}
  func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
   guard session===self.session,challenge.protectionSpace.host==host else{completionHandler(.cancelAuthenticationChallenge,nil);return}
   if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust,let trust=challenge.protectionSpace.serverTrust{
    SecTrustSetPolicies(trust,SecPolicyCreateSSL(true,host as CFString));SecTrustSetAnchorCertificates(trust,[anchor] as CFArray);SecTrustSetAnchorCertificatesOnly(trust,true)
    guard SecTrustEvaluateWithError(trust,nil),let cert=(SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first,
          SHA256.hash(data:SecCertificateCopyData(cert) as Data).map({String(format:"%02x",$0)}).joined()==serverHash else{completionHandler(.cancelAuthenticationChallenge,nil);return}
    peer=true;completionHandler(.useCredential,URLCredential(trust:trust));return
   }
   if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodClientCertificate{client=true;completionHandler(.useCredential,URLCredential(identity:identity,certificates:nil,persistence:.none));return}
   completionHandler(.cancelAuthenticationChallenge,nil)
  }
  func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive response:URLResponse,completionHandler:@escaping(URLSession.ResponseDisposition)->Void){
   guard session===self.session,let http=response as? HTTPURLResponse,http.statusCode==200,
         http.mimeType=="application/json",http.expectedContentLength<=65536,
         http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("private") == true,
         http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("no-store") == true,
         http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("max-age=0") == true else{completionHandler(.cancel);return}
   responseOK=true;completionHandler(.allow)
  }
  func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive data:Data){guard session===self.session,body.count+data.count<=65536 else{dataTask.cancel();return};body.append(data)}
  func urlSession(_ session:URLSession,task:URLSessionTask,didCompleteWithError error:Error?){
   guard session===self.session,!finished else{return}
   do{guard error==nil,responseOK,peer,client,let result=try JSONSerialization.jsonObject(with:body) as? [String:Any] else{throw Failure.closed};finish(.success(result))}
   catch{finish(.failure(Failure.closed))}
  }
  private func finish(_ result:Result<[String:Any],Error>){guard !finished else{return};finished=true;task=nil;session?.finishTasksAndInvalidate();session=nil;body.removeAll(keepingCapacity:false);callback(result)}
 }
 /// Performs the ordinary authenticated V2 access challenge after metadata CAS,
 /// but returns the signed decision without applying it to the old active cache.
 /// Candidate comparison and activation remain separate native steps.
 func replacementV2Readback(member:String,token:String,apiKey:String,stageId:String,
                            completion:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock()
  do{
   try load(member)
   guard finish==nil,cloudTransport==nil,loadedMember==member,let identity,
         token.utf8.count<=16384,!token.isEmpty,!token.contains("\r"),!token.contains("\n"),
         apiKey.utf8.count<=512,!apiKey.isEmpty,!apiKey.contains("\r"),!apiKey.contains("\n"),let cache else{throw Failure.closed}
   _=try cache.replacementCandidate(stageId:stageId)
   let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
   guard !pins.isEmpty,let deviceHash=profile["publicKeyX963SHA256"] as? String,let certHash=profile["clientCertificateSHA256"] as? String else{throw Failure.closed}
   // This method is explicitly scoped to the Stony Ford candidate and may run
   // without a preceding cache-open UI action. Establish the same native course
   // context that openCloud() normally sets before accepting the signed readback.
   expectedMember=member;expectedCourse="2XS4FGGP";cloudMode=true
   cloudGeneration+=1;let requestGeneration=cloudGeneration,lifecycleGeneration=generation
   let transport=CloudTransport(member:member,installation:profile["installationScope"] as? String ?? "",token:token,apiKey:apiKey,identity:identity){[weak self] result,trace in
    guard let self else{completion(.failure(Failure.closed));return}
    self.lock.lock();defer{self.lock.unlock()}
    guard self.generation==lifecycleGeneration,self.cloudGeneration==requestGeneration,self.loadedMember==member,
          self.expectedCourse=="2XS4FGGP",let currentCache=self.cache else{completion(.failure(Failure.closed));return}
    self.lastDiagnostic.merge(trace){_,new in new};self.cloudTransport=nil
    do{
     let signed=try result.get(),verified=try currentCache.verifyReplacementReadback(stageId:stageId,signedDecision:signed,
      pinnedSigners:pins,devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash)
     completion(.success(verified.merging(["signedDecision":try JSONSerialization.jsonObject(with:JSONEncoder().encode(signed))]){_,new in new}))
    }catch{completion(.failure(Failure.closed))}
   }
   cloudMode=true;expectedMember=member;expectedCourse="2XS4FGGP";cloudTransport=transport;lock.unlock();transport.start()
  }catch{lock.unlock();completion(.failure(error))}
 }
 private let lock = NSRecursiveLock()
 private var session: URLSession?, task: URLSessionDataTask?, finish: ((Result<[String: Any], Error>) -> Void)?
 private var bytes = Data(), anchor: SecCertificate?, identity: SecIdentity?, profile: [String: Any] = [:]
 private var peer = false, client = false, expectedMember = "", expectedCourse = ""
 private var cache: SoulGolfDeviceCourseCache?
 private var signedPermission: SoulGolfDeviceCourseCache.Signed?, signedAccess: SoulGolfDeviceCourseCache.Signed?
 private var watchIssuer:SoulGolfWatchIssuerTransport?
 private var directWatchV3Transport:SoulGolfDirectCacheWatchV3Transport?
 private var cloudTransport:CloudTransport?
 private var cacheAuthorityTransport:CacheAuthorityTransport?
 private var cloudMode=false
 private var cloudGeneration=0
 private var signedProfile: Any?
 private var lastDiagnostic: [String: Any] = [:]
 private var proofUntil: Int64 = 0, generation = 0, loadedMember = ""
 private var observers:[NSObjectProtocol]=[]
 private var consumedScorecardChallenges = Set<String>()
 override init(){super.init()
  #if canImport(UIKit)
  observers.append(NotificationCenter.default.addObserver(forName:UIApplication.willResignActiveNotification,object:nil,queue:nil){[weak self] _ in self?.clear()})
  #endif
 }
 deinit{for observer in observers{NotificationCenter.default.removeObserver(observer)};task?.cancel();session?.invalidateAndCancel()}
 private func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
 private func encodedJSONID(_ value:Any)throws->String{
  guard value is String || (value is NSNumber && CFGetTypeID(value as CFTypeRef) != CFBooleanGetTypeID()),
        let data=try? JSONSerialization.data(withJSONObject:value,options:[.fragmentsAllowed,.sortedKeys]),
        let encoded=String(data:data,encoding:.utf8) else{throw Failure.closed}
  return encoded
 }
#if SOULGOLF_OWNER_FIELD_TEST
 private final class AuthNoRedirectDelegate: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
 }
 func ownerEnrollmentExportData(accessToken: String, publishableKey: String, completion: @escaping (Result<Data, Error>) -> Void) {
  let project = "rhkaerduobytsmezllpe"
  guard Bundle.main.object(forInfoDictionaryKey: "SoulGolfDevelopmentProjectRef") as? String == project,
   Bundle.main.object(forInfoDictionaryKey: "SoulGolfCacheAccessSignerEnvironment") as? String == "development-owner-field-test",
   let ownerUUID = Bundle.main.object(forInfoDictionaryKey: "SoulGolfFieldOwnerUUID") as? String,
   UUID(uuidString: ownerUUID) != nil,
   accessToken.utf8.count <= 16384, !accessToken.isEmpty, !accessToken.contains("\r"), !accessToken.contains("\n"),
   publishableKey.utf8.count <= 512, !publishableKey.isEmpty, !publishableKey.contains("\r"), !publishableKey.contains("\n") else { completion(.failure(Failure.closed)); return }
  #if canImport(UIKit)
  guard UIApplication.shared.applicationState == .active else { completion(.failure(Failure.closed)); return }
  #endif
  guard let endpoint = URL(string: "https://\(project).supabase.co/auth/v1/user") else { completion(.failure(Failure.closed)); return }
  var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 15)
  request.httpMethod = "GET"; request.setValue(publishableKey, forHTTPHeaderField: "apikey"); request.setValue("Bearer " + accessToken, forHTTPHeaderField: "Authorization")
  request.setValue("application/json", forHTTPHeaderField: "Accept"); request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
  let configuration = URLSessionConfiguration.ephemeral; configuration.urlCache = nil; configuration.httpCookieStorage = nil; configuration.urlCredentialStorage = nil; configuration.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
  let delegate = AuthNoRedirectDelegate(), session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
  let task = session.dataTask(with: request) { [weak self] data, response, error in
   defer { session.finishTasksAndInvalidate() }
   guard let self, error == nil, let http = response as? HTTPURLResponse, http.statusCode == 200,
    http.url?.absoluteString == endpoint.absoluteString, let data, data.count <= 8192,
    let auth = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
    let authenticatedMember = auth["id"] as? String, authenticatedMember == ownerUUID,
    UUID(uuidString: authenticatedMember) != nil, auth["is_anonymous"] as? Bool == false else { completion(.failure(Failure.closed)); return }
   self.lock.lock(); defer { self.lock.unlock() }
   do {
    try self.load(authenticatedMember)
    guard self.loadedMember == authenticatedMember, self.profile["memberScope"] as? String == authenticatedMember,
     let cache = self.cache, let identity = self.identity, let signedProfile = self.signedProfile as? [String: Any],
     let enrollmentCA = self.anchor,
     let pointHash = self.profile["publicKeyX963SHA256"] as? String,
     let enrollmentExpiry = (self.profile["enrollmentExpiresAt"] as? NSNumber)?.int64Value,
     let certificateExpectedHash = self.profile["clientCertificateSHA256"] as? String,
     let encodedCA = self.profile["caDERBase64"] as? String,
     let storedCA = Data(base64Encoded: encodedCA),
     self.profile["developmentProjectRef"] as? String == project else { throw Failure.closed }
    let enrollmentCADER = SecCertificateCopyData(enrollmentCA) as Data
    guard storedCA == enrollmentCADER else { throw Failure.closed }
    try SoulGolfGPSV2.signed(signedProfile, expected: self.profile, ca: enrollmentCA, limit: 16384)
    var certificate: SecCertificate?
    guard SecIdentityCopyCertificate(identity, &certificate) == errSecSuccess, let certificate else { throw Failure.closed }
    let certificateDER = SecCertificateCopyData(certificate) as Data
    let certificateHash = self.hash(certificateDER)
    guard certificateHash == certificateExpectedHash,
     let certificateKey = SecCertificateCopyKey(certificate),
     let point = SecKeyCopyExternalRepresentation(certificateKey, nil) as Data?,
     point.count == 65, point.first == 0x04, self.hash(point) == pointHash,
     let notAfterMS = try? SoulGolfDerivedWatchPermission.certificateValidity(certificateDER).notAfter else { throw Failure.closed }
    let now = Int64(Date().timeIntervalSince1970 * 1000)
    guard enrollmentExpiry > now, notAfterMS > now,
     let envelope = try? JSONSerialization.data(withJSONObject: signedProfile, options: [.sortedKeys]) else { throw Failure.closed }
    let evidenceHash = self.hash(envelope)
    let receipt = try cache.ownerEnrollmentReceiptMetadata(now: now)
    let payload = try SoulGolfDeviceCourseCache.ownerEnrollmentExportPayload(ownerUUID: authenticatedMember,
     profile: self.profile, x963Point: point, certificateSHA256: certificateHash,
     certificateNotAfter: notAfterMS, provisioningEvidenceSHA256: evidenceHash,
     enrollmentCADER: enrollmentCADER, signedEnrollmentProfile: signedProfile,
     cache: receipt, generatedAt: now)
    let output = try JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])
    guard output.count <= 65536 else { throw Failure.closed }
    completion(.success(output))
   } catch { completion(.failure(Failure.closed)) }
  }
  task.resume()
 }
#endif
 private func load(_ member: String, clearPairingOnMemberChange: Bool = true, allowInvalidProfileForRevocationProbe: Bool = false) throws {
  guard member.range(of: "^[-A-Za-z0-9_]{1,150}$", options: .regularExpression) != nil else { throw Failure.closed }
  if clearPairingOnMemberChange, !loadedMember.isEmpty, loadedMember != member {
   SoulGolfPairedWatch.clear();cacheAuthorityTransport?.cancel();cacheAuthorityTransport=nil
  }
  if loadedMember == member, cache != nil { return }
  consumedScorecardChallenges.removeAll(keepingCapacity: false)
  cache?.logout(); cache = nil; signedAccess = nil; signedPermission = nil; cloudMode=false; proofUntil = 0
  var result: CFTypeRef?
  let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.soulanova.golf.gps.native-review.v1", kSecAttrAccount as String: "rhkaerduobytsmezllpe", kSecReturnData as String: true, kSecReturnAttributes as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
  guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let item = result as? [String: Any],
   item[kSecAttrAccessible as String] as? String == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String,
   let data = item[kSecValueData as String] as? Data, data.count <= 65536, var p = try JSONSerialization.jsonObject(with: data) as? [String: Any],
   p["schemaVersion"] as? String == "soulgolf.gps.enrollment.v2", p["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe", p["memberScope"] as? String == member,
   let install = p["installationScope"] as? String, let cert = p["caDERBase64"] as? String, let der = Data(base64Encoded: cert), let ca = SecCertificateCreateWithData(nil, der as CFData) else { throw Failure.closed }
  if allowInvalidProfileForRevocationProbe,
     hash(SecCertificateCopyData(ca) as Data) != SoulGolfDeviceEnrollmentV3.enrollmentCASHA256 { throw Failure.closed }
  let signed = p["signedProfile"]; for key in ["sessionAuthorization", "signedProfile", "signedSession"] { p.removeValue(forKey: key) }
  // Normal cache reads always require the signed profile. The sole exception
  // is an authenticated renewal probe: the issuer can report an exact revoked
  // mTLS identity even when its stored envelope is malformed. That probe does
  // not expose or accept course data; a non-revoked response still has to pass
  // the ordinary signature and profile-delta checks below.
  if !allowInvalidProfileForRevocationProbe {
   try SoulGolfGPSV2.signed(signed, expected: p, ca: ca, limit: 16384)
  }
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
  cache = try SoulGolfDeviceCourseCache(ca: ca, member: member, installation: install, directory: root,
   keychainService: "com.soulanova.golf.device-course-cache.v1",
   sourceOrigin: p["origin"] as? String, sourceLeafSHA256: p["serverCertificateSHA256"] as? String)
  signedProfile = signed; profile = p; anchor = ca; identity = selected; loadedMember = member
 }
 private func signed<T: Decodable>(_ value: Any, _: T.Type) throws -> T { try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: value)) }
 private func verified<T: Decodable>(_ value: SoulGolfDeviceCourseCache.Signed, _: T.Type) throws -> T {
  guard let ca = anchor, value.algorithm == "ECDSA-SHA256", value.payloadBase64.count <= 32768, value.signatureBase64.count <= 256,
   let data = Data(base64Encoded: value.payloadBase64), data.count <= 16384, let signature = Data(base64Encoded: value.signatureBase64), let key = SecCertificateCopyKey(ca), SecKeyVerifySignature(key, .ecdsaSignatureMessageX962SHA256, data as CFData, signature as CFData, nil) else { throw Failure.closed }
  return try JSONDecoder().decode(T.self, from: data)
 }
 private func frame(_ course: String) throws -> [String: Any] {
  guard let cache else{return ["status":"miss"]}
  let read:SoulGolfDeviceCourseCache.Read?
  if course=="2XS4FGGP" {
   let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
   guard !pins.isEmpty,let deviceHash=profile["publicKeyX963SHA256"] as? String,let certHash=profile["clientCertificateSHA256"] as? String else{throw Failure.closed}
   read=try cache.restoreCloud(publicId:course,pinnedSigners:pins,devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash)
  } else { guard let access=signedAccess else{return ["status":"miss"]};read=try cache.restore(publicId:course,access:access) }
  guard let read else { return ["status": "miss"] }
  var result:[String:Any] = ["status": "hit", "schemaVersion": "soulgolf.device-course-cache-view.v1", "handle": UUID().uuidString, "memberScope": loadedMember, "installationScope": profile["installationScope"]!, "publicId": course, "originalFetchedAt": read.record.fetchedAt, "cacheExpiresAt": read.record.expiresAt, "accessValidUntil": read.accessValidUntil, "normalized": try JSONSerialization.jsonObject(with: read.normalized)]
  if let selected=read.selection {var value:[String:Any] = ["holeNumber":selected.holeNumber];if let c=selected.courseIdJSON{value["courseId"]=try JSONSerialization.jsonObject(with:Data(c.utf8),options:[.fragmentsAllowed])};if let t=selected.teeIdJSON{value["teeId"]=try JSONSerialization.jsonObject(with:Data(t.utf8),options:[.fragmentsAllowed])};result["selection"]=value;if let c=selected.courseIdJSON,let f=selected.frontTeeIdJSON,let b=selected.backTeeIdJSON{result["roundSelection"]=["courseId":try JSONSerialization.jsonObject(with:Data(c.utf8),options:[.fragmentsAllowed]),"frontTeeId":try JSONSerialization.jsonObject(with:Data(f.utf8),options:[.fragmentsAllowed]),"backTeeId":try JSONSerialization.jsonObject(with:Data(b.utf8),options:[.fragmentsAllowed])]}};return result
 }
 func open(member: String, token: String, publicId: String, apiKey:String = "", forceRefresh: Bool = false, completion: @escaping (Result<[String: Any], Error>) -> Void) {
  lock.lock(); defer { lock.unlock() }
  do {
   guard finish == nil, (publicId != "2XS4FGGP" || cloudTransport == nil), publicId.range(of: "^[-A-Za-z0-9_]{1,150}$", options: .regularExpression) != nil else { throw Failure.closed }
   if publicId == "2XS4FGGP" { lastDiagnostic["deviceProfile"] = "checking" }
   try load(member)
   if publicId == "2XS4FGGP" { lastDiagnostic["deviceProfile"] = "verified" }
   if publicId == "2XS4FGGP" {
    try openCloud(member:member,token:token,apiKey:apiKey,completion:completion)
    return
   }
   if expectedCourse != publicId { signedAccess=nil;signedPermission=nil;proofUntil=0;expectedCourse=publicId }
   if signedAccess == nil,let cache,let saved=try? cache.restoreAccess(publicId:publicId) {let a: SoulGolfDeviceCourseCache.Access=try verified(saved,SoulGolfDeviceCourseCache.Access.self);signedAccess=saved;proofUntil=a.validUntil}
   if !forceRefresh,signedAccess != nil,proofUntil > Int64(Date().timeIntervalSince1970 * 1000) {let result=try frame(publicId);if result["status"] as? String == "hit" {completion(.success(result));return}}

   cloudMode=false
   guard !token.isEmpty, token.utf8.count <= 16384, !token.contains("\r"), !token.contains("\n"), let origin = profile["origin"] as? String, let base = URL(string: origin), base.scheme == "https", base.host != nil, base.user == nil, base.password == nil, base.query == nil, base.fragment == nil, (base.path.isEmpty || base.path == "/"), let url = URL(string: origin.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/session5/course-cache-access") else { throw Failure.closed }
   expectedMember = member; expectedCourse = publicId; peer = false; client = false; bytes = Data(); finish = completion
   var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 30)
   request.httpMethod = "POST"; request.httpBody = try JSONSerialization.data(withJSONObject: ["publicId": publicId]); request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization"); request.setValue("application/json", forHTTPHeaderField: "Content-Type"); request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
   let config = URLSessionConfiguration.ephemeral; config.urlCache = nil; config.httpCookieStorage = nil; config.urlCredentialStorage = nil; config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
   let session = URLSession(configuration: config, delegate: self, delegateQueue: nil); self.session = session; task = session.dataTask(with: request); task?.resume()
  } catch { if publicId == "2XS4FGGP", lastDiagnostic["deviceProfile"] as? String == "checking" { lastDiagnostic["deviceProfile"] = "missing_or_mismatched";lastDiagnostic["failureStage"] = "device_profile_or_enrollment" }; completion(.failure(error)) }
 }
 func diagnose(member:String,token:String,apiKey:String,completion:@escaping([String:Any])->Void){
  lock.lock();lastDiagnostic=["memberSession":"matched_current_account","serverMemberSession":"not_verified","deviceProfile":"not_checked","challengeRequest":"not_started","challengeHTTPStatus":"not_attempted","secureEnclaveSignature":"not_attempted","authorizeRequest":"not_started","authorizeHTTPStatus":"not_attempted","signedDecision":"not_received","developmentPinVerification":"not_attempted","deviceCourseAuthorization":"not_attempted","encryptedCache":"not_checked","courseFieldMapping":"not_checked","holeCount":0,"teeCount":0,"parFieldCount":0,"distanceFieldCount":0,"failureStage":"none"];lock.unlock()
  open(member:member,token:token,publicId:"2XS4FGGP",apiKey:apiKey){[weak self] result in
   guard let self else{completion(["failureStage":"diagnostic_unavailable"]);return}
   self.lock.lock();defer{self.lock.unlock()};var out=self.lastDiagnostic
   switch result {
   case .failure:
    if out["failureStage"] as? String == "none" {out["failureStage"]="native_profile_or_cache_validation"}
   case .success(let value):
    if value["status"] as? String == "hit" {out["encryptedCache"]="opened"} else {out["encryptedCache"]="not_found"}
    if let normalized=value["normalized"] as? [String:Any] {
     let cards=normalized["teeCards"] as? [[String:Any]] ?? [];out["teeCount"]=cards.count
     let holes=cards.flatMap{$0["holes"] as? [[String:Any]] ?? []}
     let coverage=normalized["coverage"] as? [String:Any]
     out["holeCount"]=coverage?["numberedHoles"] as? Int ?? 0
     out["parFieldCount"]=holes.filter{let fact=(($0["facts"] as? [String:Any])?["par"] as? [String:Any])?["value"];return fact != nil && !(fact is NSNull)}.count
     out["distanceFieldCount"]=holes.filter{let fact=(($0["facts"] as? [String:Any])?["publishedDistance"] as? [String:Any])?["value"];return fact != nil && !(fact is NSNull)}.count
     out["courseFieldMapping"]=(cards.isEmpty || holes.isEmpty) ? "course_shell_only" : "normalized_record_available"
    } else {out["courseFieldMapping"]="normalized_record_missing"}
   }
   completion(out)
  }
 }
 private func verifyCloudDecisionSignature(_ signed:SoulGolfDeviceCourseCache.Signed,pins:[SoulGolfDeviceCourseCache.CloudSignerPin])throws{
  guard signed.algorithm=="ECDSA-SHA256",let payload=Data(base64Encoded:signed.payloadBase64),payload.count<=16384,
        let signature=Data(base64Encoded:signed.signatureBase64),signature.count<=256,!pins.isEmpty else{throw Failure.closed}
  for pin in pins where SecKeyVerifySignature(pin.key,.ecdsaSignatureMessageX962SHA256,payload as CFData,signature as CFData,nil){
   let value=try JSONSerialization.jsonObject(with:payload) as? [String:Any]
   guard value?["signerKeyId"] as? String == pin.keyId,
         try SoulGolfDeviceCourseCache.signerKeyId(pin.key)==pin.keyId else{throw Failure.closed}
   return
  }
  throw Failure.closed
 }
 private func openCloud(member:String,token:String,apiKey:String,completion:@escaping(Result<[String:Any],Error>)->Void)throws{
  guard let cache else{lastDiagnostic["encryptedCache"]="not_loaded";lastDiagnostic["failureStage"]="encrypted_cache_open";throw Failure.closed}
  guard loadedMember==member,UUID(uuidString:member) != nil,
   let installation=profile["installationScope"] as? String,
   let deviceHash=profile["publicKeyX963SHA256"] as? String,let certHash=profile["clientCertificateSHA256"] as? String else{lastDiagnostic["deviceProfile"]="missing_or_mismatched";lastDiagnostic["failureStage"]="device_course_binding";throw Failure.closed}
  guard let identity else{lastDiagnostic["failureStage"]="secure_enclave_device_identity";throw Failure.closed}
  guard !token.isEmpty else{lastDiagnostic["memberSession"]="missing_token";lastDiagnostic["failureStage"]="authenticated_member_session";throw Failure.closed}
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard !pins.isEmpty else{lastDiagnostic["developmentPinVerification"]="missing";lastDiagnostic["failureStage"]="development_public_pin";throw Failure.closed}
  let lifecycleGeneration=generation;cloudGeneration+=1;let cloudRequestGeneration=cloudGeneration
  let transport=CloudTransport(member:member,installation:installation,token:token,apiKey:apiKey,identity:identity){[weak self] result,trace in
   guard let self else{return};self.lock.lock();defer{self.lock.unlock()}
   guard self.generation==lifecycleGeneration,self.cloudGeneration==cloudRequestGeneration,self.loadedMember==member,self.expectedCourse=="2XS4FGGP" else{completion(.failure(Failure.closed));return}
   self.lastDiagnostic.merge(trace){_,new in new}
   let challengeStatus=trace["challengeHTTPStatus"] as? Int
   let authorizeStatus=trace["authorizeHTTPStatus"] as? Int
   if challengeStatus == 200 {self.lastDiagnostic["serverMemberSession"]="accepted"}
   if challengeStatus == 401 || authorizeStatus == 401 {self.lastDiagnostic["serverMemberSession"]="rejected"}
   if challengeStatus == 403 || authorizeStatus == 403 {self.lastDiagnostic["serverMemberSession"]="authenticated_but_binding_denied"}
   do {
    let signed=try result.get()
    do { try self.verifyCloudDecisionSignature(signed,pins:pins) }
    catch { self.lastDiagnostic["developmentPinVerification"]="rejected";self.lastDiagnostic["failureStage"]="development_pin_verification";throw error }
    self.lastDiagnostic["developmentPinVerification"]="verified"
    guard try cache.applyCloudDecision(publicId:"2XS4FGGP",signed:signed,pinnedSigners:pins,devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash) else{self.lastDiagnostic["deviceCourseAuthorization"]="rejected";self.lastDiagnostic["failureStage"]="device_course_authorization";throw Failure.closed}
    self.lastDiagnostic["deviceCourseAuthorization"]="accepted"
    self.cloudMode=true;self.signedAccess=nil
    let payload=try cache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:pins,devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash)
    guard let payload, payload.accessValidUntil > Int64(Date().timeIntervalSince1970*1000) else{throw Failure.closed}
    self.proofUntil=payload.accessValidUntil;self.cloudTransport=nil
    let value=try self.frame("2XS4FGGP")
    self.lastDiagnostic["encryptedCache"]=(value["status"] as? String)=="hit" ? "opened" : "not_found"
    completion(.success(value))
   } catch {
    if self.lastDiagnostic["failureStage"] as? String == "none" {
     if self.lastDiagnostic["signedDecision"] as? String != "received" {self.lastDiagnostic["failureStage"]="signed_decision_receive"}
     else if self.lastDiagnostic["developmentPinVerification"] as? String != "verified" {self.lastDiagnostic["failureStage"]="development_pin_verification"}
     else if self.lastDiagnostic["deviceCourseAuthorization"] as? String != "accepted" {self.lastDiagnostic["failureStage"]="device_course_authorization"}
     else {self.lastDiagnostic["failureStage"]="encrypted_cache_open"}
    }
    // Offline use is bounded by the last server-signed lease and the original
    // 365-day source expiry. Unsigned errors never trigger deletion.
    do { self.cloudMode=true;self.signedAccess=nil;let value=try self.frame("2XS4FGGP");guard value["status"] as? String=="hit" else{throw Failure.closed};self.lastDiagnostic["encryptedCache"]="opened_with_existing_lease";self.cloudTransport=nil;completion(.success(value)) }
    catch { self.lastDiagnostic["encryptedCache"]="missing_or_invalid";self.cloudTransport=nil;completion(.failure(Failure.closed)) }
   }
  }
  expectedMember=member;expectedCourse="2XS4FGGP";cloudMode=true;cloudTransport=transport;transport.start()
 }
 func watchBinding(member:String,token:String,publicId:String,hole:Int,roundId:String,sequence:Int,completion:@escaping(Result<[String:Any],Error>)->Void){
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDerivedWatchEnabled") as? String == "YES", publicId != "2XS4FGGP" else{completion(.failure(Failure.closed));return}
  // A fresh authenticated access request proves the current member; a historical saved access hit is insufficient.
  open(member:member,token:token,publicId:publicId,forceRefresh:true){[weak self] result in
   guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
   do{let value=try result.get();guard value["status"] as? String=="hit",self.loadedMember==member,self.expectedCourse==publicId,let cache=self.cache,let access=self.signedAccess,let identity=self.identity,let read=try cache.restore(publicId:publicId,access:access) else{throw Failure.closed}
    let a:SoulGolfDeviceCourseCache.Access=try self.verified(access,SoulGolfDeviceCourseCache.Access.self),p:SoulGolfDeviceCourseCache.Permission=try self.verified(read.signedPermission,SoulGolfDeviceCourseCache.Permission.self)
    completion(.success(try SoulGolfDerivedWatchBinding.make(read:read,access:a,sourcePermission:p,profile:self.profile,identity:identity,holeNumber:hole,roundId:roundId,sequence:sequence,now:Int64(Date().timeIntervalSince1970*1000))))
   }catch{completion(.failure(error))}
  }
 }
 func watchSourceProofs(member:String,token:String,publicId:String,hole:Int,roundId:String,sequence:Int,completion:@escaping(Result<[String:Any],Error>)->Void){
  watchBinding(member:member,token:token,publicId:publicId,hole:hole,roundId:roundId,sequence:sequence){[weak self] result in
   guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
   do{let binding=try result.get();guard self.loadedMember==member,self.expectedCourse==publicId,let cache=self.cache,let access=self.signedAccess,let profile=self.signedProfile,let identity=self.identity,let read=try cache.restore(publicId:publicId,access:access) else{throw Failure.closed}
    var cert:SecCertificate?;guard SecIdentityCopyCertificate(identity,&cert)==errSecSuccess,let cert else{throw Failure.closed}
    func object<T:Encodable>(_ value:T)throws->Any{try JSONSerialization.jsonObject(with:JSONEncoder().encode(value))}
    completion(.success(["schemaVersion":"soulgolf.native-watch-source-proofs.v1","signedProfile":profile,"clientCertificateDERBase64":(SecCertificateCopyData(cert) as Data).base64EncodedString(),"signedCachePermission":try object(read.signedPermission),"signedAcquisition":try object(read.signedAcquisition),"signedAccess":try object(access),"phoneSignedBinding":binding]))
   }catch{completion(.failure(error))}
  }
 }
 func issueWatchPacket(member:String,token:String,publicId:String,hole:Int,roundId:String,sequence:Int,selection:[String:Any]?=nil,completion:@escaping(Result<(Data,Int64),Error>)->Void){
  let startGeneration:Int;lock.lock();startGeneration=generation;lock.unlock()
  watchSourceProofs(member:member,token:token,publicId:publicId,hole:hole,roundId:roundId,sequence:sequence){[weak self] result in
   guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
   do{var proofs=try result.get();guard self.generation==startGeneration,self.loadedMember==member,let cache=self.cache,let access=self.signedAccess,let read=try cache.restore(publicId:publicId,access:access),let pair=SoulGolfPairedWatch.current(),let anchor=self.anchor,let identity=self.identity,let origin=URL(string:self.profile["origin"] as? String ?? ""),let serverHash=self.profile["serverCertificateSHA256"] as? String,
       let pin=Bundle.main.object(forInfoDictionaryKey:"SoulGolfDerivedWatchRootSHA256") as? String,SoulGolfDerivedWatchPermission.digest(SecCertificateCopyData(anchor) as Data)==pin else{throw Failure.closed}
    if let selection{try self.select(member:member,publicId:publicId,selection:selection)}
    guard let selectedRead=try cache.restore(publicId:publicId,access:access) else{throw Failure.closed}
    let view=try SoulGolfDerivedHoleView.make(read:selectedRead,holeNumber:hole,roundId:roundId,sequence:Int64(sequence)),issuer=try SoulGolfWatchIssuerTransport(origin:origin,anchor:anchor,identity:identity,serverHash:serverHash);self.watchIssuer=issuer
    issuer.issue(token:token,publicId:publicId,proofs:proofs){[weak self] response in
     guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
     do{let permission=try response.get();guard self.generation==startGeneration,self.loadedMember==member,let currentPair=SoulGolfPairedWatch.current(),currentPair.pairingBindingSHA256==pair.pairingBindingSHA256,let current=try self.cache?.restore(publicId:publicId,access:access),current.record.normalizedSHA256==read.record.normalizedSHA256 else{throw Failure.closed}
      proofs["schemaVersion"]="soulgolf.watch-context-bootstrap.v1";proofs["signedDerivedPermission"]=permission
      let bundle=try JSONSerialization.data(withJSONObject:proofs,options:[.sortedKeys]),now=Int64(Date().timeIntervalSince1970*1000),request=SoulGolfDerivedWatchBootstrap.LocalRequest(watchInstallationScope:pair.watchInstallation,receiverNativeIntegrationCommit:pair.receiverCommit,challengeSHA256:pair.challengeSHA256,roundId:roundId,publicId:publicId,holeNumber:Int64(hole),challengeIssuedAt:pair.verifiedAt,now:now,currentPairActive:true,challengeConsumed:false,expectedMemberScope:read.record.memberScope,expectedPhoneInstallationScope:read.record.installationScope,expectedPhonePublicKeySHA256:self.profile["publicKeyX963SHA256"] as? String,expectedPairingIDSHA256:nil,expectedSenderNativeIntegrationCommit:Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeIntegrationCommit") as? String,expectedSourceNormalizedSHA256:read.record.normalizedSHA256,expectedSelection:nil)
      let outcome=try SoulGolfDerivedWatchBootstrap.evaluate(bundleData:bundle,pinnedCertificateDER:SecCertificateCopyData(anchor) as Data,pinnedCertificateSHA256:pin,request:request,protectedState:.init())
      guard case let .authorized(authorized)=outcome else{throw Failure.closed}
      _=try SoulGolfDerivedHoleView.decode(view,context:authorized.context,permission:authorized.permission)
      let bindingRoot=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("SoulGolfRoundBindings",isDirectory:true)
      let bindings=try SoulGolfRoundBindingStore(directory:bindingRoot)
      let eventExpiry=min(authorized.permission.validUntil,min(authorized.context.accessValidUntil,min(authorized.context.cacheExpiresAt,authorized.context.pairAuthorizationUntil)))
      try bindings.register(memberScope:authorized.context.memberScope,publicId:publicId,roundId:roundId,sourceHash:authorized.context.sourceNormalizedSHA256,validThrough:eventExpiry)
      let packet=try JSONSerialization.data(withJSONObject:["schemaVersion":"soulgolf.native-derived-watch-packet.v1","bootstrapBase64":bundle.base64EncodedString(),"viewBase64":view.base64EncodedString()],options:[.sortedKeys]);guard packet.count<=1_650_000 else{throw Failure.closed}
      self.watchIssuer=nil;completion(.success((packet,authorized.permission.validUntil)))
     }catch{self.watchIssuer=nil;completion(.failure(error))}
    }
   }catch{completion(.failure(error))}
  }
 }

 // MARK: - Session 5 signed V3 direct-cache Watch delivery

 private func directV3ReadCache(member:String,courseId:String,teeId:String,allowProfileRenewal:Bool=false)throws->(SoulGolfDirectCacheWatchV3.Snapshot,Data){
  do { try load(member, clearPairingOnMemberChange: false) } catch { throw DirectWatchSnapshotFailure.memberContext }
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
        Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment") as? String=="development-owner-field-test",
        (Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES" ||
         (allowProfileRenewal && Bundle.main.object(forInfoDictionaryKey:"SoulGolfProfileRenewalDevelopmentEnabled") as? String=="YES")),
        Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String==member else { throw DirectWatchSnapshotFailure.developmentConfiguration }
  guard loadedMember==member else { throw DirectWatchSnapshotFailure.memberContext }
  // Cache identity is pinned by restoreCloud(publicId: "2XS4FGGP") in the
  // validator below. `expectedCourse` is transient UI/open state; local cache
  // validation and delivery must work when no prior `open()` populated it.
  // The selected layout courseId/teeId are independently checked against the
  // restored signed cache by restoreAndValidate.
  guard let cache else { throw DirectWatchSnapshotFailure.encryptedCacheOrSignedAccess }
  guard let identity else { throw DirectWatchSnapshotFailure.phoneCertificate }
  guard let anchor else { throw DirectWatchSnapshotFailure.trustAnchor }
  guard profile["memberScope"] as? String==member,
        let installation=profile["installationScope"] as? String,
        let certificateSHA=profile["clientCertificateSHA256"] as? String,
        let publicKeySHA=profile["publicKeyX963SHA256"] as? String else { throw DirectWatchSnapshotFailure.deviceProfile }
  guard let caDER=profile["caDERBase64"] as? String,let ca=Data(base64Encoded:caDER),
        SoulGolfDirectCacheWatchV3.sha(ca)==SoulGolfDirectCacheWatchV3.sha(SecCertificateCopyData(anchor) as Data) else { throw DirectWatchSnapshotFailure.trustAnchor }
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard !pins.isEmpty else { throw DirectWatchSnapshotFailure.signerPin }
  let snapshot:SoulGolfDirectCacheWatchV3.Snapshot
  do {
   snapshot=try SoulGolfLocalCourseSnapshotValidator.restoreAndValidate(cache:cache,pinnedSigners:pins,
       memberScope:member,installationScope:installation,phonePublicKeySHA256:publicKeySHA,
       clientCertificateSHA256:certificateSHA,courseId:courseId,teeId:teeId)
  }
  catch let failure as SoulGolfDeviceCourseCache.Failure {
   switch failure {
   case .closed: throw DirectWatchSnapshotFailure.cacheAccessRejected
   case .suspended: throw DirectWatchSnapshotFailure.cacheAccessSuspended
   case .expired: throw DirectWatchSnapshotFailure.cacheExpired
   case .clock: throw DirectWatchSnapshotFailure.cacheClock
   case .storage: throw DirectWatchSnapshotFailure.cacheStorage
   }
  }
  catch let failure as SoulGolfLocalCourseSnapshotValidator.Failure {
   switch failure {
   case .memberBinding, .installationBinding, .certificateBinding: throw DirectWatchSnapshotFailure.cacheBinding
   case .accessExpired: throw DirectWatchSnapshotFailure.cacheExpired
   case .cacheUnavailable: throw DirectWatchSnapshotFailure.encryptedCacheOrSignedAccess
   }
  }
  catch let failure as SoulGolfDirectCacheWatchV3.Failure { throw DirectWatchSnapshotFailure.map(failure) }
  catch { throw DirectWatchSnapshotFailure.encryptedCacheOrSignedAccess }
  guard let certificate=Self.identityCertificate(identity),SoulGolfDirectCacheWatchV3.sha(SecCertificateCopyData(certificate) as Data)==certificateSHA else { throw DirectWatchSnapshotFailure.phoneCertificate }
  return(snapshot,SecCertificateCopyData(certificate) as Data)
 }

 private func directV3RestoreCacheRead(member:String,ownerDiagnosticReadOnly:Bool)throws->(SoulGolfDeviceCourseCache.Read,Data){
  do { try load(member, clearPairingOnMemberChange: false) } catch { throw DirectWatchSnapshotFailure.memberContext }
  guard SoulGolfLocalSnapshotGatePolicy.permitsCacheRead(
        ownerFieldBuild: ownerFieldTestCacheEnabled,
        localValidationEnabled: Bundle.main.object(forInfoDictionaryKey:"SoulGolfLocalSnapshotValidationEnabled") as? String=="YES",
        projectRef: Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String,
        signerEnvironment: Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment") as? String,
        configuredOwner: Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
        member: member,
        ownerDiagnosticReadOnly: ownerDiagnosticReadOnly,
        directWatchV3Enabled: Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES",
        profileRenewalEnabled: false
  ) else { throw DirectWatchSnapshotFailure.developmentConfiguration }
  guard loadedMember==member else { throw DirectWatchSnapshotFailure.memberContext }
  // The owner diagnostic is intentionally a direct encrypted-cache reader, so
  // it cannot depend on a previous UI `openCloud()` call. The cache key remains
  // pinned to Stony Ford by restoreReadOnlyForOwnerDiagnostic/restoreCloud;
  // selected 3182/497961 identities are validated after that signed read.
  guard let cache else { throw DirectWatchSnapshotFailure.encryptedCacheOrSignedAccess }
  guard let identity else { throw DirectWatchSnapshotFailure.phoneCertificate }
  guard let anchor else { throw DirectWatchSnapshotFailure.trustAnchor }
  guard profile["memberScope"] as? String==member,
        let installation=profile["installationScope"] as? String,
        let certificateSHA=profile["clientCertificateSHA256"] as? String,
        let publicKeySHA=profile["publicKeyX963SHA256"] as? String else { throw DirectWatchSnapshotFailure.deviceProfile }
  guard let caDER=profile["caDERBase64"] as? String,let ca=Data(base64Encoded:caDER),
        SoulGolfDirectCacheWatchV3.sha(ca)==SoulGolfDirectCacheWatchV3.sha(SecCertificateCopyData(anchor) as Data) else { throw DirectWatchSnapshotFailure.trustAnchor }
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard !pins.isEmpty else { throw DirectWatchSnapshotFailure.signerPin }
  let read:SoulGolfDeviceCourseCache.Read
  do {
   if ownerDiagnosticReadOnly {
    read=try SoulGolfLocalCourseSnapshotValidator.restoreReadOnlyForOwnerDiagnostic(cache:cache,pinnedSigners:pins,
       memberScope:member,installationScope:installation,phonePublicKeySHA256:publicKeySHA,
       clientCertificateSHA256:certificateSHA)
   } else {
    guard let restored=try cache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:pins,
       devicePublicKeyX963SHA256:publicKeySHA,clientCertificateSHA256:certificateSHA) else { throw SoulGolfDeviceCourseCache.Failure.suspended }
    guard restored.record.memberScope==member else { throw SoulGolfLocalCourseSnapshotValidator.Failure.memberBinding }
    guard restored.record.installationScope==installation else { throw SoulGolfLocalCourseSnapshotValidator.Failure.installationBinding }
    guard let access=restored.signedAccessDecision,let bytes=Data(base64Encoded:access.payloadBase64),
       let decision=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any],
       decision["devicePublicKeyX963SHA256"] as? String==publicKeySHA,
       decision["clientCertificateSHA256"] as? String==certificateSHA else { throw SoulGolfLocalCourseSnapshotValidator.Failure.certificateBinding }
    guard restored.accessValidUntil>Int64(Date().timeIntervalSince1970*1000) else { throw SoulGolfLocalCourseSnapshotValidator.Failure.accessExpired }
    read=restored
   }
  }
  catch let failure as SoulGolfDeviceCourseCache.Failure {
   switch failure {
   case .closed: throw DirectWatchSnapshotFailure.cacheAccessRejected
   case .suspended: throw DirectWatchSnapshotFailure.cacheAccessSuspended
   case .expired: throw DirectWatchSnapshotFailure.cacheExpired
   case .clock: throw DirectWatchSnapshotFailure.cacheClock
   case .storage: throw DirectWatchSnapshotFailure.cacheStorage
   }
  }
  catch let failure as SoulGolfLocalCourseSnapshotValidator.Failure {
   switch failure {
   case .memberBinding, .installationBinding, .certificateBinding: throw DirectWatchSnapshotFailure.cacheBinding
   case .accessExpired: throw DirectWatchSnapshotFailure.cacheExpired
   case .cacheUnavailable: throw DirectWatchSnapshotFailure.encryptedCacheOrSignedAccess
   }
  }
  catch let failure as SoulGolfDirectCacheWatchV3.Failure { throw DirectWatchSnapshotFailure.map(failure) }
  catch { throw DirectWatchSnapshotFailure.encryptedCacheOrSignedAccess }
  guard let certificate=Self.identityCertificate(identity),SoulGolfDirectCacheWatchV3.sha(SecCertificateCopyData(certificate) as Data)==certificateSHA else { throw DirectWatchSnapshotFailure.phoneCertificate }
  return(read,SecCertificateCopyData(certificate) as Data)
 }

 /// Delivery callers use the strict default and require WCSession reachability.
 /// Profile renewal may require a fresh signed pair identity without requiring
 /// the Watch to be currently reachable; no packet is constructed by renewal.
 private func directV3Read(member:String,courseId:String,teeId:String,allowProfileRenewal:Bool=false)throws->(SoulGolfDirectCacheWatchV3.Snapshot,SoulGolfPairedWatch.Pair,Data){
  let(snapshot,certificateDER)=try directV3ReadCache(member:member,courseId:courseId,teeId:teeId,allowProfileRenewal:allowProfileRenewal)
  let pair:SoulGolfPairedWatch.Pair
  let pairingState = allowProfileRenewal ? SoulGolfPairedWatch.readinessState(requireReachable:false) : SoulGolfPairedWatch.readinessState()
  switch pairingState {
  case .ready(let readyPair): pair=readyPair
  case .failed(let reason):
   switch reason {
   case .sessionUnsupported: throw DirectWatchSnapshotFailure.pairingSessionUnavailable
   case .sessionNotActivated: throw DirectWatchSnapshotFailure.pairingSessionInactive
   case .watchNotPaired: throw DirectWatchSnapshotFailure.pairingWatchUnpaired
   case .watchAppNotInstalled: throw DirectWatchSnapshotFailure.pairingWatchAppMissing
   case .watchUnreachable: throw DirectWatchSnapshotFailure.pairingWatchUnreachable
   case .proofNotReceived: throw DirectWatchSnapshotFailure.pairingProofMissing
   case .deviceClockBeforeProof: throw DirectWatchSnapshotFailure.pairingProofClockInvalid
   case .proofStale: throw DirectWatchSnapshotFailure.pairingProofStale
   case .invalidWatchScope, .invalidPairingBinding: throw DirectWatchSnapshotFailure.pairingBinding
   }
  }
  guard pair.watchInstallation.range(of:"^watch-[a-f0-9-]{36}$",options:.regularExpression) != nil,
        pair.pairingBindingSHA256.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else { throw DirectWatchSnapshotFailure.pairingBinding }
  return(snapshot,pair,certificateDER)
 }

 private static func identityCertificate(_ identity:SecIdentity)->SecCertificate?{var certificate:SecCertificate?;guard SecIdentityCopyCertificate(identity,&certificate)==errSecSuccess else{return nil};return certificate}
 private func directV3Identity(member:String,courseId:String,teeId:String,roundId:String,roundRevision:Int64,allowProfileRenewal:Bool=false)throws->(SoulGolfDirectCacheWatchV3.Identity,SoulGolfDirectCacheWatchV3.Snapshot,SoulGolfPairedWatch.Pair,Data,SecCertificate,SecIdentity,URL,String){
  let(snapshot,pair,certificateDER)=try directV3Read(member:member,courseId:courseId,teeId:teeId,allowProfileRenewal:allowProfileRenewal)
  guard let identity,let anchor,let origin=URL(string:"https://golf-dev.soulanova.com"),
        let installation=profile["installationScope"] as? String,
        let certificateSHA=profile["clientCertificateSHA256"] as? String,
        let publicKeySHA=profile["publicKeyX963SHA256"] as? String,
        SoulGolfDirectCacheWatchV3.safeID(member),SoulGolfDirectCacheWatchV3.safeID(installation),
        SoulGolfDirectCacheWatchV3.safeID(roundId),SoulGolfDirectCacheWatchV3.safeID(courseId),SoulGolfDirectCacheWatchV3.safeID(teeId),
        roundRevision>=0,roundRevision<=SoulGolfDirectCacheWatchV3.safeInteger,
        let certificate=Self.identityCertificate(identity),let certificateKey=SecCertificateCopyKey(certificate),
        let point=SecKeyCopyExternalRepresentation(certificateKey,nil) as Data?,
        point.count==65,point.first==0x04,SoulGolfDirectCacheWatchV3.sha(point)==publicKeySHA else{throw Failure.closed}
  let value=SoulGolfDirectCacheWatchV3.Identity(memberScope:member,installationScope:installation,phoneCertificateSHA256:certificateSHA,phonePublicKeySHA256:publicKeySHA,watchInstallationScope:pair.watchInstallation,pairingBindingSHA256:pair.pairingBindingSHA256,roundId:roundId,courseId:courseId,teeId:teeId,roundRevision:roundRevision)
  // The enrolled CA verifies signed metadata. TLS for the fixed stable service
  // uses system PKI/hostname validation; no client certificate is sent.
  return(value,snapshot,pair,certificateDER,anchor,identity,origin,"")
 }

 private func renewalStoreAccount(member:String,installation:String)->String{"\(member):\(installation)"}
 private func persistRenewedV3(profileEnvelope:[String:Any],sessionEnvelope:[String:Any],member:String,installation:String)throws{
  let value:[String:Any] = ["schemaVersion":"soulgolf.device-profile-store.v3","memberScope":member,"installationScope":installation,
                            "signedProfile":profileEnvelope,"signedSession":sessionEnvelope]
  let data=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys])
  guard data.count<=16_384 else{throw Failure.closed}
  let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.soulanova.golf.gps.native-review.v3",
                          kSecAttrAccount as String:renewalStoreAccount(member:member,installation:installation)]
  let attrs:[String:Any]=[kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
  let status=SecItemUpdate(query as CFDictionary,attrs as CFDictionary)
  if status==errSecItemNotFound{var add=query;for(k,v) in attrs{add[k]=v};guard SecItemAdd(add as CFDictionary,nil)==errSecSuccess else{throw Failure.closed}}
  else if status != errSecSuccess{throw Failure.closed}
 }

 /// Migrate only the signed enrollment endpoint profile. This deliberately does
 /// not read course rows, cache permissions, acquisition envelopes, Watch state,
 /// or V3 authorization. It is the first step for a newly enrolled member whose
 /// phone identity exists but who has never acquired a course.
 func migrateEndpointProfile(member:String,token:String,completion:@escaping(Result<Void,Error>)->Void){
  lock.lock();var operation="native_preflight"
  do{
   #if canImport(UIKit)
   operation="application_active_check";guard UIApplication.shared.applicationState == .active else{throw Failure.closed}
   #endif
   operation="development_configuration_check"
   guard ownerFieldTestCacheEnabled,
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String == "rhkaerduobytsmezllpe",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfProfileRenewalDevelopmentEnabled") as? String == "YES",
         token.utf8.count <= 16_384,!token.isEmpty,!token.contains("\r"),!token.contains("\n") else{throw Failure.closed}
   operation="load_enrolled_identity";try load(member,clearPairingOnMemberChange:false,allowInvalidProfileForRevocationProbe:true)
   operation="validate_enrolled_profile"
   guard let ca=anchor,hash(SecCertificateCopyData(ca) as Data)==SoulGolfDeviceEnrollmentV3.enrollmentCASHA256,
         let identity,let signedProfile=signedProfile as? [String:Any],
         let installation=profile["installationScope"] as? String,
         profile["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
         let enrollmentExpiresAt=(profile["enrollmentExpiresAt"] as? NSNumber)?.int64Value,
         enrollmentExpiresAt > Int64(Date().timeIntervalSince1970*1000),
         let clientHash=profile["clientCertificateSHA256"] as? String,
         let publicHash=profile["publicKeyX963SHA256"] as? String,
         let enrollmentId=profile["enrollmentId"] as? String else{throw Failure.closed}
   operation="validate_secure_enclave_identity"
   guard let certificate=Self.identityCertificate(identity),
         hash(SecCertificateCopyData(certificate) as Data) == clientHash,
         let certKey=SecCertificateCopyKey(certificate),
         let point=SecKeyCopyExternalRepresentation(certKey,nil) as Data?,point.count==65,point.first==0x04,hash(point)==publicHash,
         let privateKey=try? Self.privateKey(identity),
         let attributes=SecKeyCopyAttributes(privateKey) as? [String:Any],
         attributes[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String,
         let certValidity=try? SoulGolfDerivedWatchPermission.certificateValidity(SecCertificateCopyData(certificate) as Data),
         certValidity.notBefore<=Int64(Date().timeIntervalSince1970*1000),certValidity.notAfter>Int64(Date().timeIntervalSince1970*1000),
         enrollmentExpiresAt<=certValidity.notAfter else{throw Failure.closed}
   // Even a profile already pinned to the stable Development host must be
   // checked against the authenticated enrollment row on normal Resume. The
   // issuer can return the exact 410 revoked signal only after mTLS, JWT, the
   // signed profile, and the stored enrollment identity all match. A local
   // endpoint-pin match alone is not proof that the server enrollment remains
   // active. Successful checks renew only the signed profile metadata; they do
   // not read course data or consume provider requests.
   operation="prepare_revocation_probe"
   // Keep the original envelope byte-for-byte. Do not trust its claims before
   // the server's authenticated mTLS/JWT check; the issuer returns 410 only
   // when this exact peer identity is revoked. Active rows still require a
   // valid signed challenge/profile and can never reach local deletion.
   guard let envelope=signedProfile["payloadBase64"] as? String,
         let profilePayload=Data(base64Encoded:envelope),profilePayload.count<=16_384,
         profilePayload.base64EncodedString()==envelope else{throw Failure.closed}
   var base=profile;for key in ["sessionAuthorization","signedProfile","signedSession"]{base.removeValue(forKey:key)}
   let profileDigest=hash(profilePayload),revision=max(1,(profile["profileRevision"] as? NSNumber)?.int64Value ?? 1)
   let transport=SoulGolfEndpointProfileMigrationTransport(identity:identity,certificate:certificate,enrollmentCA:ca,token:token,member:member)
   lock.unlock()
   transport.migrate(signedProfile:signedProfile,ca:ca,member:member,installation:installation,enrollmentId:enrollmentId,
                     clientCertificateSHA256:clientHash,publicKeyX963SHA256:publicHash,priorProfileSHA256:profileDigest,
                     priorProfileRevision:revision,privateKey:privateKey){[weak self] result in
    guard let self else{completion(.failure(SoulGolfProfileMigrationFailure(operation:"migration_owner_deallocated",errorDomain:"SoulGolfProfileMigration",errorCode:1007,httpStatus:nil)));return}
    self.lock.lock();defer{self.lock.unlock()}
    do{
     let renewed=try result.get()
     // The profile is an immutable identity record except for these four
     // endpoint/revision fields. Verify its CA signature and exact delta before
     // replacing the Keychain record.
     let bytes=try SoulGolfDirectCacheWatchV3.signedPayload(renewed,ca:ca,maximum:16_384)
     guard let next=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any],
           let actualRevision=SoulGolfDirectCacheWatchV3.integer(next["profileRevision"]),actualRevision==revision+1,
           let updated=SoulGolfDirectCacheWatchV3.integer(next["profileUpdatedAt"]),updated<=Int64(Date().timeIntervalSince1970*1000),
           next["origin"] as? String == SoulGolfEndpointProfileMigrationTransport.origin,
           next["tlsTrust"] as? String == SoulGolfEndpointProfileMigrationTransport.tlsTrust,
           let newLeaf=next["serverCertificateSHA256"] as? String,newLeaf.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
           next["memberScope"] as? String == member,next["installationScope"] as? String == installation,
           next["enrollmentId"] as? String == enrollmentId,next["clientCertificateSHA256"] as? String == clientHash,
           next["publicKeyX963SHA256"] as? String == publicHash,
           SoulGolfDirectCacheWatchV3.integer(next["enrollmentExpiresAt"]) == enrollmentExpiresAt,
           next["caDERBase64"] as? String == profile["caDERBase64"] as? String,
           let item=self.profileStoreData(member:member),let current=try? JSONSerialization.jsonObject(with:item) as? [String:Any],
           let currentEnvelope=current["signedProfile"] as? [String:Any],
           let currentPayload=try? SoulGolfDirectCacheWatchV3.signedPayload(currentEnvelope,ca:ca,maximum:16_384),
           self.hash(currentPayload)==profileDigest else{throw Failure.closed}
     var expected=base
     expected["origin"]=next["origin"];expected["serverCertificateSHA256"]=newLeaf;expected["tlsTrust"]=next["tlsTrust"]
     expected["profileRevision"]=actualRevision;expected["profileUpdatedAt"]=updated
     guard Set(next.keys)==Set(expected.keys),SoulGolfGPSV2.same(next,expected) else{throw Failure.closed}
     var stored=current;stored["origin"]=next["origin"];stored["serverCertificateSHA256"]=newLeaf;stored["tlsTrust"]=next["tlsTrust"]
     stored["profileRevision"]=actualRevision;stored["profileUpdatedAt"]=updated;stored["signedProfile"]=renewed
     // Old endpoint sessions are no longer valid after a pin/profile change.
     stored.removeValue(forKey:"sessionAuthorization");stored.removeValue(forKey:"signedSession")
     let data=try JSONSerialization.data(withJSONObject:stored,options:[.sortedKeys]);guard data.count<=65_536 else{throw Failure.closed}
     let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.soulanova.golf.gps.native-review.v1",kSecAttrAccount as String:"rhkaerduobytsmezllpe"]
     guard SecItemUpdate(q as CFDictionary,[kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly] as CFDictionary)==errSecSuccess else{throw Failure.closed}
     self.profile=next;self.signedProfile=renewed;self.cache?.logout();self.cache=nil
     completion(.success(()))
    }catch{completion(.failure(SoulGolfProfileMigrationFailure.wrapping(error,operation:"verify_and_store_renewed_profile")))}
   }
  }catch{lock.unlock();completion(.failure(SoulGolfProfileMigrationFailure.wrapping(error,operation:operation)))}
 }
 private func profileStoreData(member:String)->Data?{
  guard member==loadedMember else{return nil};var result:CFTypeRef?
  let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.soulanova.golf.gps.native-review.v1",kSecAttrAccount as String:"rhkaerduobytsmezllpe",kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
  guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess else{return nil};return result as? Data
 }
 private func verifyRenewedV3Session(member:String,installation:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,
                                     ca:SecCertificate,snapshot:SoulGolfDirectCacheWatchV3.Snapshot,identity:SoulGolfDirectCacheWatchV3.Identity)throws{
  var result:CFTypeRef?
  let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.soulanova.golf.gps.native-review.v3",
                          kSecAttrAccount as String:renewalStoreAccount(member:member,installation:installation),kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
  guard SecItemCopyMatching(query as CFDictionary,&result)==errSecSuccess,let data=(result as? [String:Any])?[kSecValueData as String] as? Data,data.count<=16_384,
        let value=try? JSONSerialization.jsonObject(with:data) as? [String:Any],value["schemaVersion"] as? String=="soulgolf.device-profile-store.v3",
        value["memberScope"] as? String==member,value["installationScope"] as? String==installation,
        let profileEnvelope=value["signedProfile"] as? [String:Any],let sessionEnvelope=value["signedSession"] as? [String:Any],
        let profileBytes=try? SoulGolfDirectCacheWatchV3.signedPayload(profileEnvelope,ca:ca,maximum:8192),
        let profile=try? SoulGolfDirectCacheWatchV3.object(profileBytes,maximum:8192),
        let sessionBytes=try? SoulGolfDirectCacheWatchV3.signedPayload(sessionEnvelope,ca:ca,maximum:8192),
        let session=try? SoulGolfDirectCacheWatchV3.object(sessionBytes,maximum:8192) else{throw Failure.closed}
  let now=Int64(Date().timeIntervalSince1970*1000)
  guard profile["schemaVersion"] as? String=="soulgolf.device-profile.v3",profile["origin"] as? String=="https://golf-dev.soulanova.com",
        profile["authorizationPath"] as? String=="/session5/scorecard-watch-direct-v3",profile["tlsTrust"] as? String=="system-pki-hostname-validated",
        profile["memberScope"] as? String==member,profile["installationScope"] as? String==installation,
        profile["clientCertificateSHA256"] as? String==identity.phoneCertificateSHA256,profile["publicKeyX963SHA256"] as? String==identity.phonePublicKeySHA256,
        profile["deviceKeyReplacement"] as? Bool==false,profile["clientCertificateReplacement"] as? Bool==false,
        profile["serverCourseDataPersistence"] as? Bool==false,profile["providerRequests"] as? Int==0,profile["paidRequestsAuthorized"] as? Int==0,
        profile["sourcePermissionSHA256"] as? String==snapshot.permissionSHA256,profile["sourceAcquisitionSHA256"] as? String==snapshot.acquisitionSHA256,
        profile["sourceAccessSHA256"] as? String==snapshot.sourceAccessSHA256,profile["sourceNormalizedSHA256"] as? String==snapshot.normalizedSHA256,
        SoulGolfDirectCacheWatchV3.integer(profile["sourceFetchedAt"])==snapshot.fetchedAt,SoulGolfDirectCacheWatchV3.integer(profile["sourceExpiresAt"])==snapshot.expiresAt,
        SoulGolfDirectCacheWatchV3.integer(profile["courseDataExpiresAt"])==snapshot.expiresAt,
        let profileEnd=SoulGolfDirectCacheWatchV3.integer(profile["expiresAt"]),profileEnd>now,
        session["schemaVersion"] as? String=="soulgolf.device-session.v3",session["memberScope"] as? String==member,
        session["installationScope"] as? String==installation,session["clientCertificateSHA256"] as? String==identity.phoneCertificateSHA256,
        session["publicKeyX963SHA256"] as? String==identity.phonePublicKeySHA256,
        session["watchInstallationScope"] as? String==identity.watchInstallationScope,
        session["roundId"] as? String==roundId,SoulGolfDirectCacheWatchV3.integer(session["roundRevision"])==roundRevision,
        session["coursePublicId"] as? String=="2XS4FGGP",session["courseId"] as? String==courseId,session["teeId"] as? String==teeId,
        session["sourcePermissionSHA256"] as? String==snapshot.permissionSHA256,session["sourceAcquisitionSHA256"] as? String==snapshot.acquisitionSHA256,
        session["sourceAccessSHA256"] as? String==snapshot.sourceAccessSHA256,session["sourceNormalizedSHA256"] as? String==snapshot.normalizedSHA256,
        SoulGolfDirectCacheWatchV3.integer(session["sourceFetchedAt"])==snapshot.fetchedAt,
        SoulGolfDirectCacheWatchV3.integer(session["courseDataExpiresAt"])==snapshot.expiresAt,
        session["watchPersistence"] as? Bool==false,session["serverCourseDataPersistence"] as? Bool==false,
        session["providerRequests"] as? Int==0,session["paidRequestsAuthorized"] as? Int==0,
        let sessionEnd=SoulGolfDirectCacheWatchV3.integer(session["expiresAt"]),sessionEnd>now,sessionEnd<=now+8*60*60*1000,sessionEnd<=profileEnd,sessionEnd<=snapshot.expiresAt,
        sessionEnd<=snapshot.accessValidUntil else{throw Failure.closed}
 }

 private func verifyRenewedV3Response(profileEnvelope:[String:Any],sessionEnvelope:[String:Any],member:String,roundId:String,roundRevision:Int64,
                                     courseId:String,teeId:String,renewalChallenge:[String:Any],snapshot:SoulGolfDirectCacheWatchV3.Snapshot,
                                     identity:SoulGolfDirectCacheWatchV3.Identity,ca:SecCertificate)throws{
  guard let profileBytes=try? SoulGolfDirectCacheWatchV3.signedPayload(profileEnvelope,ca:ca,maximum:8_192),
        let profile=try? SoulGolfDirectCacheWatchV3.object(profileBytes,maximum:8_192),
        let sessionBytes=try? SoulGolfDirectCacheWatchV3.signedPayload(sessionEnvelope,ca:ca,maximum:8_192),
        let session=try? SoulGolfDirectCacheWatchV3.object(sessionBytes,maximum:8_192) else{throw Failure.closed}
  let now=Int64(Date().timeIntervalSince1970*1000)
  // The renewal profile deliberately does not duplicate enrollment or
  // certificate deadlines. Bound it against the existing enrollment and the
  // actual certificate attached to the retained Secure Enclave identity.
  var enrolledCertificate:SecCertificate?
  guard let enrollmentEnd=(self.profile["enrollmentExpiresAt"] as? NSNumber)?.int64Value,
        let phoneIdentity=self.identity,
        SecIdentityCopyCertificate(phoneIdentity,&enrolledCertificate)==errSecSuccess,
        let enrolledCertificate,
        let certEnd=try? SoulGolfDerivedWatchPermission.certificateValidity(SecCertificateCopyData(enrolledCertificate) as Data).notAfter else { throw Failure.closed }
  guard Set(profile.keys)==Set("schemaVersion profileRevision issuedAt expiresAt origin authorizationPath tlsTrust memberScope installationScope clientCertificateSHA256 publicKeyX963SHA256 sourceClass publicId sourcePermissionSHA256 sourceAcquisitionSHA256 sourceAccessSHA256 sourceAccessSchemaVersion sourceAccessSignerKeyId sourceNormalizedSHA256 sourceFetchedAt sourceExpiresAt courseDataExpiresAt providerId providerUpdateRevision entitlementRevision deviceKeyReplacement clientCertificateReplacement serverCourseDataPersistence providerRequests paidRequestsAuthorized".split(separator:" ").map(String.init)),
        profile["schemaVersion"] as? String=="soulgolf.device-profile.v3",profile["origin"] as? String=="https://golf-dev.soulanova.com",
        profile["authorizationPath"] as? String=="/session5/scorecard-watch-direct-v3",profile["tlsTrust"] as? String=="system-pki-hostname-validated",
        profile["memberScope"] as? String==member,profile["installationScope"] as? String==identity.installationScope,
        profile["clientCertificateSHA256"] as? String==identity.phoneCertificateSHA256,profile["publicKeyX963SHA256"] as? String==identity.phonePublicKeySHA256,
        profile["sourceClass"] as? String=="STRACKA_INTERNAL",profile["publicId"] as? String=="2XS4FGGP",
        profile["sourcePermissionSHA256"] as? String==snapshot.permissionSHA256,profile["sourceAcquisitionSHA256"] as? String==snapshot.acquisitionSHA256,
        profile["sourceAccessSHA256"] as? String==snapshot.sourceAccessSHA256,profile["sourceNormalizedSHA256"] as? String==snapshot.normalizedSHA256,
        SoulGolfDirectCacheWatchV3.integer(profile["sourceFetchedAt"])==snapshot.fetchedAt,
        SoulGolfDirectCacheWatchV3.integer(profile["sourceExpiresAt"])==snapshot.expiresAt,
        SoulGolfDirectCacheWatchV3.integer(profile["courseDataExpiresAt"])==snapshot.expiresAt,
        profile["deviceKeyReplacement"] as? Bool==false,profile["clientCertificateReplacement"] as? Bool==false,
        profile["serverCourseDataPersistence"] as? Bool==false,profile["providerRequests"] as? Int==0,profile["paidRequestsAuthorized"] as? Int==0,
        let profileRevision=SoulGolfDirectCacheWatchV3.integer(profile["profileRevision"]),
        let profileIssued=SoulGolfDirectCacheWatchV3.integer(profile["issuedAt"]),profileIssued<=now,
        let profileEnd=SoulGolfDirectCacheWatchV3.integer(profile["expiresAt"]),profileEnd>now,
        profileEnd<=min(now+30*24*60*60*1000,enrollmentEnd,certEnd),
        Set(session.keys)==Set("schemaVersion sessionId issuedAt expiresAt memberScope installationScope clientCertificateSHA256 publicKeyX963SHA256 watchInstallationScope pairGeneration pairRevision roundId roundRevision coursePublicId courseId teeId sourcePermissionSHA256 sourceAcquisitionSHA256 sourceAccessSHA256 sourceAccessSchemaVersion sourceAccessSignerKeyId sourceNormalizedSHA256 sourceFetchedAt courseDataExpiresAt entitlementRevision providerUpdateRevision providerId profileRevision providerRequests paidRequestsAuthorized watchPersistence serverCourseDataPersistence".split(separator:" ").map(String.init)),
        session["schemaVersion"] as? String=="soulgolf.device-session.v3",session["memberScope"] as? String==member,
        session["installationScope"] as? String==identity.installationScope,session["clientCertificateSHA256"] as? String==identity.phoneCertificateSHA256,
        session["publicKeyX963SHA256"] as? String==identity.phonePublicKeySHA256,session["watchInstallationScope"] as? String==identity.watchInstallationScope,
        SoulGolfDirectCacheWatchV3.integer(session["pairGeneration"])==SoulGolfDirectCacheWatchV3.integer(renewalChallenge["pairGeneration"]),
        SoulGolfDirectCacheWatchV3.integer(session["pairRevision"])==SoulGolfDirectCacheWatchV3.integer(renewalChallenge["pairRevision"]),
        session["roundId"] as? String==roundId,SoulGolfDirectCacheWatchV3.integer(session["roundRevision"])==roundRevision,
        session["coursePublicId"] as? String=="2XS4FGGP",session["courseId"] as? String==courseId,session["teeId"] as? String==teeId,
        session["sourcePermissionSHA256"] as? String==snapshot.permissionSHA256,session["sourceAcquisitionSHA256"] as? String==snapshot.acquisitionSHA256,
        session["sourceAccessSHA256"] as? String==snapshot.sourceAccessSHA256,session["sourceNormalizedSHA256"] as? String==snapshot.normalizedSHA256,
        SoulGolfDirectCacheWatchV3.integer(session["sourceFetchedAt"])==snapshot.fetchedAt,
        SoulGolfDirectCacheWatchV3.integer(session["courseDataExpiresAt"])==snapshot.expiresAt,
        SoulGolfDirectCacheWatchV3.integer(session["profileRevision"])==profileRevision,session["providerId"] as? String=="STRACKA_GI",
        session["watchPersistence"] as? Bool==false,session["serverCourseDataPersistence"] as? Bool==false,
        session["providerRequests"] as? Int==0,session["paidRequestsAuthorized"] as? Int==0,
        let issued=SoulGolfDirectCacheWatchV3.integer(session["issuedAt"]),issued<=now,
        let end=SoulGolfDirectCacheWatchV3.integer(session["expiresAt"]),end>now,end<=now+8*60*60*1000,
        end<=profileEnd,end<=snapshot.expiresAt,end<=snapshot.accessValidUntil else{throw Failure.closed}
 }

 private func renewProfileV3(member:String,token:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,
                             completion:@escaping(Result<Void,Error>)->Void){
  lock.lock()
  do{
   guard UIApplication.shared.applicationState == .active,Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfProfileRenewalDevelopmentEnabled") as? String=="YES",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String==member,token.utf8.count<=16_384,!token.isEmpty else{throw Failure.closed}
   let(snapshot,_,_)=try directV3Read(member:member,courseId:courseId,teeId:teeId,allowProfileRenewal:true)
   guard snapshot.digest==digest else{throw Failure.closed}
   let current=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision,allowProfileRenewal:true)
   let sources=try directV3SourceEnvelopes(snapshot,member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision,allowProfileRenewal:true)
   let challengeBody:[String:Any] = ["schemaVersion":"soulgolf.device-profile.renewal-request.v3","action":"challenge",
      "installationScope":current.0.installationScope,"publicId":"2XS4FGGP","signedPermission":sources.0["signedPermission"]!,
      "signedAcquisition":sources.0["signedAcquisition"]!,"signedAccess":sources.0["signedAccess"]!]
   let transport=try SoulGolfDirectCacheWatchV3Transport(origin:current.6,path:"/device/profile-renewal-v3")
   directWatchV3Transport=transport;lock.unlock()
   transport.post(action:"challenge",payload:challengeBody,accessToken:token){[weak self] result in
    guard let self else{completion(.failure(Failure.closed));return};self.lock.lock()
    do{
     let response=try result.get()
     guard Set(response.keys)==Set(["schemaVersion","signedChallenge","providerRequests","paidRequestsAuthorized"]),
           response["schemaVersion"] as? String=="soulgolf.device-profile.renewal-challenge-response.v3",
           response["providerRequests"] as? Int==0,response["paidRequestsAuthorized"] as? Int==0,
           let signedChallenge=response["signedChallenge"] as? [String:Any],
           let validated=SoulGolfDirectCacheWatchV3.verifyRenewalChallenge(signedChallenge,ca:current.4,identity:current.0,snapshot:snapshot,
               now:Int64(Date().timeIntervalSince1970*1000)),
           let profileRevision=SoulGolfDirectCacheWatchV3.integer(validated.payload["profileRevision"]),
           let key=try? Self.privateKey(current.5),let attrs=SecKeyCopyAttributes(key) as? [String:Any],
           attrs[kSecAttrTokenID as String] as? String==kSecAttrTokenIDSecureEnclave as String else{throw Failure.closed}
     let proof=try SoulGolfDirectCacheWatchV3.renewalProof(challenge:validated.payload,challengeBytes:validated.bytes,identity:current.0,
        snapshot:snapshot,profileRevision:profileRevision,signingKey:key,now:Int64(Date().timeIntervalSince1970*1000))
     let renewBody:[String:Any] = ["schemaVersion":"soulgolf.device-profile.renewal-request.v3","action":"renew",
       "installationScope":current.0.installationScope,"publicId":"2XS4FGGP","signedChallenge":signedChallenge,"phoneProof":proof,
       "signedPermission":sources.0["signedPermission"]!,"signedAcquisition":sources.0["signedAcquisition"]!,"signedAccess":sources.0["signedAccess"]!]
     self.lock.unlock()
     // This is intentionally a one-shot renewal. An ambiguous result is never retried automatically.
     transport.post(action:"renew",payload:renewBody,accessToken:token){[weak self] renewal in
      guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
      do{
       let result=try renewal.get()
       guard Set(result.keys)==Set(["schemaVersion","signedProfile","signedSession","providerRequests","paidRequestsAuthorized"]),
             result["schemaVersion"] as? String=="soulgolf.device-profile.renewal-response.v3",
             result["providerRequests"] as? Int==0,result["paidRequestsAuthorized"] as? Int==0,
             let profile=result["signedProfile"] as? [String:Any],let session=result["signedSession"] as? [String:Any] else{throw Failure.closed}
       try self.verifyRenewedV3Response(profileEnvelope:profile,sessionEnvelope:session,member:member,roundId:roundId,roundRevision:roundRevision,
           courseId:courseId,teeId:teeId,renewalChallenge:validated.payload,snapshot:snapshot,identity:current.0,ca:current.4)
       try self.persistRenewedV3(profileEnvelope:profile,sessionEnvelope:session,member:member,installation:current.0.installationScope)
       completion(.success(()))
      }catch{completion(.failure(error))}
     }
    }catch{self.lock.unlock();completion(.failure(error))}
   }
  }catch{lock.unlock();completion(.failure(error))}
 }

 /// Ensures the signed metadata profile/session independently of Watch
 /// delivery. Pair identity and signed source evidence remain mandatory, but
 /// current Watch reachability and the Watch V3 compile gate are not.
 func directV3EnsureProfile(member:String,token:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,completion:@escaping(Result<Void,Error>)->Void){
  lock.lock()
  do{
   guard UIApplication.shared.applicationState == .active,
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfProfileRenewalDevelopmentEnabled") as? String=="YES",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String==member,
         !token.isEmpty,token.utf8.count<=16_384 else{throw Failure.closed}
   let(snapshot,_,_)=try directV3Read(member:member,courseId:courseId,teeId:teeId,allowProfileRenewal:true)
   guard snapshot.digest==digest else{throw Failure.closed}
   let identity=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision,allowProfileRenewal:true)
   if (try? verifyRenewedV3Session(member:member,installation:identity.0.installationScope,roundId:roundId,
       roundRevision:roundRevision,courseId:courseId,teeId:teeId,ca:identity.4,snapshot:snapshot,identity:identity.0)) != nil {
    lock.unlock();completion(.success(()));return
   }
   lock.unlock()
   renewProfileV3(member:member,token:token,roundId:roundId,roundRevision:roundRevision,courseId:courseId,teeId:teeId,digest:digest,completion:completion)
  }catch{lock.unlock();completion(.failure(error))}
 }

 private func directV3SourceEnvelopes(_ snapshot:SoulGolfDirectCacheWatchV3.Snapshot,member:String,courseId:String,teeId:String,roundId:String,roundRevision:Int64,allowProfileRenewal:Bool=false)throws->([String:Any],SoulGolfDirectCacheWatchV3.Identity,SoulGolfPairedWatch.Pair,Data,SecCertificate,SecIdentity,URL,String){
  let (identityValue,currentSnapshot,pair,certificateDER,ca,phoneIdentity,origin,serverHash)=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision,allowProfileRenewal:allowProfileRenewal)
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard currentSnapshot.digest==snapshot.digest,let cache,!pins.isEmpty,
        let read=try cache.restoreCloud(publicId:"2XS4FGGP",pinnedSigners:pins,devicePublicKeyX963SHA256:identityValue.phonePublicKeySHA256,clientCertificateSHA256:identityValue.phoneCertificateSHA256),
        let access=read.signedAccessDecision else{throw Failure.closed}
  let encoder=JSONEncoder()
  let envelopes:[String:Any]=["signedPermission":try JSONSerialization.jsonObject(with:encoder.encode(read.signedPermission)),
                              "signedAcquisition":try JSONSerialization.jsonObject(with:encoder.encode(read.signedAcquisition)),
                              "signedAccess":try JSONSerialization.jsonObject(with:encoder.encode(access))]
  return(envelopes,identityValue,pair,certificateDER,ca,phoneIdentity,origin,serverHash)
 }

 func directV3SnapshotDigest(member:String,courseId:String,teeId:String)throws->String{
  lock.lock();defer{lock.unlock()}
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe" else{throw DirectWatchSnapshotFailure.developmentConfiguration}
  return try directV3Read(member:member,courseId:courseId,teeId:teeId).0.digest
 }

 /// Development owner diagnostic. It deliberately reuses the production V3
 /// encrypted-cache read and snapshot validator, but returns only identity/count
 /// metadata. This method has no transport, renewal, issuer or Watch-send calls.
 func directV3SnapshotValidation(member:String,courseId:String,teeId:String)throws->[String:Any]{
  lock.lock();defer{lock.unlock()}
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe" else{throw DirectWatchSnapshotFailure.developmentConfiguration}
  let(read,_)=try directV3RestoreCacheRead(member:member,ownerDiagnosticReadOnly:true)
  var report=SoulGolfDirectCacheWatchV3.ownerStructuralDiagnostic(read:read,courseId:courseId,roundTeeId:teeId)
  report["validated"]=(report["nativeSnapshotValidationFailure"] as? String)=="none"
  report["reportAvailable"]=true
  report["publicCourseId"]="2XS4FGGP"
  report["courseId"]=courseId
  report["courseName"]="Stony Ford"
  report["selectedTeeIds"]=[report["selectedFrontTeeId"],report["selectedBackTeeId"]].compactMap{$0 as? String}
  report["selectedTeeNames"]=[report["selectedFrontTeeName"],report["selectedBackTeeName"]].compactMap{$0 as? String}
  report["holeCount"]=report["rootHoleCount"] ?? 0
  report["geometryAvailability"]=(report["geometryHoleCount"] as? Int ?? 0)>0 ? "available-in-cache":"not-present-in-cache"
  return report
 }

 /// Local member-flow snapshot preflight: strict source, selection, expiry,
 /// and 18-hole validation from the encrypted cache. No Watch readiness,
 /// authorization service, provider acquisition, or cache mutation is used.
 func directV3ValidateLocalSnapshot(member:String,courseId:String,teeId:String)throws->[String:Any]{
  lock.lock();defer{lock.unlock()}
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String==SoulGolfLocalSnapshotGatePolicy.developmentProject else{throw DirectWatchSnapshotFailure.developmentConfiguration}
  let(read,_)=try directV3RestoreCacheRead(member:member,ownerDiagnosticReadOnly:true)
  let snapshot=try SoulGolfDirectCacheWatchV3.snapshot(read:read,courseId:courseId,teeId:teeId)
  return ["holesSnapshotSHA256":snapshot.digest,"courseId":courseId,"teeId":teeId,
          "holeCount":(snapshot.courseData["holes"] as? [[String:Any]])?.count ?? 0,
          "expiresAt":min(snapshot.expiresAt,snapshot.accessValidUntil)]
 }

 func directV3Challenge(member:String,token:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,completion:@escaping(Result<[String:Any],Error>)->Void){
  // A normal round start does not need to renew an already-valid device
  // profile/session. Reuse it when it still verifies against the current cache,
  // identity, pair and round; renew only the metadata session when it does not.
  lock.lock()
  let reusable:Bool
  do{
   let(snapshot,_,_)=try directV3Read(member:member,courseId:courseId,teeId:teeId)
   guard digest==snapshot.digest else{throw Failure.closed}
   let identity=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
   reusable=(try? verifyRenewedV3Session(member:member,installation:identity.0.installationScope,roundId:roundId,
       roundRevision:roundRevision,courseId:courseId,teeId:teeId,ca:identity.4,snapshot:snapshot,identity:identity.0)) != nil
   lock.unlock()
  }catch{lock.unlock();completion(.failure(error));return}
  let issue={ [weak self] in
   guard let self else{completion(.failure(Failure.closed));return}
   self.directV3IssueChallenge(member:member,token:token,roundId:roundId,roundRevision:roundRevision,courseId:courseId,teeId:teeId,digest:digest,completion:completion)
  }
  if reusable{issue();return}
  renewProfileV3(member:member,token:token,roundId:roundId,roundRevision:roundRevision,courseId:courseId,teeId:teeId,digest:digest){result in
   switch result{case .failure(let error):completion(.failure(error));case .success:issue()}
  }
 }
 private func directV3IssueChallenge(member:String,token:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,completion:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock()
  do{
   guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment") as? String=="development-owner-field-test",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES",
         UIApplication.shared.applicationState == .active,
         !SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment")).isEmpty,
         let owner=Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,member==owner,
         token.utf8.count<=16_384,!token.isEmpty,let project=profile["developmentProjectRef"] as? String,project=="rhkaerduobytsmezllpe" else{throw Failure.closed}
   let(snapshot,pair,certificateDER)=try directV3Read(member:member,courseId:courseId,teeId:teeId)
   guard digest==snapshot.digest,pair.publicId=="2XS4FGGP",
         let (identityValue,_,_,_,ca,phoneIdentity,origin,serverHash)=try? directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision),
         SoulGolfDirectCacheWatchV3.sha(certificateDER)==identityValue.phoneCertificateSHA256 else{throw Failure.closed}
   try verifyRenewedV3Session(member:member,installation:identityValue.installationScope,roundId:roundId,roundRevision:roundRevision,courseId:courseId,teeId:teeId,ca:ca,snapshot:snapshot,identity:identityValue)
   let read=try directV3SourceEnvelopes(snapshot,member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
   let body:[String:Any]=["action":"challenge","schemaVersion":SoulGolfDirectCacheWatchV3.requestSchema,"installationScope":identityValue.installationScope,"publicId":"2XS4FGGP","courseId":courseId,"teeId":teeId,"roundId":roundId,"roundRevision":roundRevision,"holesSnapshotSHA256":snapshot.digest,"signedPermission":read.0["signedPermission"]!,"signedAcquisition":read.0["signedAcquisition"]!,"signedAccess":read.0["signedAccess"]!]
   let transport=try SoulGolfDirectCacheWatchV3Transport(origin:origin);directWatchV3Transport=transport;lock.unlock()
   transport.post(action:"challenge",payload:body,accessToken:token){[weak self] result in
    guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
    do{let response=try result.get();guard Set(response.keys)==Set(["schemaVersion","signedChallenge","providerRequests","paidRequestsAuthorized"]),response["schemaVersion"] as? String=="soulgolf.scorecard-watch.authorization-challenge-response.v3",response["providerRequests"] as? Int==0,response["paidRequestsAuthorized"] as? Int==0,let signed=response["signedChallenge"] as? [String:Any] else{throw Failure.closed}
     let current=try self.directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
     let validated=try SoulGolfDirectCacheWatchV3.verifyChallenge(signed,ca:current.4,snapshot:snapshot,identity:current.0,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000))
     self.directWatchV3Transport=nil;completion(.success(signed))
    }catch{self.directWatchV3Transport=nil;completion(.failure(Failure.closed))}
   }
  }catch{lock.unlock();completion(.failure(error))}
 }

 func directV3VerifyChallenge(member:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,signedChallenge:[String:Any])throws->Bool{
  lock.lock();defer{lock.unlock()}
  let(snapshot,_,_)=try directV3Read(member:member,courseId:courseId,teeId:teeId)
  let current=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
  guard digest==snapshot.digest else{throw Failure.closed}
  _=try SoulGolfDirectCacheWatchV3.verifyChallenge(signedChallenge,ca:current.4,snapshot:snapshot,identity:current.0,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000))
  return true
 }

 func directV3CreateProof(member:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,signedChallenge:[String:Any])throws->[String:Any]{
  lock.lock();defer{lock.unlock()}
  let(snapshot,_,_)=try directV3Read(member:member,courseId:courseId,teeId:teeId)
  let current=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
  guard digest==snapshot.digest,let key=try? Self.privateKey(current.5),
        let attrs=SecKeyCopyAttributes(key) as? [String:Any],attrs[kSecAttrTokenID as String] as? String==kSecAttrTokenIDSecureEnclave as String,
        let challenge=try? SoulGolfDirectCacheWatchV3.signedPayload(signedChallenge,ca:current.4,maximum:8192),
        let verified=try? SoulGolfDirectCacheWatchV3.verifyChallenge(signedChallenge,ca:current.4,snapshot:snapshot,identity:current.0,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000)) else{throw Failure.closed}
  return try SoulGolfDirectCacheWatchV3.proof(challenge:verified.payload,challengeBytes:challenge,identity:current.0,snapshot:snapshot,roundRevision:roundRevision,signingKey:key,now:Int64(Date().timeIntervalSince1970*1000))
 }

 private static func privateKey(_ identity:SecIdentity)throws->SecKey{var key:SecKey?;guard SecIdentityCopyPrivateKey(identity,&key)==errSecSuccess,let key else{throw Failure.closed};return key}

 func directV3Authorize(member:String,token:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,signedChallenge:[String:Any],phoneProof:[String:Any],completion:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock()
  do{
   guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String==member,
         token.utf8.count<=16_384,!token.isEmpty else{throw Failure.closed}
   let(snapshot,_,_)=try directV3Read(member:member,courseId:courseId,teeId:teeId)
   let current=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
   guard digest==snapshot.digest,
         (try? verifyRenewedV3Session(member:member,installation:current.0.installationScope,roundId:roundId,roundRevision:roundRevision,courseId:courseId,teeId:teeId,ca:current.4,snapshot:snapshot,identity:current.0)) != nil,
         let challengeBytes=try? SoulGolfDirectCacheWatchV3.signedPayload(signedChallenge,ca:current.4,maximum:8192),
         let challenge=try? SoulGolfDirectCacheWatchV3.verifyChallenge(signedChallenge,ca:current.4,snapshot:snapshot,identity:current.0,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000)),
         (try? SoulGolfDirectCacheWatchV3.verifyPhoneProof(phoneProof,certificateDER:current.3,challenge:challenge.payload,challengeBytes:challengeBytes,identity:current.0,snapshot:snapshot,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000))) != nil else{throw Failure.closed}
   let sources=try directV3SourceEnvelopes(snapshot,member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
   let body:[String:Any]=["action":"authorize","schemaVersion":SoulGolfDirectCacheWatchV3.requestSchema,"installationScope":current.0.installationScope,"publicId":"2XS4FGGP","signedChallenge":signedChallenge,"phoneProof":phoneProof,"signedPermission":sources.0["signedPermission"]!,"signedAcquisition":sources.0["signedAcquisition"]!,"signedAccess":sources.0["signedAccess"]!]
   let transport=try SoulGolfDirectCacheWatchV3Transport(origin:current.6);directWatchV3Transport=transport;lock.unlock()
   transport.post(action:"authorize",payload:body,accessToken:token){[weak self] result in
    guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
    do{let response=try result.get();guard Set(response.keys)==Set(["schemaVersion","signedAuthorization","context","providerRequests","paidRequestsAuthorized"]),response["schemaVersion"] as? String=="soulgolf.scorecard-watch.authorization-response.v3",response["providerRequests"] as? Int==0,response["paidRequestsAuthorized"] as? Int==0,let signed=response["signedAuthorization"] as? [String:Any],let context=response["context"] as? [String:Any] else{throw Failure.closed}
     let refreshed=try self.directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
     let currentSnapshot=try self.directV3Read(member:member,courseId:courseId,teeId:teeId).0
     let payload=try SoulGolfDirectCacheWatchV3.verifyAuthorization(signed,context:context,ca:refreshed.4,identity:refreshed.0,snapshot:currentSnapshot,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000))
     self.directWatchV3Transport=nil;completion(.success(["signedAuthorization":signed,"context":context,"sequence":payload["sequence"] as Any]))
    }catch{self.directWatchV3Transport=nil;completion(.failure(Failure.closed))}
   }
  }catch{lock.unlock();completion(.failure(error))}
 }

 func directV3VerifyAuthorization(member:String,roundId:String,roundRevision:Int64,courseId:String,teeId:String,digest:String,signedAuthorization:[String:Any],context:[String:Any])throws->Bool{
  lock.lock();defer{lock.unlock()}
  let snapshot=try directV3Read(member:member,courseId:courseId,teeId:teeId).0
  let current=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
  guard digest==snapshot.digest else{throw Failure.closed}
  _=try SoulGolfDirectCacheWatchV3.verifyAuthorization(signedAuthorization,context:context,ca:current.4,identity:current.0,snapshot:snapshot,roundRevision:roundRevision,now:Int64(Date().timeIntervalSince1970*1000))
  return true
 }

 func directV3Send(member:String,roundId:String,courseId:String,teeId:String,digest:String,signedAuthorization:[String:Any],phoneProof:[String:Any],context:[String:Any],completion:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock()
  do{
   guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDirectCacheWatchV3Enabled") as? String=="YES",
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String==member,
         WCSession.isSupported() else{throw Failure.closed}
   let session=WCSession.default
   let read=try directV3Read(member:member,courseId:courseId,teeId:teeId),snapshot=read.0
   guard let roundRevision=SoulGolfDirectCacheWatchV3.integer(context["roundRevision"]) else{throw Failure.closed}
   let current=try directV3Identity(member:member,courseId:courseId,teeId:teeId,roundId:roundId,roundRevision:roundRevision)
   let now=Int64(Date().timeIntervalSince1970*1000)
   try verifyRenewedV3Session(member:member,installation:current.0.installationScope,roundId:roundId,roundRevision:roundRevision,
       courseId:courseId,teeId:teeId,ca:current.4,snapshot:snapshot,identity:current.0)
   let authorization=try SoulGolfDirectCacheWatchV3.verifyAuthorization(signedAuthorization,context:context,ca:current.4,identity:current.0,snapshot:snapshot,roundRevision:roundRevision,now:now)
   guard digest==snapshot.digest,
         let cert=Self.identityCertificate(current.5),SoulGolfDirectCacheWatchV3.sha(SecCertificateCopyData(cert) as Data)==current.0.phoneCertificateSHA256 else{throw Failure.closed}
   try SoulGolfDirectCacheWatchV3.verifyTransportProof(phoneProof,certificateDER:current.3,authorization:authorization,identity:current.0,snapshot:snapshot,now:now)
   let proofPayloadText=phoneProof["payloadBase64"] as? String ?? ""
   guard !proofPayloadText.isEmpty,let proofPayload=Data(base64Encoded:proofPayloadText),proofPayload.count<=8192,
         let proofObj=try? SoulGolfDirectCacheWatchV3.object(proofPayload,maximum:8192),
         proofObj["roundId"] as? String==roundId,proofObj["holesSnapshotSHA256"] as? String==snapshot.digest,
         proofObj["watchInstallationScope"] as? String==current.0.watchInstallationScope,
         proofObj["pairingBindingSHA256"] as? String==current.0.pairingBindingSHA256,
         let rows=snapshot.courseData["holes"] as? [[String:Any]],rows.count==18,
         let packet=try? JSONSerialization.data(withJSONObject:["type":"soulgolf.watch.scorecard.v3","action":"upsertAuthorizedRound18","signedAuthorization":signedAuthorization,"phoneProof":phoneProof,"phoneCertificateDERBase64":current.3.base64EncodedString(),"courseData":snapshot.courseData],options:[.sortedKeys]),
         packet.count<=65_536 else{throw Failure.closed}
   guard let message=try JSONSerialization.jsonObject(with:packet) as? [String:Any] else{throw Failure.closed}
   guard let authorizationText=signedAuthorization["payloadBase64"] as? String,let authorizationBytes=Data(base64Encoded:authorizationText),
         authorizationBytes.base64EncodedString()==authorizationText,
         let expectedSequence=SoulGolfDirectCacheWatchV3.integer(context["sequence"]),
         let authorizationIssuedAt=SoulGolfDirectCacheWatchV3.integer(context["issuedAt"]),
         let authorizationExpiry=SoulGolfDirectCacheWatchV3.integer(context["expiresAt"]) else{throw Failure.closed}
   let authorizationId=SoulGolfDirectCacheWatchV3.sha(authorizationBytes)
   lock.unlock()
   SoulGolfReachableWatchTransport.send(message,on:session){transportResult in
    guard case .success(let reply)=transportResult else{
     completion(.success(["accepted":false,"reason":"watch-unreachable-or-message-failed"]));return
    }
    let exactKeys=Set(["type","authorizationId","sequence","courseId","teeId","holesSnapshotSHA256","result","receivedAt"])
    guard Set(reply.keys)==exactKeys,reply["type"] as? String=="soulgolf.watch.scorecard.v3.ack",
          reply["authorizationId"] as? String==authorizationId,
          SoulGolfDirectCacheWatchV3.integer(reply["sequence"])==expectedSequence,
          reply["courseId"] as? String==courseId,reply["teeId"] as? String==teeId,
          reply["holesSnapshotSHA256"] as? String==digest,
          let result=reply["result"] as? String,["accepted","alreadyAccepted"].contains(result),
          let receivedAt=SoulGolfDirectCacheWatchV3.integer(reply["receivedAt"]),receivedAt>=authorizationIssuedAt,receivedAt<=authorizationExpiry,receivedAt<=Int64(Date().timeIntervalSince1970*1000)+5_000 else{
      completion(.success(["reason":reply["reason"] as? String ?? "watch-acknowledgement-invalid"]));return
    }
    completion(.success(["authorizationId":authorizationId,"sequence":expectedSequence,"courseId":courseId,"teeId":teeId,
                         "holesSnapshotSHA256":digest,"result":result,"receivedAt":receivedAt]))
   }
  }catch{lock.unlock();completion(.failure(error))}
 }
 func commit(member: String, acquisition: [String: Any], normalized: String) throws -> [String: Any] {
  lock.lock(); defer { lock.unlock() }; try load(member)
  guard normalized.utf8.count <= 16_777_216, let cache, let permission = signedPermission, let access = signedAccess else { throw Failure.closed }
  try cache.commit(permission: permission, access: access, signedAcquisition: signed(acquisition, SoulGolfDeviceCourseCache.Signed.self), normalized: Data(normalized.utf8))
  return try frame(expectedCourse)
 }
 func select(member:String,publicId:String,selection:[String:Any])throws{
  lock.lock();defer{lock.unlock()};try load(member);guard let cache,publicId==expectedCourse,let hole=selection["holeNumber"] as? Int else{throw Failure.closed}
  func encoded(_ value:Any?)throws->String?{guard let value,!(value is NSNull) else{return nil};return String(data:try JSONSerialization.data(withJSONObject:value,options:[.fragmentsAllowed,.sortedKeys]),encoding:.utf8)}
  let value=try SoulGolfDeviceCourseCache.Selection(courseIdJSON:encoded(selection["courseId"]),teeIdJSON:encoded(selection["teeId"]),holeNumber:hole,frontTeeIdJSON:encoded(selection["frontTeeId"]),backTeeIdJSON:encoded(selection["backTeeId"]))
  if publicId=="2XS4FGGP" {
   let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
   guard let deviceHash=profile["publicKeyX963SHA256"] as? String,let certHash=profile["clientCertificateSHA256"] as? String else{throw Failure.closed}
   try cache.selectCloud(publicId:publicId,pinnedSigners:pins,devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash,selection:value)
  } else { guard let proof=signedAccess else{throw Failure.closed};try cache.select(publicId:publicId,access:proof,selection:value) }
 }
 /// Signs only facts read from the currently authorized encrypted cache. Challenge and
 /// selected IDs are checked against stored selection/source; no scorecard fact comes
 /// from JavaScript or a UI field. No provider call or persistent proof write occurs.
 func createDeviceLocalScorecardProof(member:String, publicId:String, signedChallenge:[String:Any]) throws -> [String:String] {
  lock.lock(); defer { lock.unlock() }
  let now=Int64(Date().timeIntervalSince1970*1000)
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard publicId=="2XS4FGGP", loadedMember==member, expectedCourse==publicId,
        let cache, let identity, let anchor,
        profile["memberScope"] as? String==member,
        let installation=profile["installationScope"] as? String,
        let certificateSHA=profile["clientCertificateSHA256"] as? String,
        let publicKeySHA=profile["publicKeyX963SHA256"] as? String,
        !pins.isEmpty,
        let pair=SoulGolfPairedWatch.current(), now>=pair.verifiedAt, now-pair.verifiedAt<=120_000,
        pair.publicId==publicId, let pairRound=pair.roundId, let pairHole=pair.holeNumber else { throw Failure.closed }
  guard let initial=try cache.restoreCloud(publicId:publicId,pinnedSigners:pins,devicePublicKeyX963SHA256:publicKeySHA,clientCertificateSHA256:certificateSHA),
        initial.record.memberScope==member, initial.record.installationScope==installation,
        initial.accessValidUntil>now, let selection=initial.selection,
        let courseJSON=selection.courseIdJSON,
        let teeJSON=selection.teeIdJSON ?? (selection.holeNumber<=9 ? selection.frontTeeIdJSON : selection.backTeeIdJSON),
        (try? JSONSerialization.jsonObject(with:Data(courseJSON.utf8),options:[.fragmentsAllowed])) != nil,
        let teeId=try? JSONSerialization.jsonObject(with:Data(teeJSON.utf8),options:[.fragmentsAllowed]),
        let root=try JSONSerialization.jsonObject(with:initial.normalized) as? [String:Any],
        root["schemaVersion"] as? String=="soulgolf.complete-course-normalized.v1", root["publicId"] as? String==publicId,
        let unitObject=root["scorecardUnit"] as? [String:Any], let sourceUnit=unitObject["unit"] as? String,
        sourceUnit=="yards" || sourceUnit=="meters",
        let cards=root["teeCards"] as? [[String:Any]], cards.count<=6400,
        let matching=cards.first(where:{(try? encodedJSONID($0["courseId"] as Any))==courseJSON && (try? encodedJSONID($0["teeId"] as Any))==teeJSON}),
        cards.filter({(try? encodedJSONID($0["courseId"] as Any))==courseJSON && (try? encodedJSONID($0["teeId"] as Any))==teeJSON}).count==1,
        let cachedCourseId=matching["courseId"], (try? encodedJSONID(cachedCourseId))==courseJSON,
        (try? encodedJSONID(cachedCourseId))==(try? encodedJSONID(publicId as Any)),
        let cardCourseName=matching["courseName"] as? String, !cardCourseName.isEmpty,
        let teeLabel=matching["teeName"] as? String, !teeLabel.isEmpty,
        let rows=matching["holes"] as? [[String:Any]], rows.count<=18,
        let row=rows.first(where:{$0["canonicalHoleNumber"] as? Int==selection.holeNumber}),
        rows.filter({$0["canonicalHoleNumber"] as? Int==selection.holeNumber}).count==1,
        let holeId=row["holeId"], let scoreFacts=row["facts"] as? [String:Any],
        let parFact=scoreFacts["par"] as? [String:Any], parFact["providedBy"] as? String=="STRACKA", let par=parFact["value"] as? Int,
        let distanceFact=scoreFacts["publishedDistance"] as? [String:Any], distanceFact["providedBy"] as? String=="STRACKA",
        distanceFact["unit"] as? String==sourceUnit,
        let distance=distanceFact["value"] as? Double, distance.isFinite,
        distance>0, distance<=1000 else { throw Failure.closed }
  let currentHole=selection.holeNumber
  guard pairRound.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
        pairHole==currentHole,
        let signedAcquisitionBytes=Data(base64Encoded:initial.signedAcquisition.payloadBase64),
        hash(signedAcquisitionBytes).range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else { throw Failure.closed }
  let source=SoulGolfDeviceLocalScorecardProof.Source(memberScope:member,phoneInstallationScope:installation,
        watchInstallationScope:pair.watchInstallation,pairingBindingSHA256:pair.pairingBindingSHA256,roundId:pairRound,publicId:publicId,
        sourceNormalizedSHA256:initial.record.normalizedSHA256,sourcePermissionSHA256:initial.permissionSHA256,
        sourceAcquisitionSHA256:hash(signedAcquisitionBytes),phoneCertificateSHA256:certificateSHA,
        phonePublicKeyX963SHA256:publicKeySHA,sourceFetchedAt:initial.record.fetchedAt,
        sourceExpiresAt:initial.record.expiresAt,accessValidUntil:initial.accessValidUntil,
        courseId:cachedCourseId,courseName:cardCourseName,teeId:teeId,teeName:teeLabel,holeId:holeId,holeNumber:currentHole,
        par:par,scorecardDistance:distance,distanceUnit:sourceUnit=="yards" ? "yd":"m")
  guard let caKey=SecCertificateCopyKey(anchor) else { throw Failure.closed }
  let prepared=try SoulGolfDeviceLocalScorecardProof.prepare(source:source,signedChallenge:signedChallenge,issuerKey:caKey,now:now,consumedChallenges:consumedScorecardChallenges)
  var phoneCertificate:SecCertificate?
  guard SecIdentityCopyCertificate(identity,&phoneCertificate)==errSecSuccess, let phoneCertificate,
        hash(SecCertificateCopyData(phoneCertificate) as Data)==certificateSHA else { throw Failure.closed }
  let proof=try SoulGolfDeviceLocalScorecardProof.sign(prepared,identity:identity,expectedCertificateSHA256:certificateSHA,expectedPublicKeyX963SHA256:publicKeySHA)
  // Recheck source, member, selection and Watch binding after signing, before release.
  guard loadedMember==member, expectedCourse==publicId,
        let finalPair=SoulGolfPairedWatch.current(),finalPair.pairingBindingSHA256==pair.pairingBindingSHA256,
        finalPair.watchInstallation==pair.watchInstallation,finalPair.roundId==pairRound,finalPair.holeNumber==pairHole,
        let finalRead=try cache.restoreCloud(publicId:publicId,pinnedSigners:pins,devicePublicKeyX963SHA256:publicKeySHA,clientCertificateSHA256:certificateSHA),
        finalRead.record.normalizedSHA256==initial.record.normalizedSHA256,
        finalRead.record.expiresAt==initial.record.expiresAt,
        finalRead.selection?.courseIdJSON==selection.courseIdJSON,
        finalRead.selection?.teeIdJSON==selection.teeIdJSON,
        finalRead.selection?.holeNumber==selection.holeNumber else { throw Failure.closed }
  consumedScorecardChallenges.insert(prepared.challengeDigest)
  if consumedScorecardChallenges.count>512 { consumedScorecardChallenges.removeAll(keepingCapacity:true); consumedScorecardChallenges.insert(prepared.challengeDigest) }
  return proof
 }
 /// Signs the staged-candidate readback proof with the already enrolled Secure
 /// Enclave identity. Only the challenge and metadata hashes leave this method.
 func signCacheReplacementChallenge(member:String,stageId:String,signedChallenge:[String:Any])throws->[String:Any]{
  lock.lock();defer{lock.unlock()};try load(member)
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard ownerFieldTestCacheEnabled,let cache,let identity,let profileMember=profile["memberScope"] as? String,profileMember==member,
        let installation=profile["installationScope"] as? String,let certificateHash=profile["clientCertificateSHA256"] as? String,
        !pins.isEmpty,let envelope=try? signed(signedChallenge,SoulGolfDeviceCourseCache.Signed.self),
        envelope.algorithm=="ECDSA-SHA256",SoulGolfDeviceCourseCache.verifyPinnedServerSignature(envelope,pins:pins),
        let challengeBytes=Data(base64Encoded:envelope.payloadBase64),let challenge=try JSONSerialization.jsonObject(with:challengeBytes) as? [String:Any] else{throw Failure.closed}
  let candidate=try cache.replacementCandidate(stageId:stageId)
  if candidate.mode=="register" {
   return try signCacheRegistrationChallenge(challenge,challengeBytes:challengeBytes,candidate:candidate,
    member:member,installation:installation,certificateHash:certificateHash,identity:identity)
  }
  guard exactObject(challenge,keys:["schemaVersion","challengeId","nonceBase64","memberScope","installationScope","clientCertificateSHA256","publicId","expectedBindingRevision","idempotencyKeySHA256","entitlementRevision","providerRevision","sourcePermissionSHA256","sourceAcquisitionSHA256","sourceAccessSHA256","normalizedSHA256","fetchedAt","expiresAt","providerUpdateSequence","issuedAt","challengeExpiresAt","fullCandidateReadbackRequired","coursePayloadPersistence","providerRequests"]),
        challenge["schemaVersion"] as? String=="soulgolf.device-course-cache-binding-update-challenge.v1",
        let challengeId=challenge["challengeId"] as? String,challengeId.range(of:"^[A-Za-z0-9_-]{24,120}$",options:.regularExpression) != nil,
        let nonceText=challenge["nonceBase64"] as? String,let nonce=Data(base64Encoded:nonceText),nonce.count==32,nonce.base64EncodedString()==nonceText,
        let expectedRevision=(challenge["expectedBindingRevision"] as? NSNumber)?.int64Value,expectedRevision>=1,
        let entitlementRevision=(challenge["entitlementRevision"] as? NSNumber)?.int64Value,entitlementRevision>=1,
        let providerRevision=(challenge["providerRevision"] as? NSNumber)?.int64Value,providerRevision>=1,
        let fetchedAt=(challenge["fetchedAt"] as? NSNumber)?.int64Value,let expiresAt=(challenge["expiresAt"] as? NSNumber)?.int64Value,
        let sequence=(challenge["providerUpdateSequence"] as? NSNumber)?.int64Value,sequence>=0,
        let issued=(challenge["issuedAt"] as? NSNumber)?.int64Value,
        let challengeExpires=(challenge["challengeExpiresAt"] as? NSNumber)?.int64Value,
        issued<=Int64(Date().timeIntervalSince1970*1000),issued>=0,challengeExpires>issued,challengeExpires-issued<=120_000,
        Int64(Date().timeIntervalSince1970*1000)<challengeExpires,
        challenge["memberScope"] as? String==member,challenge["installationScope"] as? String==installation,
        challenge["clientCertificateSHA256"] as? String==certificateHash,challenge["publicId"] as? String=="2XS4FGGP",
        challenge["fullCandidateReadbackRequired"] as? Bool==true,challenge["coursePayloadPersistence"] as? Bool==false,
        challenge["providerRequests"] as? Int==0 else{throw Failure.closed}
  func envelopeHash(_ value:SoulGolfDeviceCourseCache.Signed)throws->String{guard let bytes=Data(base64Encoded:value.payloadBase64) else{throw Failure.closed};return hash(bytes)}
  guard candidate.expectedBindingRevision==expectedRevision,candidate.memberScope==member,candidate.installationScope==installation,
        candidate.publicId=="2XS4FGGP",candidate.record.fetchedAt==fetchedAt,candidate.record.expiresAt==expiresAt,
        candidate.record.providerUpdateSequence==sequence,candidate.record.normalizedSHA256==challenge["normalizedSHA256"] as? String,
        hash(Data(candidate.idempotencyKey.utf8))==challenge["idempotencyKeySHA256"] as? String,
        try envelopeHash(candidate.permission)==challenge["sourcePermissionSHA256"] as? String,
        try envelopeHash(candidate.acquisition)==challenge["sourceAcquisitionSHA256"] as? String,
        try envelopeHash(candidate.access)==challenge["sourceAccessSHA256"] as? String else{throw Failure.closed}
  let proof:[String:Any]=[
   "schemaVersion":"soulgolf.device-course-cache-binding-update-proof.v1","canonicalization":"sorted-keys-utf8-v1",
   "purpose":"soulgolf.device-course-cache-binding-update-challenge.v1","challengeId":challengeId,
   "challengeNonceSHA256":hash(nonce),"challengePayloadSHA256":hash(challengeBytes),"memberScope":member,
   "installationScope":installation,"clientCertificateSHA256":certificateHash,"publicId":"2XS4FGGP",
   "expectedBindingRevision":expectedRevision,"idempotencyKeySHA256":hash(Data(candidate.idempotencyKey.utf8)),
   "sourcePermissionSHA256":try envelopeHash(candidate.permission),"sourceAcquisitionSHA256":try envelopeHash(candidate.acquisition),
   "sourceAccessSHA256":try envelopeHash(candidate.access),"normalizedSHA256":candidate.record.normalizedSHA256,
   "fetchedAt":candidate.record.fetchedAt,"expiresAt":candidate.record.expiresAt,"providerUpdateSequence":candidate.record.providerUpdateSequence,
   "entitlementRevision":entitlementRevision,"providerRevision":providerRevision,"issuedAt":Int64(Date().timeIntervalSince1970*1000),
   "proofExpiresAt":challengeExpires,"fullCandidateReadback":true]
  guard JSONSerialization.isValidJSONObject(proof),let proofBytes=try? JSONSerialization.data(withJSONObject:proof,options:[.sortedKeys]),
        proofBytes.count<=8192,let parsed=try? JSONSerialization.jsonObject(with:proofBytes) as? [String:Any],
        exactObject(parsed,keys:["schemaVersion","canonicalization","purpose","challengeId","challengeNonceSHA256","challengePayloadSHA256","memberScope","installationScope","clientCertificateSHA256","publicId","expectedBindingRevision","idempotencyKeySHA256","sourcePermissionSHA256","sourceAcquisitionSHA256","sourceAccessSHA256","normalizedSHA256","fetchedAt","expiresAt","providerUpdateSequence","entitlementRevision","providerRevision","issuedAt","proofExpiresAt","fullCandidateReadback"]),
        let encoded=try? JSONSerialization.data(withJSONObject:parsed,options:[.sortedKeys]),encoded==proofBytes else{throw Failure.closed}
  var privateKey:SecKey?;guard SecIdentityCopyPrivateKey(identity,&privateKey)==errSecSuccess,let privateKey,
        let keyAttributes=SecKeyCopyAttributes(privateKey) as? [String:Any],
        keyAttributes[kSecAttrTokenID as String] as? String==kSecAttrTokenIDSecureEnclave as String,
        let signature=SecKeyCreateSignature(privateKey,.ecdsaSignatureMessageX962SHA256,proofBytes as CFData,nil) as Data?,
        !signature.isEmpty,signature.count<=512 else{throw Failure.closed}
  return ["challengeId":challengeId,"deviceProof":["algorithm":"ECDSA-SHA256","payloadBase64":proofBytes.base64EncodedString(),"signatureBase64":signature.base64EncodedString()]]
 }
 private func signCacheRegistrationChallenge(_ challenge:[String:Any],challengeBytes:Data,
   candidate:SoulGolfDeviceCourseCache.ReplacementCandidate,member:String,installation:String,
   certificateHash:String,identity:SecIdentity)throws->[String:Any]{
  let challengeKeys=["schemaVersion","challengeId","nonceBase64","memberScope","installationScope","clientCertificateSHA256","publicId","expectedBindingRevision","idempotencyKeySHA256","entitlementRevision","providerRevision","sourcePermissionSHA256","sourceAcquisitionSHA256","normalizedSHA256","fetchedAt","expiresAt","providerUpdateSequence","issuedAt","challengeExpiresAt","fullCandidateReadbackRequired","coursePayloadPersistence","providerRequests"]
  let now=Int64(Date().timeIntervalSince1970*1000)
  func payloadHash(_ value:SoulGolfDeviceCourseCache.Signed)throws->String{guard let bytes=Data(base64Encoded:value.payloadBase64) else{throw Failure.closed};return hash(bytes)}
  guard exactObject(challenge,keys:challengeKeys),challenge["schemaVersion"] as? String=="soulgolf.device-course-cache-binding-register-challenge.v1",
        let challengeId=challenge["challengeId"] as? String,challengeId.range(of:"^[A-Za-z0-9_-]{24,120}$",options:.regularExpression) != nil,
        let nonceText=challenge["nonceBase64"] as? String,let nonce=Data(base64Encoded:nonceText),nonce.count==32,nonce.base64EncodedString()==nonceText,
        let revision=(challenge["expectedBindingRevision"] as? NSNumber)?.int64Value,revision==0,
        let entitlementRevision=(challenge["entitlementRevision"] as? NSNumber)?.int64Value,entitlementRevision>=1,
        let providerRevision=(challenge["providerRevision"] as? NSNumber)?.int64Value,providerRevision>=1,
        let fetched=(challenge["fetchedAt"] as? NSNumber)?.int64Value,let expires=(challenge["expiresAt"] as? NSNumber)?.int64Value,
        let sequence=(challenge["providerUpdateSequence"] as? NSNumber)?.int64Value,sequence>=0,
        let issued=(challenge["issuedAt"] as? NSNumber)?.int64Value,let deadline=(challenge["challengeExpiresAt"] as? NSNumber)?.int64Value,
        issued>=0,issued<=now,deadline>issued,deadline-issued<=120_000,now<deadline,
        challenge["memberScope"] as? String==member,challenge["installationScope"] as? String==installation,
        challenge["clientCertificateSHA256"] as? String==certificateHash,challenge["publicId"] as? String==candidate.publicId,
        challenge["idempotencyKeySHA256"] as? String==hash(Data(candidate.idempotencyKey.utf8)),
        try payloadHash(candidate.permission)==challenge["sourcePermissionSHA256"] as? String,
        try payloadHash(candidate.acquisition)==challenge["sourceAcquisitionSHA256"] as? String,
        challenge["normalizedSHA256"] as? String==candidate.record.normalizedSHA256,
        fetched==candidate.record.fetchedAt,expires==candidate.record.expiresAt,sequence==candidate.record.providerUpdateSequence,
        candidate.mode=="register",candidate.expectedBindingRevision==0,
        challenge["fullCandidateReadbackRequired"] as? Bool==true,challenge["coursePayloadPersistence"] as? Bool==false,
        challenge["providerRequests"] as? Int==0 else{throw Failure.closed}
  let proof:[String:Any]=[
   "schemaVersion":"soulgolf.device-course-cache-binding-register-proof.v1","canonicalization":"sorted-keys-utf8-v1",
   "purpose":"soulgolf.device-course-cache-binding-register-challenge.v1","challengeId":challengeId,
   "challengeNonceSHA256":hash(nonce),"challengePayloadSHA256":hash(challengeBytes),"memberScope":member,
   "installationScope":installation,"clientCertificateSHA256":certificateHash,"publicId":candidate.publicId,
   "expectedBindingRevision":0,"idempotencyKeySHA256":hash(Data(candidate.idempotencyKey.utf8)),
   "sourcePermissionSHA256":try payloadHash(candidate.permission),"sourceAcquisitionSHA256":try payloadHash(candidate.acquisition),
   "normalizedSHA256":candidate.record.normalizedSHA256,"fetchedAt":candidate.record.fetchedAt,"expiresAt":candidate.record.expiresAt,
   "providerUpdateSequence":candidate.record.providerUpdateSequence,"entitlementRevision":entitlementRevision,
   "providerRevision":providerRevision,"issuedAt":now,"proofExpiresAt":deadline,"fullCandidateReadback":true]
  let proofKeys=["schemaVersion","canonicalization","purpose","challengeId","challengeNonceSHA256","challengePayloadSHA256","memberScope","installationScope","clientCertificateSHA256","publicId","expectedBindingRevision","idempotencyKeySHA256","sourcePermissionSHA256","sourceAcquisitionSHA256","normalizedSHA256","fetchedAt","expiresAt","providerUpdateSequence","entitlementRevision","providerRevision","issuedAt","proofExpiresAt","fullCandidateReadback"]
  guard JSONSerialization.isValidJSONObject(proof),let proofBytes=try? JSONSerialization.data(withJSONObject:proof,options:[.sortedKeys]),proofBytes.count<=8192,
        let parsed=try? JSONSerialization.jsonObject(with:proofBytes) as? [String:Any],exactObject(parsed,keys:proofKeys),
        let encoded=try? JSONSerialization.data(withJSONObject:parsed,options:[.sortedKeys]),encoded==proofBytes else{throw Failure.closed}
  var privateKey:SecKey?;guard SecIdentityCopyPrivateKey(identity,&privateKey)==errSecSuccess,let privateKey,
        let attrs=SecKeyCopyAttributes(privateKey) as? [String:Any],attrs[kSecAttrTokenID as String] as? String==kSecAttrTokenIDSecureEnclave as String,
        let signature=SecKeyCreateSignature(privateKey,.ecdsaSignatureMessageX962SHA256,proofBytes as CFData,nil) as Data?,
        !signature.isEmpty,signature.count<=512 else{throw Failure.closed}
  return ["challengeId":challengeId,"deviceProof":["algorithm":"ECDSA-SHA256","payloadBase64":proofBytes.base64EncodedString(),"signatureBase64":signature.base64EncodedString()]]
 }
 func verifyCacheReplacementReadback(member:String,stageId:String,signedDecision:[String:Any])throws->[String:Any]{
  lock.lock();defer{lock.unlock()};try load(member)
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard ownerFieldTestCacheEnabled,loadedMember==member,let cache,let deviceHash=profile["publicKeyX963SHA256"] as? String,
        let certHash=profile["clientCertificateSHA256"] as? String,!pins.isEmpty,
        let signed=try? self.signed(signedDecision,SoulGolfDeviceCourseCache.Signed.self) else{throw Failure.closed}
  var result=try cache.verifyReplacementReadback(stageId:stageId,signedDecision:signed,pinnedSigners:pins,
   devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash)
  result["signedDecision"]=try JSONSerialization.jsonObject(with:JSONEncoder().encode(signed))
  return result
 }
 func activateCacheReplacement(member:String,stageId:String,signedDecision:[String:Any])throws->Bool{
  lock.lock();defer{lock.unlock()};try load(member)
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard ownerFieldTestCacheEnabled,loadedMember==member,let cache,let deviceHash=profile["publicKeyX963SHA256"] as? String,
        let certHash=profile["clientCertificateSHA256"] as? String,!pins.isEmpty,
        let signed=try? self.signed(signedDecision,SoulGolfDeviceCourseCache.Signed.self) else{throw Failure.closed}
  return try cache.activateReplacement(stageId:stageId,signedDecision:signed,pinnedSigners:pins,
   devicePublicKeyX963SHA256:deviceHash,clientCertificateSHA256:certHash)
 }
 func discardCacheReplacement(member:String,stageId:String)throws{
  lock.lock();defer{lock.unlock()};try load(member);guard ownerFieldTestCacheEnabled,loadedMember==member,let cache else{throw Failure.closed}
  try cache.discardReplacement(stageId:stageId)
 }
 func recordCacheReplacementProof(member:String,stageId:String,challengeId:String,signedChallenge:SoulGolfDeviceCourseCache.Signed,deviceProof:SoulGolfDeviceCourseCache.Signed)throws{
  lock.lock();defer{lock.unlock()};try load(member);guard ownerFieldTestCacheEnabled,loadedMember==member,let cache else{throw Failure.closed}
  try cache.recordReplacementProof(stageId:stageId,challengeId:challengeId,signedChallenge:signedChallenge,deviceProof:deviceProof)
 }
 func markCacheReplacementCommitAttempted(member:String,stageId:String)throws{
  lock.lock();defer{lock.unlock()};try load(member);guard ownerFieldTestCacheEnabled,loadedMember==member,let cache else{throw Failure.closed}
  try cache.markReplacementCommitAttempted(stageId:stageId)
 }
 func pendingCacheReplacement(member:String)->[String:Any]?{
  lock.lock();defer{lock.unlock()};do{try load(member)}catch{return nil};guard ownerFieldTestCacheEnabled,loadedMember==member else{return nil}
  return cache?.pendingReplacement()
 }
 func stageCacheReplacement(member:String,signedPermission:[String:Any],signedAccess:[String:Any],
                            signedAcquisition:[String:Any],normalizedJSON:String)throws->[String:Any]{
  lock.lock();defer{lock.unlock()};try load(member)
  #if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
  guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
        member==Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
        UIApplication.shared.applicationState == .active else{throw Failure.closed}
  #else
  throw Failure.closed
  #endif
  guard let cache,let deviceHash=profile["publicKeyX963SHA256"] as? String,
        let certHash=profile["clientCertificateSHA256"] as? String,
        let permission=try? self.signed(signedPermission,SoulGolfDeviceCourseCache.Signed.self),
        let access=try? self.signed(signedAccess,SoulGolfDeviceCourseCache.Signed.self),
        let acquisition=try? self.signed(signedAcquisition,SoulGolfDeviceCourseCache.Signed.self),
        let normalized=normalizedJSON.data(using:.utf8),normalized.count<=16_777_216 else{throw Failure.closed}
  let pins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard !pins.isEmpty else{throw Failure.closed}
  let common=(permission,access,acquisition,normalized,pins,deviceHash,certHash)
  if try cache.hasLocalCourseFile(publicId:"2XS4FGGP"){
   return try cache.stageReplacement(permission:common.0,access:common.1,signedAcquisition:common.2,normalized:common.3,
    pinnedSigners:common.4,devicePublicKeyX963SHA256:common.5,clientCertificateSHA256:common.6)
  }
  return try cache.stageInitialRegistration(permission:common.0,access:common.1,signedAcquisition:common.2,normalized:common.3,
   pinnedSigners:common.4,devicePublicKeyX963SHA256:common.5,clientCertificateSHA256:common.6)
 }
 /// Preflights the CA-signed device-cache permission before course-detail dispatch.
 /// This request is metadata-only; the permission remains in memory and no provider request occurs.
 func replacementPermissionPreflight(member:String,token:String,acquisitionPolicySHA256:String,
                           completion:@escaping(Result<Bool,Error>)->Void){
  lock.lock()
  do{
   try load(member)
   #if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
   guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
         member==Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
         Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment") as? String=="development-owner-field-test",
         UIApplication.shared.applicationState == .active else{throw Failure.closed}
   #else
   throw Failure.closed
   #endif
   guard let identity,let anchor,let origin=profile["origin"] as? String,
         let serverHash=profile["serverCertificateSHA256"] as? String,
         acquisitionPolicySHA256.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
         token.utf8.count<=16384,!token.isEmpty,!token.contains("\r"),!token.contains("\n") else{throw Failure.closed}
   let generationStart=generation,expectedInstall=profile["installationScope"] as? String ?? ""
   let transport=try CacheAuthorityTransport(origin:origin,serverHash:serverHash,anchor:anchor,identity:identity,token:token,permissionSHA256:nil){[weak self] result in
    guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
    guard self.generation==generationStart,self.loadedMember==member,self.profile["installationScope"] as? String==expectedInstall else{completion(.failure(Failure.closed));return}
    self.cacheAuthorityTransport=nil
    do{
     let value=try result.get(),keys:Set<String>=["schemaVersion","signedPermission","signedAccess","permissionSHA256","providerRequests","paidRequestsAuthorized"]
     guard Set(value.keys)==keys,value["schemaVersion"] as? String=="soulgolf.course-cache-access-response.v1",
           value["providerRequests"] as? Int==0,value["paidRequestsAuthorized"] as? Int==0,
           let pEnvelope=try? self.signed(value["signedPermission"] as Any,SoulGolfDeviceCourseCache.Signed.self),
           let aEnvelope=try? self.signed(value["signedAccess"] as Any,SoulGolfDeviceCourseCache.Signed.self),
           let permission:SoulGolfDeviceCourseCache.Permission=try? self.verified(pEnvelope,SoulGolfDeviceCourseCache.Permission.self),
           let access:SoulGolfDeviceCourseCache.Access=try? self.verified(aEnvelope,SoulGolfDeviceCourseCache.Access.self),
           let cache=self.cache,
           let pBytes=Data(base64Encoded:pEnvelope.payloadBase64),value["permissionSHA256"] as? String==self.hash(pBytes),
           permission.schemaVersion=="soulgolf.device-course-cache-permission.v1",permission.publicId=="2XS4FGGP",
           permission.memberScope==member,permission.installationScope==expectedInstall,
           permission.acquisitionPolicySHA256==acquisitionPolicySHA256,
           permission.nativeIntegrationCommit==Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeIntegrationCommit") as? String,
           permission.sourceClass=="STRACKA_INTERNAL",permission.endpoint=="/courses/getCourseGroupDetail",
           permission.requestNotBefore>=permission.issuedAt,permission.requestNotAfter>Int64(Date().timeIntervalSince1970*1000),
           permission.maximumRetentionMs==SoulGolfDeviceCourseCache.year,permission.devicePersistence,!permission.serverPersistence,
           !permission.deviceBackup,permission.noAITransfer,permission.paidRequestsAuthorized==0,
           (try? cache.validateReplacementPermission(pEnvelope)) != nil,
           access.schemaVersion=="soulgolf.course-cache-access.v1",access.publicId=="2XS4FGGP",
           access.memberScope==member,access.installationScope==expectedInstall,access.validUntil>Int64(Date().timeIntervalSince1970*1000),
           access.sequence>=0,access.providerUpdateSequence>=0,access.checkedAt>=0,access.checkedAt<=Int64(Date().timeIntervalSince1970*1000),
           access.subscriptionActive,access.accountActive,access.memberActive else{throw Failure.closed}
     completion(.success(true))
    }catch{completion(.failure(Failure.closed))}
   }
   cacheAuthorityTransport=transport;lock.unlock();transport.start()
  }catch{lock.unlock();completion(.failure(error))}
 }
 func replacementAuthority(member:String,token:String,signedAcquisition:[String:Any],
                           completion:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock()
  do{
   try load(member)
   #if SOULGOLF_OWNER_FIELD_TEST && canImport(UIKit)
   guard Bundle.main.object(forInfoDictionaryKey:"SoulGolfDevelopmentProjectRef") as? String=="rhkaerduobytsmezllpe",
         member==Bundle.main.object(forInfoDictionaryKey:"SoulGolfFieldOwnerUUID") as? String,
         UIApplication.shared.applicationState == .active else{throw Failure.closed}
   #else
   throw Failure.closed
   #endif
   guard let identity,let anchor,let origin=profile["origin"] as? String,
         let serverHash=profile["serverCertificateSHA256"] as? String,
         token.utf8.count<=16384,!token.isEmpty,!token.contains("\r"),!token.contains("\n"),
         let envelope=try? signed(signedAcquisition,SoulGolfDeviceCourseCache.Signed.self) else{throw Failure.closed}
   let acquisition: SoulGolfDeviceCourseCache.Acquisition?
   if envelope.algorithm == "ECDSA-SHA256-TLS-LEAF-V2" {
    acquisition = try? SoulGolfDeviceCourseCache.verifyTLSLeafAcquisition(envelope,host:"golf-dev.soulanova.com",expectedLeafSHA256:serverHash)
   } else { acquisition = try? verified(envelope,SoulGolfDeviceCourseCache.Acquisition.self) }
   guard let acquisition,
         ["soulgolf.device-course-cache-acquisition.v1","soulgolf.course-device-cache-acquisition.v2"].contains(acquisition.schemaVersion),
         (acquisition.schemaVersion != "soulgolf.course-device-cache-acquisition.v2" || acquisition.signerCertificateSHA256 == serverHash),
         acquisition.publicId=="2XS4FGGP",acquisition.memberScope==member,
         acquisition.installationScope==profile["installationScope"] as? String,
         acquisition.permissionSHA256.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{throw Failure.closed}
   let generationStart=generation,expectedInstall=profile["installationScope"] as? String ?? ""
   let transport=try CacheAuthorityTransport(origin:origin,serverHash:serverHash,anchor:anchor,identity:identity,token:token,
    permissionSHA256:acquisition.permissionSHA256){[weak self] result in
    guard let self else{completion(.failure(Failure.closed));return};self.lock.lock();defer{self.lock.unlock()}
    guard self.generation==generationStart,self.loadedMember==member,self.profile["installationScope"] as? String==expectedInstall else{completion(.failure(Failure.closed));return}
    self.cacheAuthorityTransport=nil
    do{
     let value=try result.get(),keys:Set<String>=["schemaVersion","signedPermission","signedAccess","permissionSHA256","providerRequests","paidRequestsAuthorized"]
     guard Set(value.keys)==keys,value["schemaVersion"] as? String=="soulgolf.course-cache-access-response.v1",
           value["providerRequests"] as? Int==0,value["paidRequestsAuthorized"] as? Int==0,
           value["permissionSHA256"] as? String==acquisition.permissionSHA256,
           let pEnvelope=try? self.signed(value["signedPermission"] as Any,SoulGolfDeviceCourseCache.Signed.self),
           let aEnvelope=try? self.signed(value["signedAccess"] as Any,SoulGolfDeviceCourseCache.Signed.self),
           let permission: SoulGolfDeviceCourseCache.Permission=try? self.verified(pEnvelope,SoulGolfDeviceCourseCache.Permission.self),
           let access: SoulGolfDeviceCourseCache.Access=try? self.verified(aEnvelope,SoulGolfDeviceCourseCache.Access.self),
           let pBytes=Data(base64Encoded:pEnvelope.payloadBase64),hash(pBytes)==acquisition.permissionSHA256,
           permission.publicId=="2XS4FGGP",permission.memberScope==member,permission.installationScope==expectedInstall,
           access.schemaVersion=="soulgolf.course-cache-access.v1",access.publicId=="2XS4FGGP",
           access.memberScope==member,access.installationScope==expectedInstall,
           access.providerUpdateSequence==acquisition.providerUpdateSequence,
           access.checkedAt>=0,access.checkedAt<=Int64(Date().timeIntervalSince1970*1000),
           access.validUntil>Int64(Date().timeIntervalSince1970*1000),access.subscriptionActive,access.accountActive,access.memberActive else{throw Failure.closed}
     completion(.success(["signedPermission":try JSONSerialization.jsonObject(with:JSONEncoder().encode(pEnvelope)),
      "signedAccess":try JSONSerialization.jsonObject(with:JSONEncoder().encode(aEnvelope))]))
    }catch{completion(.failure(Failure.closed))}
   }
   cacheAuthorityTransport=transport;lock.unlock();transport.start()
  }catch{lock.unlock();completion(.failure(error))}
 }
 /// Read only the locally signed enrollment identity needed to address the
 /// Development pairing endpoint. The backend independently checks this scope
 /// against the authenticated member's current enrollment record.
 func watchPairingEnrollmentIdentity(member: String) throws -> [String: String] {
  lock.lock(); defer { lock.unlock() }
  guard Bundle.main.object(forInfoDictionaryKey: "SoulGolfDevelopmentProjectRef") as? String == "rhkaerduobytsmezllpe",
        UUID(uuidString: member) != nil else { throw Failure.closed }
  try load(member)
  guard loadedMember == member, profile["memberScope"] as? String == member,
        profile["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
        let installation = profile["installationScope"] as? String,
        installation.range(of: "^[-A-Za-z0-9_]{1,150}$", options: .regularExpression) != nil,
        let certificateSHA = profile["clientCertificateSHA256"] as? String,
        certificateSHA.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
        let identity else { throw Failure.closed }
  var certificate: SecCertificate?
  var key: SecKey?
  guard SecIdentityCopyCertificate(identity, &certificate) == errSecSuccess, let certificate,
        hash(SecCertificateCopyData(certificate) as Data) == certificateSHA,
        let publicKey = SecCertificateCopyKey(certificate),
        let point = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?, point.count == 65, point.first == 0x04,
        SecIdentityCopyPrivateKey(identity, &key) == errSecSuccess, let key,
        let attrs = SecKeyCopyAttributes(key) as? [String: Any],
        attrs[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String else { throw Failure.closed }
  return ["schemaVersion": "soulgolf.watch-phone-enrollment-identity.v1", "memberScope": member,
          "phoneInstallationScope": installation, "phoneCertificateSHA256": certificateSHA]
 }

 /// Phone assertion for Session 4/5's Development-only create-once pair enrollment.
 /// The server verifies the embedded Watch key-possession signature and this
 /// assertion against the already-enrolled phone certificate. No identifiers
 /// supplied by JavaScript are used to establish the pair.
 func createWatchPairingAttestation(member: String, signedChallenge: [String: Any]) throws -> [String: String] {
  lock.lock(); defer { lock.unlock() }
  let now = Int64(Date().timeIntervalSince1970 * 1000)
  let challengeSignerPins=SoulGolfDeviceCourseCache.trustedCloudSignerPins(
   Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerPins"),
   environment:Bundle.main.object(forInfoDictionaryKey:"SoulGolfCacheAccessSignerEnvironment"))
  guard !challengeSignerPins.isEmpty else { throw WatchPairingAttestationFailure.developmentSignerPinMissingOrUntrusted }
  guard loadedMember == member, profile["memberScope"] as? String == member,
        let installation = profile["installationScope"] as? String,
        let certificateSHA = profile["clientCertificateSHA256"] as? String,
        let pair = SoulGolfPairedWatch.current(now: now) else {
   throw WatchPairingAttestationFailure.challengePayloadNonceIdentityOrExpiryMismatch
  }
  guard let identity else { throw WatchPairingAttestationFailure.secureEnclaveKeyOrCertificateLookupFailed }
  guard exactObject(signedChallenge, keys: ["algorithm", "payloadBase64", "signatureBase64"]),
        signedChallenge["algorithm"] as? String == "ECDSA-SHA256",
        let payloadText = signedChallenge["payloadBase64"] as? String, let payload = Data(base64Encoded: payloadText),
        payload.count <= 8192, payload.base64EncodedString() == payloadText,
        let signatureText = signedChallenge["signatureBase64"] as? String, let signature = Data(base64Encoded: signatureText),
        signature.count <= 512, signature.base64EncodedString() == signatureText else {
   throw WatchPairingAttestationFailure.challengePayloadNonceIdentityOrExpiryMismatch
  }
  guard SoulGolfDeviceCourseCache.verifyPinnedServerSignature(
   .init(algorithm:"ECDSA-SHA256",payloadBase64:payloadText,signatureBase64:signatureText),
   pins:challengeSignerPins) else { throw WatchPairingAttestationFailure.developmentChallengeSignatureInvalid }
  guard let challenge = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
        let schema = challenge["schemaVersion"] as? String,
        (schema == "soulgolf.watch-pair-enrollment.challenge.v1" || schema == "soulgolf.watch-pair-replacement.challenge.v1"),
        let challengeId = challenge["challengeId"] as? String, challengeId.range(of: "^[A-Za-z0-9_-]{16,120}$", options: .regularExpression) != nil,
        let nonceText = challenge["nonceBase64"] as? String, let nonce = Data(base64Encoded: nonceText), nonce.count == 32,
        nonce.base64EncodedString() == nonceText,
        let issuedAt = challenge["issuedAt"] as? Int64, let expiresAt = challenge["expiresAt"] as? Int64,
        issuedAt <= now, now < expiresAt, expiresAt - issuedAt <= 60_000,
        challenge["memberScope"] as? String == member,
        challenge["phoneInstallationScope"] as? String == installation,
        challenge["phoneCertificateSHA256"] as? String == certificateSHA,
        challenge["watchInstallationScope"] as? String == pair.watchInstallation,
        challenge["watchPublicKeyX963SHA256"] as? String == pair.watchPublicKeyX963SHA256,
        challenge["pairingBindingSHA256"] as? String == pair.pairingBindingSHA256,
        let proofBytes = Data(base64Encoded: pair.watchProofPayloadBase64),
        let proofSignature = Data(base64Encoded: pair.watchProofSignatureBase64),
        challenge["watchProofSHA256"] as? String == hash(proofBytes + proofSignature) else {
   throw WatchPairingAttestationFailure.challengePayloadNonceIdentityOrExpiryMismatch
  }
  if schema == "soulgolf.watch-pair-enrollment.challenge.v1" {
   guard exactObject(challenge, keys: ["schemaVersion", "challengeId", "nonceBase64", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope", "watchPublicKeyX963SHA256", "pairingBindingSHA256", "watchProofSHA256", "issuedAt", "expiresAt"]) else {
    throw WatchPairingAttestationFailure.challengePayloadNonceIdentityOrExpiryMismatch
   }
  } else {
   guard exactObject(challenge, keys: ["schemaVersion", "challengeId", "nonceBase64", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope", "watchPublicKeyX963SHA256", "pairingBindingSHA256", "watchProofSHA256", "receiverNativeIntegrationCommit", "replacementOf", "issuedAt", "expiresAt"]),
         challenge["receiverNativeIntegrationCommit"] as? String == pair.receiverCommit,
         let old = challenge["replacementOf"] as? [String: Any],
         exactObject(old, keys: ["phoneInstallationScope", "generation", "revision", "pairingBindingSHA256"]),
         let oldPhone = old["phoneInstallationScope"] as? String,
         oldPhone.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil,
         oldPhone != installation,
         let oldGeneration = old["generation"] as? Int, oldGeneration > 0,
         let oldRevision = old["revision"] as? Int, oldRevision > 0,
         let oldBinding = old["pairingBindingSHA256"] as? String,
         oldBinding.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else {
    throw WatchPairingAttestationFailure.challengePayloadNonceIdentityOrExpiryMismatch
   }
  }
  let attestation: [String: Any] = [
   "schemaVersion": "soulgolf.watch-pair-enrollment-attestation.v1",
   "challengeId": challengeId, "nonceSHA256": hash(nonce), "memberScope": member,
   "phoneInstallationScope": installation, "phoneCertificateSHA256": certificateSHA,
   "watchInstallationScope": pair.watchInstallation, "watchPublicKeyX963Base64": pair.watchPublicKeyX963Base64,
   "watchPublicKeyX963SHA256": pair.watchPublicKeyX963SHA256, "pairingBindingSHA256": pair.pairingBindingSHA256,
   "watchProof": ["algorithm": "ECDSA-SHA256", "payloadBase64": pair.watchProofPayloadBase64, "signatureBase64": pair.watchProofSignatureBase64],
   "wcSessionObservation": "activated-paired-installed-reachable", "observedAt": now, "expiresAt": expiresAt,
   "serverPersistence": false, "licensedCourseFactsIncluded": false
  ]
  guard JSONSerialization.isValidJSONObject(attestation),
        let bytes = try? JSONSerialization.data(withJSONObject: attestation, options: [.sortedKeys]),
        bytes.count <= 16_384 else { throw WatchPairingAttestationFailure.phoneAttestationSerializationOrFormatFailed }
  var cert: SecCertificate?, key: SecKey?
  guard SecIdentityCopyCertificate(identity, &cert) == errSecSuccess, let cert,
        hash(SecCertificateCopyData(cert) as Data) == certificateSHA,
        SecIdentityCopyPrivateKey(identity, &key) == errSecSuccess, let key,
        let attrs = SecKeyCopyAttributes(key) as? [String: Any],
        attrs[kSecAttrTokenID as String] as? String == kSecAttrTokenIDSecureEnclave as String else {
   throw WatchPairingAttestationFailure.secureEnclaveKeyOrCertificateLookupFailed
  }
  guard let signed = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, bytes as CFData, nil) as Data?,
        !signed.isEmpty, signed.count <= 512 else { throw WatchPairingAttestationFailure.secureEnclaveSigningFailed }
  guard let attestationPayload = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
        exactObject(attestationPayload, keys: ["schemaVersion", "challengeId", "nonceSHA256", "memberScope", "phoneInstallationScope", "phoneCertificateSHA256", "watchInstallationScope", "watchPublicKeyX963Base64", "watchPublicKeyX963SHA256", "pairingBindingSHA256", "watchProof", "wcSessionObservation", "observedAt", "expiresAt", "serverPersistence", "licensedCourseFactsIncluded"]),
        let roundTrip = try? JSONSerialization.data(withJSONObject: attestationPayload, options: [.sortedKeys]), roundTrip == bytes else {
   throw WatchPairingAttestationFailure.phoneAttestationSerializationOrFormatFailed
  }
  guard let current = SoulGolfPairedWatch.current(), current.pairingBindingSHA256 == pair.pairingBindingSHA256,
        current.watchInstallation == pair.watchInstallation else { throw WatchPairingAttestationFailure.challengePayloadNonceIdentityOrExpiryMismatch }
  return ["status":"signed", "algorithm": "ECDSA-SHA256", "payloadBase64": bytes.base64EncodedString(), "signatureBase64": signed.base64EncodedString()]
 }
 private func exactObject(_ value: [String: Any], keys: [String]) -> Bool { Set(value.keys) == Set(keys) }
 /// Drop only in-memory references to the superseded phone enrollment. The
 /// Keychain course partition and the locally observed Watch identity remain.
 func invalidateEnrollmentContextPreservingPairing(member:String) throws {
  lock.lock();defer{lock.unlock()}
  guard loadedMember.isEmpty || loadedMember==member else{throw Failure.closed}
  generation+=1;cloudGeneration+=1;directWatchV3Transport?.cancelSilently();directWatchV3Transport=nil
  watchIssuer?.cancel();watchIssuer=nil;cloudTransport?.cancel();cloudTransport=nil
  cacheAuthorityTransport?.cancel();cacheAuthorityTransport=nil;cache?.logout();cache=nil
  loadedMember="";signedAccess=nil;signedPermission=nil;cloudMode=false;proofUntil=0
  profile=[:];signedProfile=nil;identity=nil;anchor=nil;consumedScorecardChallenges.removeAll(keepingCapacity:false)
  let done=finish;finish=nil;task?.cancel();task=nil;session?.invalidateAndCancel();session=nil
  bytes.removeAll(keepingCapacity:false);done?(.failure(Failure.closed))
 }
 func clear() {
  SoulGolfPairedWatch.clear()
  lock.lock(); defer { lock.unlock() }; generation += 1;cloudGeneration+=1;directWatchV3Transport?.cancelSilently();directWatchV3Transport=nil;watchIssuer?.cancel();watchIssuer=nil;cloudTransport?.cancel();cloudTransport=nil;cacheAuthorityTransport?.cancel();cacheAuthorityTransport=nil; cache?.logout(); cache = nil; loadedMember = ""; signedAccess = nil; signedPermission = nil;cloudMode=false; proofUntil = 0; profile = [:]; signedProfile = nil; identity = nil; anchor = nil; consumedScorecardChallenges.removeAll(keepingCapacity:false)
  let done = finish; finish = nil; task?.cancel(); task = nil; session?.invalidateAndCancel(); session = nil; bytes.removeAll(keepingCapacity: false); done?(.failure(Failure.closed))
 }
 private func complete(_ result: Result<[String: Any], Error>) { let done = finish; finish = nil; task = nil; session?.finishTasksAndInvalidate(); session = nil; bytes.removeAll(keepingCapacity: false); done?(result) }
 func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
 func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
  lock.lock(); defer { lock.unlock() }
  guard session === self.session else { completionHandler(.cancelAuthenticationChallenge, nil); return }
  if cloudMode {
   guard challenge.protectionSpace.host=="rhkaerduobytsmezllpe.supabase.co",challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust else{completionHandler(.cancelAuthenticationChallenge,nil);return}
   completionHandler(.performDefaultHandling,nil);return
  }
  guard let host = URL(string: profile["origin"] as? String ?? "")?.host, challenge.protectionSpace.host == host else { completionHandler(.cancelAuthenticationChallenge, nil); return }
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

/// One bounded, no-store mTLS profile migration to the fixed Development host.
/// The peer is validated by system PKI/hostname and then its DER leaf hash is
/// required to match the enrollment-CA-signed challenge. No redirects, cookies,
/// cache, provider routes, acquisition envelope, or course facts are used.
private final class SoulGolfEndpointProfileMigrationTransport:NSObject,URLSessionDataDelegate,URLSessionTaskDelegate,@unchecked Sendable{
 static let origin="https://golf-dev.soulanova.com"
 static let tlsTrust="system-pki-hostname-validated+signed-leaf-sha256"
 private let endpoint=URL(string:origin+"/device/profile-endpoint-renewal-v1")!
 private let identity:SecIdentity,certificate:SecCertificate,enrollmentCA:SecCertificate,token:String,member:String,lock=NSRecursiveLock()
 private var session:URLSession?,task:URLSessionDataTask?,body=Data(),status=0,responseAccepted=false,peerLeafSHA256:String?,taskOperation="challenge_request",failureOperation:String?,transportFailure:SoulGolfProfileMigrationFailure?,completion:((Result<(Data,String),Error>)->Void)?
 init(identity:SecIdentity,certificate:SecCertificate,enrollmentCA:SecCertificate,token:String,member:String){self.identity=identity;self.certificate=certificate;self.enrollmentCA=enrollmentCA;self.token=token;self.member=member;super.init()}
 deinit{task?.cancel();session?.invalidateAndCancel()}
 private func failure(_ operation:String,_ domain:String,_ code:Int,_ httpStatus:Int?=nil)->SoulGolfProfileMigrationFailure{
  SoulGolfProfileMigrationFailure(operation:operation,errorDomain:domain,errorCode:code,httpStatus:httpStatus)
 }
 func migrate(signedProfile:[String:Any],ca:SecCertificate,member:String,installation:String,enrollmentId:String,
              clientCertificateSHA256:String,publicKeyX963SHA256:String,priorProfileSHA256:String,priorProfileRevision:Int64,
              privateKey:SecKey,completion:@escaping(Result<[String:Any],Error>)->Void){
  let config=URLSessionConfiguration.ephemeral;config.urlCache=nil;config.httpCookieStorage=nil;config.urlCredentialStorage=nil;config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
  let session=URLSession(configuration:config,delegate:self,delegateQueue:nil);lock.lock();self.session=session;lock.unlock()
  let challengeRequest:[String:Any]=["schemaVersion":"soulgolf.gps.endpoint-profile-renewal.v1","action":"challenge","installationScope":installation,"signedProfile":signedProfile]
  post(challengeRequest,operation:"challenge_request"){[weak self] result in
   guard let self else{completion(.failure(SoulGolfProfileMigrationFailure(operation:"transport_owner_deallocated",errorDomain:"SoulGolfProfileMigration",errorCode:1006,httpStatus:nil)));return}
   do{
    let(bytes,peerHash)=try result.get();guard let response=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],
      Set(response.keys)==Set(["schemaVersion","signedChallenge","providerRequests","paidRequestsAuthorized"]),
      response["schemaVersion"] as? String=="soulgolf.gps.endpoint-profile-renewal.v1.challenge-response.v1",
      response["providerRequests"] as? Int==0,response["paidRequestsAuthorized"] as? Int==0,
      let signedChallenge=response["signedChallenge"] as? [String:Any],
      let payloadBytes=try? SoulGolfDirectCacheWatchV3.signedPayload(signedChallenge,ca:ca,maximum:8192),
      let p=try? SoulGolfDirectCacheWatchV3.object(payloadBytes,maximum:8192),
      SoulGolfDirectCacheWatchV3.exact(p,SoulGolfDirectCacheWatchV3.endpointProfileMigrationChallengeKeys),
      p["schemaVersion"] as? String=="soulgolf.gps.endpoint-profile-renewal.v1.challenge.v1",
      p["memberScope"] as? String==member,p["installationScope"] as? String==installation,p["enrollmentId"] as? String==enrollmentId,
      p["clientCertificateSHA256"] as? String==clientCertificateSHA256,p["publicKeyX963SHA256"] as? String==publicKeyX963SHA256,
      p["priorProfileSHA256"] as? String==priorProfileSHA256,
      SoulGolfDirectCacheWatchV3.integer(p["priorProfileRevision"])==priorProfileRevision,
      p["targetOrigin"] as? String==Self.origin,p["targetServerCertificateSHA256"] as? String==peerHash,
      p["tlsTrust"] as? String==Self.tlsTrust,
      let challengePayload=signedChallenge["payloadBase64"] as? String,let challengeData=Data(base64Encoded:challengePayload) else{throw self.failure("challenge_response_validation","SoulGolfProfileMigration",1001)}
    let proof=try SoulGolfDirectCacheWatchV3.endpointProfileMigrationProof(challenge:p,challengeBytes:challengeData,member:member,
      installation:installation,enrollmentId:enrollmentId,clientCertificateSHA256:clientCertificateSHA256,
      publicKeyX963SHA256:publicKeyX963SHA256,priorProfileSHA256:priorProfileSHA256,peerLeafSHA256:peerHash,
      signingKey:privateKey,now:Int64(Date().timeIntervalSince1970*1000))
    let renewal:[String:Any]=["schemaVersion":"soulgolf.gps.endpoint-profile-renewal.v1","action":"renew",
      "installationScope":installation,"signedProfile":signedProfile,"signedChallenge":signedChallenge,"deviceProof":proof]
    self.post(renewal,operation:"renewal_request"){response in
     do{
      let(bytes,renewPeer)=try response.get();guard renewPeer==peerHash,
        let result=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],
        Set(result.keys)==Set(["schemaVersion","signedProfile","providerRequests","paidRequestsAuthorized","deviceKeyReplacement","clientCertificateReplacement"]),
        result["schemaVersion"] as? String=="soulgolf.gps.endpoint-profile-renewal.v1.response.v1",
        result["providerRequests"] as? Int==0,result["paidRequestsAuthorized"] as? Int==0,
        result["deviceKeyReplacement"] as? Bool==false,result["clientCertificateReplacement"] as? Bool==false,
        let renewed=result["signedProfile"] as? [String:Any] else{throw self.failure("renewal_response_validation","SoulGolfProfileMigration",1002)}
      completion(.success(renewed))
     }catch{completion(.failure(SoulGolfProfileMigrationFailure.wrapping(error,operation:"renewal_response_validation")))}
    }
   }catch{completion(.failure(SoulGolfProfileMigrationFailure.wrapping(error,operation:"challenge_response_validation")))}
  }
 }
 private func post(_ payload:[String:Any],operation:String,completion:@escaping(Result<(Data,String),Error>)->Void){
  guard let session,let data=try? JSONSerialization.data(withJSONObject:payload,options:[.sortedKeys,.withoutEscapingSlashes]),data.count<=32_768 else{completion(.failure(failure(operation+"_request_encoding","SoulGolfProfileMigration",1003)));return}
  lock.lock();body.removeAll(keepingCapacity:false);status=0;responseAccepted=false;peerLeafSHA256=nil;taskOperation=operation;failureOperation=nil;transportFailure=nil;self.completion=completion;lock.unlock()
  var request=URLRequest(url:endpoint,cachePolicy:.reloadIgnoringLocalAndRemoteCacheData,timeoutInterval:15);request.httpMethod="POST";request.httpBody=data
  request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization");request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("application/json",forHTTPHeaderField:"Accept");request.setValue("private, no-store, max-age=0",forHTTPHeaderField:"Cache-Control")
  let task=session.dataTask(with:request);lock.lock();self.task=task;lock.unlock()
  SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_request_created",code:operation == "challenge_request" ? "profile_challenge_created":"profile_renewal_created",route:"profile_renewal",operation:operation)
  SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_http_dispatch_started",code:operation == "challenge_request" ? "profile_challenge_dispatched":"profile_renewal_dispatched",route:"profile_renewal",operation:operation)
  SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_request_sent",code:operation == "challenge_request" ? "profile_challenge_task_resumed":"profile_renewal_task_resumed",route:"profile_renewal",operation:operation)
  task.resume()
 }
 func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){lock.lock();status=response.statusCode;failureOperation="redirect_rejected";lock.unlock();completionHandler(nil)}
 func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
  guard session === self.session,challenge.protectionSpace.host=="golf-dev.soulanova.com" else{lock.lock();failureOperation="tls_host_validation";lock.unlock();SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_rejected",code:"profile_host_rejected",route:"profile_renewal",operation:"tls_host_validation");completionHandler(.cancelAuthenticationChallenge,nil);return}
  if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust,let trust=challenge.protectionSpace.serverTrust{
   SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_challenge",code:"profile_server_trust",route:"profile_renewal",operation:"tls_server_trust")
   SecTrustSetPolicies(trust,SecPolicyCreateSSL(true,"golf-dev.soulanova.com" as CFString))
   var trustError:CFError?
   guard SecTrustEvaluateWithError(trust,&trustError),let leaf=(SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first else{
    lock.lock();failureOperation="tls_server_trust";if let trustError{transportFailure=SoulGolfProfileMigrationFailure.wrapping(trustError as Error,operation:"tls_server_trust")};lock.unlock()
    if let failure=transportFailure{SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_rejected",code:"profile_server_trust_rejected",route:"profile_renewal",operation:failure.operation,errorDomain:failure.errorDomain,errorCode:failure.errorCode)}
    completionHandler(.cancelAuthenticationChallenge,nil);return
   }
   let fingerprint=SoulGolfDirectCacheWatchV3.sha(SecCertificateCopyData(leaf) as Data);lock.lock();peerLeafSHA256=fingerprint;lock.unlock()
   SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_verified",code:"profile_server_trust_accepted",route:"profile_renewal",operation:"tls_server_trust")
   completionHandler(.useCredential,URLCredential(trust:trust));return
  }
  if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodClientCertificate{SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_tls_challenge",code:"profile_mtls_identity_offered",route:"profile_renewal",operation:"tls_client_identity");completionHandler(.useCredential,URLCredential(identity:identity,certificates:[certificate,enrollmentCA],persistence:.none));return}
  lock.lock();failureOperation="tls_authentication_challenge";lock.unlock();completionHandler(.cancelAuthenticationChallenge,nil)
 }
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive response:URLResponse,completionHandler:@escaping(URLSession.ResponseDisposition)->Void){
  guard session === self.session,let http=response as? HTTPURLResponse else{lock.lock();failureOperation="http_response_type";lock.unlock();completionHandler(.cancel);return}
  lock.lock();status=http.statusCode
  SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_http_response",code:taskOperation == "challenge_request" ? "profile_challenge_http_response":"profile_renewal_http_response",route:"profile_renewal",httpStatus:http.statusCode,operation:taskOperation)
  let control=http.value(forHTTPHeaderField:"Cache-Control")?.lowercased() ?? ""
  guard http.url==endpoint else{failureOperation="http_response_url";lock.unlock();completionHandler(.cancel);return}
  if http.statusCode != 200 {
   let noStore=control.contains("private")&&control.contains("no-store")&&control.contains("max-age=0")
   guard noStore,http.mimeType=="application/json",http.expectedContentLength<=2048 else{failureOperation="error_response_contract_rejected";lock.unlock();completionHandler(.cancel);return}
   failureOperation="http_status_rejected";responseAccepted=false;lock.unlock();SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_http_rejected",code:taskOperation == "challenge_request" ? "profile_challenge_status_rejected":"profile_renewal_status_rejected",route:"profile_renewal",httpStatus:http.statusCode,operation:"http_status_rejected");completionHandler(.allow);return
  }
  guard control.contains("private"),control.contains("no-store"),control.contains("max-age=0") else{failureOperation="http_cache_policy_rejected";lock.unlock();completionHandler(.cancel);return}
  responseAccepted=true;lock.unlock();completionHandler(.allow)
 }
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive data:Data){lock.lock();defer{lock.unlock()};guard session === self.session else{return};let limit=status==200 ? 65_536:2048;guard body.count+data.count<=limit else{failureOperation="response_body_limit";dataTask.cancel();return};body.append(data)}
 func urlSession(_ session:URLSession,task:URLSessionTask,didCompleteWithError error:Error?){
  lock.lock();guard session === self.session,let callback=completion else{lock.unlock();return};completion=nil
  let bytes=body,leaf=peerLeafSHA256,ok=error==nil&&responseAccepted&&status==200,operation=failureOperation ?? taskOperation,hasFailureOperation=failureOperation != nil,priorFailure=transportFailure,responseStatus=status
  body.removeAll(keepingCapacity:false);lock.unlock()
  if let priorFailure{callback(.failure(priorFailure));return}
  if operation=="http_status_rejected" && responseStatus>0{
   var serverCode:String?=nil
   if responseStatus==410,let object=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any],
      object["schemaVersion"] as? String=="soulgolf.gps.endpoint-profile-renewal.v1.error.v1",
      object["code"] as? String=="DEVICE_ENROLLMENT_REVOKED",
      object["providerRequests"] as? Int==0,object["paidRequestsAuthorized"] as? Int==0 { serverCode="DEVICE_ENROLLMENT_REVOKED" }
   callback(.failure(SoulGolfProfileMigrationFailure(operation:operation,errorDomain:"SoulGolfProfileMigration.HTTP",errorCode:responseStatus,httpStatus:responseStatus,serverCode:serverCode)));return
  }
  // A locally rejected 200 response (for example cache headers or body bounds)
  // is a client contract error, not an HTTP 200 failure. Preserve the actual
  // status separately while keeping the operation-specific native code.
  if responseStatus>0 && !responseAccepted && hasFailureOperation{callback(.failure(failure(operation,"SoulGolfProfileMigration.Response",1008,responseStatus)));return}
  if let error{let failure=SoulGolfProfileMigrationFailure.wrapping(error,operation:operation,httpStatus:responseStatus>0 ? responseStatus:nil);SoulGolfDirectCacheWatchV3Diagnostics.recordOwner(member:member,stage:"native_transport_failed",code:"profile_urlsession_transport_failed",route:"profile_renewal",httpStatus:responseStatus>0 ? responseStatus:nil,operation:failure.operation,errorDomain:failure.errorDomain,errorCode:failure.errorCode);callback(.failure(failure));return}
  guard ok else{callback(.failure(failure(operation,"SoulGolfProfileMigration",1004,responseStatus>0 ? responseStatus:nil)));return}
  guard let leaf else{callback(.failure(failure("server_leaf_unavailable","SoulGolfProfileMigration",1005)));return}
  callback(.success((bytes,leaf)))
 }
}
