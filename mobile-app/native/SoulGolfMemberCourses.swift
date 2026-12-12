import Foundation
import Security
import CryptoKit
#if canImport(UIKit)
import UIKit
#endif
// Separate real-course capability. Synthetic enrollment alone can never dispatch a course request.
final class SoulGolfMemberCourses:NSObject,URLSessionDataDelegate,@unchecked Sendable {
 enum Failure:Error{case unavailable,closed}
 enum ServerTrustMode: Equatable { case enrollmentCAOnly, enrollmentCAWithSignedLeafPin, systemPKIWithSignedLeafPin, developmentSystemPKI }
 static let stableDevelopmentOrigin = "https://golf-dev.soulanova.com"
 static let stableDevelopmentMTLSOrigin = "https://golf-dev.soulanova.com:8449"
 static let enrollmentCASignedLeafPin = "enrollment-ca-hostname-validated+signed-leaf-sha256"
 static let systemPKISignedLeafPin = "system-pki-hostname-validated+signed-leaf-sha256"
 static func effectiveOrigin(profile: [String: Any], completeCourse: Bool) -> URL? {
  let value = completeCourse ? stableDevelopmentOrigin : (profile["origin"] as? String ?? "")
  guard let url = URL(string: value), serverTrustMode(profile: profile, origin: url, completeCourse: completeCourse) != nil else { return nil }
  return url
 }
 // The mode is part of the CA-signed enrollment profile. Absence retains the
 // historical CA-only behavior; no origin, response header, or UI state can
 // opt a profile into system trust.
 static func serverTrustMode(profile: [String: Any], origin: URL, completeCourse: Bool = false) -> ServerTrustMode? {
  guard origin.scheme == "https", origin.user == nil, origin.password == nil,
        origin.query == nil, origin.fragment == nil,
        (origin.path.isEmpty || origin.path == "/") else { return nil }
  // Owner-field complete-course acquisition uses a source-controlled HTTPS
  // origin. The enrolled CA continues to verify the signed member/source
  // policy; TLS uses normal platform PKI and hostname validation. This avoids
  // requiring a profile rewrite merely to move from the retired CA-only
  // listener to the stable Development gateway. The fixed origin is never
  // accepted from a response, redirect, or member-supplied profile field.
  if completeCourse {
   let signedOrigin=URL(string:profile["origin"] as? String ?? "")
   guard profile["developmentProjectRef"] as? String == "rhkaerduobytsmezllpe",
         signedOrigin?.scheme == "https",signedOrigin?.host == "golf-dev.soulanova.com",
         signedOrigin?.user == nil,signedOrigin?.password == nil,
         signedOrigin?.query == nil,signedOrigin?.fragment == nil,
         signedOrigin?.path.isEmpty == true || signedOrigin?.path == "/",
         signedOrigin?.port == nil || signedOrigin?.port == 443,
         let pin=profile["serverCertificateSHA256"] as? String,
         pin.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,
         origin.absoluteString == stableDevelopmentOrigin,
         origin.host == "golf-dev.soulanova.com",
         origin.port == nil || origin.port == 443 else { return nil }
   return .developmentSystemPKI
  }
  guard let declared = profile["tlsTrust"] as? String else { return .enrollmentCAOnly }
  if declared == enrollmentCASignedLeafPin,
     origin.absoluteString == stableDevelopmentMTLSOrigin,
     origin.host == "golf-dev.soulanova.com", origin.port == 8449 {
   return .enrollmentCAWithSignedLeafPin
  }
  guard declared == systemPKISignedLeafPin,
        origin.absoluteString == stableDevelopmentOrigin,
        origin.host == "golf-dev.soulanova.com",
        origin.port == nil || origin.port == 443 else { return nil }
  return .systemPKIWithSignedLeafPin
 }
 private var completeCourse=false
 convenience init(completeCourse:Bool){self.init();self.completeCourse=completeCourse}
 private var policyService:String{completeCourse ? "com.soulanova.golf.complete-course-policy.v1":"com.soulanova.golf.course-policies.v1"}
 private var reviewFilename:String{completeCourse ? "complete-course-review.json":"SoulGolf-course-selection-review.json"}
 private let lock=NSRecursiveLock()
 private var base:[String:Any]?,policy:[String:Any]?,identity:SecIdentity?,anchor:SecCertificate?
 private var policyHash="",ticket="",statusUntil=0.0,mode="",bytes=Data(),envelope:[String:Any]?
 private var session:URLSession?,task:URLSessionDataTask?,completion:((Result<[String:Any],Error>)->Void)?
 private var peer=false,client=false,attempted=Set<String>(),sentAt=0.0,sentUptime=0.0
 private var peerLeafDER:Data?
 private var observers:[NSObjectProtocol]=[]
 private var foreground=false
 private var eventPolicyHash="",eventRows=[[String:Any]]()
 private var requestToken=""
 private var deviceCacheAcquisition:[String:Any]?
 private var now:Double{Date().timeIntervalSince1970*1000}
 private func hash(_ data:Data)->String{SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()}
 override init(){super.init()
  #if canImport(UIKit)
  observers.append(NotificationCenter.default.addObserver(forName:UIApplication.didEnterBackgroundNotification,object:nil,queue:nil){[weak self] _ in self?.clear(reason:"native-background")})
  observers.append(NotificationCenter.default.addObserver(forName:UIApplication.willResignActiveNotification,object:nil,queue:nil){[weak self] _ in self?.visibility(false)})
  observers.append(NotificationCenter.default.addObserver(forName:UIApplication.didBecomeActiveNotification,object:nil,queue:nil){[weak self] _ in self?.visibility(true)})
  DispatchQueue.main.async{[weak self] in self?.visibility(UIApplication.shared.applicationState == .active)}
  #endif
 }
 deinit{for o in observers{NotificationCenter.default.removeObserver(o)};task?.cancel();session?.invalidateAndCancel()}
 private func visibility(_ active:Bool){lock.lock();defer{lock.unlock()};foreground=active;if !active{guard let life=policy?["lifecycle"] as? [String:Any],life["temporaryInactive"] as? String=="hide-within-existing-lease",statusUntil>now else{clear();return};let finish=completion;completion=nil;task?.cancel();task=nil;session?.invalidateAndCancel();session=nil;bytes.removeAll(keepingCapacity:false);envelope=nil;peer=false;client=false;finish?(.failure(Failure.closed))}}
 private func stored(_ service:String)throws->[String:Any]{var found:CFTypeRef?;let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"rhkaerduobytsmezllpe",kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly,kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne];guard SecItemCopyMatching(q as CFDictionary,&found)==errSecSuccess,let data=found as? Data,data.count<=65536,let o=try JSONSerialization.jsonObject(with:data) as? [String:Any] else{throw Failure.unavailable};return o}
 private func loadBase(member:String)throws->[String:Any]{
  var p=try stored("com.soulanova.golf.gps.native-review.v1");guard p["schemaVersion"] as? String=="soulgolf.gps.enrollment.v2",p["memberScope"] as? String==member,p["developmentProjectRef"] as? String=="rhkaerduobytsmezllpe",let end=p["enrollmentExpiresAt"] as? Double,end>now,let text=p["caDERBase64"] as? String,let data=Data(base64Encoded:text),let ca=SecCertificateCreateWithData(nil,data as CFData),let signed=p["signedProfile"] as? [String:Any],let payload=signed["payloadBase64"] as? String,let raw=Data(base64Encoded:payload) else{throw Failure.unavailable};for k in ["sessionAuthorization","signedProfile","signedSession"]{p.removeValue(forKey:k)};try SoulGolfGPSV2.signed(signed,expected:p,ca:ca,limit:16384);p["protectedProfileSHA256"]=hash(raw)
  let url:URL
  if completeCourse {
   #if DEBUG || SOULGOLF_OWNER_FIELD_TEST
   // This path is intentionally unavailable in ordinary/Production builds.
   // All signed profile, enrollment, member and Secure Enclave checks above
   // remain mandatory; only the Development transport origin is selected here.
   guard let selected=Self.effectiveOrigin(profile:p,completeCourse:true) else{throw Failure.unavailable};url=selected
   #else
   throw Failure.unavailable
   #endif
  } else { guard let selected=Self.effectiveOrigin(profile:p,completeCourse:false) else{throw Failure.unavailable};url=selected }
  if !completeCourse {
   guard let leafPin=p["serverCertificateSHA256"] as? String,
         leafPin.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{throw Failure.unavailable}
  }
  p["origin"]=url.absoluteString
  var found:CFTypeRef?;let q:[String:Any]=[kSecClass as String:kSecClassIdentity,kSecAttrLabel as String:"com.soulanova.golf.gps.client-identity.v1",kSecReturnRef as String:true,kSecMatchLimit as String:kSecMatchLimitAll];guard SecItemCopyMatching(q as CFDictionary,&found)==errSecSuccess,let values=found as? [SecIdentity],values.count<=32 else{throw Failure.unavailable}
  for id in values{var cert:SecCertificate?,key:SecKey?;if SecIdentityCopyCertificate(id,&cert)==errSecSuccess,let cert,hash(SecCertificateCopyData(cert) as Data)==p["clientCertificateSHA256"] as? String,SecIdentityCopyPrivateKey(id,&key)==errSecSuccess,let key,let a=SecKeyCopyAttributes(key) as? [String:Any],a[kSecAttrTokenID as String] as? String==kSecAttrTokenIDSecureEnclave as String{identity=id;anchor=ca;base=p;return p}}
  throw Failure.unavailable
 }
 private func verifiedPolicies(_ packet:[String:Any],base p:[String:Any])throws->[[String:Any]]{guard let ca=anchor else{throw Failure.unavailable};if completeCourse{return[try SoulGolfCompleteCoursePolicy.verify(packet,base:p,ca:ca,now:now,expectedNativeCommit:Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeIntegrationCommit") as? String)]};return try Self.verifyCoursePolicies(packet,base:p,ca:ca,now:now)}
 static func verifyCoursePolicies(_ packet:[String:Any],base p:[String:Any],ca:SecCertificate,now:Double)throws->[[String:Any]]{
  let hash:(Data)->String={SHA256.hash(data:$0).map{String(format:"%02x",$0)}.joined()}
  guard packet["schemaVersion"] as? String=="soulgolf.gps.course-selection-review.v1",SoulGolfGPSV2.same(packet["enrollmentId"],p["enrollmentId"]),SoulGolfGPSV2.same(packet["clientCertificateSHA256"],p["clientCertificateSHA256"]),let reviews=packet["reviews"] as? [[String:Any]],reviews.count==2 else{throw Failure.unavailable};var out:[[String:Any]]=[]
  for review in reviews {guard var r=review["policy"] as? [String:Any],let c=review["capability"] as? [String:Any],let signed=review["signedPolicy"] as? [String:Any],let encoded=signed["payloadBase64"] as? String,let data=Data(base64Encoded:encoded) else{throw Failure.unavailable};try SoulGolfGPSV2.signed(signed,expected:r,ca:ca,limit:32768);try SoulGolfGPSV2.signed(review["signedCapability"],expected:c,ca:ca,limit:16384);let h=hash(data)
   guard r["schemaVersion"] as? String=="soulgolf.gps.real-course-policy.v1",r["sourceClass"] as? String=="STRACKA_INTERNAL",let id=r["publicId"] as? String,SoulGolfCourseGeometry.regions[id] != nil,r["endpoint"] as? String=="/courses/getCourseGroupGPS",r["maximumRequests"] as? Int==1,r["maximumCredits"] as? Int==3,let b=r["binding"] as? [String:Any],SoulGolfGPSV2.same(b["memberScope"],p["memberScope"]),SoulGolfGPSV2.same(b["installationScope"],p["installationScope"]),SoulGolfGPSV2.same(r["enrollmentId"],p["enrollmentId"]),SoulGolfGPSV2.same(r["clientCertificateSHA256"],p["clientCertificateSHA256"]),SoulGolfGPSV2.same(r["stableProfileSHA256"],p["protectedProfileSHA256"]),let approved=r["approvedAt"] as? Double,approved<=now,let end=r["expiresAt"] as? Double,end>now,end-approved<=1800000,let until=r["displayUntil"] as? Double,until>now,["licenseUntil","hostUntil","enrollmentExpiresAt"].allSatisfy({(r[$0] as? Double ?? 0)>=until}),until<=end,
    c["schemaVersion"] as? String=="soulgolf.gps.real-source-capability.v1",c["allowedSourceClass"] as? String=="STRACKA_INTERNAL",SoulGolfGPSV2.same(c["enrollmentId"],p["enrollmentId"]),SoulGolfGPSV2.same(c["clientCertificateSHA256"],p["clientCertificateSHA256"]),SoulGolfGPSV2.same(c["stableProfileSHA256"],p["protectedProfileSHA256"]),SoulGolfGPSV2.same(c["memberScope"],p["memberScope"]),SoulGolfGPSV2.same(c["installationScope"],p["installationScope"]),c["publicId"] as? String==id,c["coursePolicySHA256"] as? String==h,SoulGolfGPSV2.same(c["expiresAt"],r["expiresAt"]) else{throw Failure.unavailable}
   guard let price=r["pricing"] as? [String:Any],let credits=price["accountPriceCredits"] as? Int,(1...3).contains(credits),price["priceSource"] as? String=="owner-current-account-specific-confirmation",let confirmed=price["confirmedAt"] as? Double,confirmed<=now,now-confirmed<=1800000,let approval=r["ownerSpendingApproval"] as? [String:Any],approval["approved"] as? Bool==true,approval["maximumCombinedCredits"] as? Int==6,approval["maximumCourses"] as? Int==2,r["serverPersistence"] as? Bool==false,r["devicePersistence"] as? Bool==false,r["noAITransfer"] as? Bool==true,let cap=r["capabilities"] as? [String:Any],cap["unfilledSourceChains"] as? Bool==true,["polygonFill","greenTargets","frontCenterBackYardages","liveDistances","imagery","watchTransfer"].allSatisfy({cap[$0] as? Bool==false}),let coordinate=r["coordinateReview"] as? [String:Any],SoulGolfGPSV2.same(coordinate["bounds"],SoulGolfCourseGeometry.regions[id]),coordinate["fieldOrder"] as? String=="named-latitude-longitude",coordinate["crs"] as? String=="provider-geographic-unconfirmed" else{throw Failure.unavailable};guard r["sessionId"] as? String==(r["batchId"] as? String ?? "")+"-"+id,SoulGolfGPSV2.same(b["grantScope"],r["sessionId"]),let evidence=approval["evidenceRef"] as? String,!evidence.isEmpty,evidence.count<=150,r["courseReviewEvidence"] as? String==id+"-UNIQUE-DECLARED-18-SOURCE-OUTLINES-V1",let identityReview=r["identityReview"] as? [String:Any],identityReview["regionCode"] as? String=="NY",identityReview["countryCode"] as? String=="US",identityReview["displayName"] as? String==(id=="2FYFPX7Z" ? "Otterkill Golf & Country Club":"Stony Ford Golf Course"),coordinate["boundsEvidenceRef"] as? String==(id=="2FYFPX7Z" ? "OSM-WAY-296970960-V7-COARSE-REGION-20261118":"OSM-WAY-382389545-V5-COARSE-REGION-20261118") else{throw Failure.unavailable};guard let association=r["association"] as? [String:Any],association["schemaVersion"] as? String=="soulgolf.course-runtime-association.v1",association["algorithmSourceSHA256"] as? String=="48c5243c25bcf2634bed7307163150f8727b5baa40add99e1a4618adfacaa4f4",association["layoutRule"] as? String=="unique-valid-declared-18-quarantine-nonselected-v1",SoulGolfGPSV2.same(association["expectedHoleNumbers"],Array(1...18)),let life=r["lifecycle"] as? [String:Any],life["temporaryInactive"] as? String=="hide-within-existing-lease",life["background"] as? String=="clear",life["expiry"] as? String=="original-deadline",r["licenseEvidenceRef"] as? String=="RYAN-PRIVATE-INTERNAL-MAPS-20261112-NO-SERVER-CACHE-20261113",SoulGolfGPSV2.same(r["enrollmentExpiresAt"],p["enrollmentExpiresAt"]),let issued=c["issuedAt"] as? Double,issued>=approved,issued<=now else{throw Failure.unavailable};r["nativePolicySHA256"]=h;out.append(r)
  }
  guard Set(out.compactMap{$0["publicId"] as? String})==Set(["2FYFPX7Z","2XS4FGGP"]),["batchId","enrollmentId","stableProfileSHA256","clientCertificateSHA256"].allSatisfy({SoulGolfGPSV2.same(out[0][$0],out[1][$0])}) else{throw Failure.unavailable};return out
 }
 // Both policies must already pass signatures/device/member/source/expiry validation.
 // A genuinely newer approval can replace a still-valid cached one; no attempt history is reset.
 static func permittedReplacement(_ candidate:[String:Any],cached:[String:Any])->Bool{
  if SoulGolfGPSV2.same(candidate["nativePolicySHA256"],cached["nativePolicySHA256"]){return true}
  guard let newer=candidate["approvedAt"] as? Double,let older=cached["approvedAt"] as? Double,newer>older,!SoulGolfGPSV2.same(candidate["sessionId"],cached["sessionId"]),let a=candidate["ownerSpendingApproval"] as? [String:Any],let b=cached["ownerSpendingApproval"] as? [String:Any],!SoulGolfGPSV2.same(a["evidenceRef"],b["evidenceRef"]),let cb=candidate["binding"] as? [String:Any],let ob=cached["binding"] as? [String:Any],SoulGolfGPSV2.same(cb["memberScope"],ob["memberScope"]),SoulGolfGPSV2.same(cb["installationScope"],ob["installationScope"]),SoulGolfGPSV2.same(candidate["publicId"],cached["publicId"]) else{return false};return true
 }
 private func boundedFile(_ url:URL)throws->Data{guard let stream=InputStream(url:url) else{throw Failure.unavailable};stream.open();defer{stream.close()};var out=Data(),chunk=[UInt8](repeating:0,count:4096);while true{let n=stream.read(&chunk,maxLength:chunk.count);if n==0{return out};guard n>0,out.count+n<=65536 else{throw Failure.unavailable};out.append(contentsOf:chunk.prefix(n))}}
 #if canImport(UIKit)
 // At most two independent signed metadata imports; no licensed course data is persisted here.
 private func completePolicies(base p:[String:Any],directory:URL,finish:@escaping(Result<[[String:Any]],Error>)->Void){
  DispatchQueue.main.async{[weak self] in guard let self,UIApplication.shared.applicationState == .active else{finish(.failure(Failure.closed));return}
   do{let values=try SoulGolfCompleteCoursePolicy.isolatedPolicies{publicId in
     let service=self.policyService+"."+publicId
     let cached=(try? self.stored(service)).flatMap{try? self.verifiedPolicies($0,base:p)}?.first
     let legacy=(try? self.stored(self.policyService)).flatMap{try? self.verifiedPolicies($0,base:p)}?.first
     let previous=cached ?? (legacy?["publicId"] as? String==publicId ? legacy:nil)
     let specific=directory.appendingPathComponent("complete-course-review-"+publicId+".json"),fallback=directory.appendingPathComponent(self.reviewFilename)
     let url=FileManager.default.fileExists(atPath:specific.path) ? specific:fallback
     if !FileManager.default.fileExists(atPath:url.path){return previous}
     let attributes=try FileManager.default.attributesOfItem(atPath:url.path)
     guard attributes[.type] as? FileAttributeType == .typeRegular,(attributes[.size] as? Int ?? 65537)<=65536 else{throw Failure.closed}
     let data=try self.boundedFile(url)
     guard let packet=try JSONSerialization.jsonObject(with:data) as? [String:Any],let policy=packet["policy"] as? [String:Any] else{throw Failure.closed}
     if url==fallback && policy["publicId"] as? String != publicId{return previous}
     guard policy["publicId"] as? String==publicId,let candidate=try self.verifiedPolicies(packet,base:p).first,candidate["publicId"] as? String==publicId else{throw Failure.closed}
     if let previous,!Self.permittedReplacement(candidate,cached:previous){throw Failure.closed}
     let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"rhkaerduobytsmezllpe"]
     let attrs:[String:Any]=[kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
     let result=SecItemUpdate(query as CFDictionary,attrs as CFDictionary)
     if result==errSecItemNotFound{var add=query;attrs.forEach{add[$0]=$1};guard SecItemAdd(add as CFDictionary,nil)==errSecSuccess else{throw Failure.closed}}else if result != errSecSuccess{throw Failure.closed}
     try FileManager.default.removeItem(at:url);return candidate
    }
    finish(.success(values))
   }catch{finish(.failure(error))}
  }
 }
 private func policies(member:String,finish:@escaping(Result<[[String:Any]],Error>)->Void){
  do{let p=try loadBase(member:member);if completeCourse{guard let dir=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first else{throw Failure.unavailable};completePolicies(base:p,directory:dir,finish:finish);return};let saved=(try? stored(policyService)).flatMap{try? verifiedPolicies($0,base:p)}
   if !completeCourse,let saved{finish(.success(saved));return}
   guard let dir=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first else{throw Failure.unavailable};let url=dir.appendingPathComponent(reviewFilename);if !FileManager.default.fileExists(atPath:url.path),let saved{finish(.success(saved));return};let attr=try FileManager.default.attributesOfItem(atPath:url.path);guard (attr[.size] as? Int ?? 65537)<=65536 else{throw Failure.unavailable};let data=try boundedFile(url),packet=try JSONSerialization.jsonObject(with:data) as? [String:Any];guard let packet,let created=packet["createdAt"] as? Double,let importBy=packet["importBy"] as? Double,created<=now,importBy>now,importBy-created<=1800000 else{throw Failure.unavailable};let values=try verifiedPolicies(packet,base:p)
   if completeCourse,let previous=saved?.first,let candidate=values.first,!Self.permittedReplacement(candidate,cached:previous){throw Failure.closed}
   // Owner-authorized signed capabilities are imported behind the normal course selection.
   // This never issues a capability or starts a download; all signature/member/device/price gates above remain.
   DispatchQueue.main.async{[weak self] in guard let self,UIApplication.shared.applicationState == .active else{finish(.failure(Failure.closed));return};do{
    guard self.now<importBy else{throw Failure.closed}
    let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:self.policyService,kSecAttrAccount as String:"rhkaerduobytsmezllpe"]
    let attrs:[String:Any]=[kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
    let found=SecItemUpdate(q as CFDictionary,attrs as CFDictionary)
    if found==errSecItemNotFound{var add=q;attrs.forEach{add[$0]=$1};guard SecItemAdd(add as CFDictionary,nil)==errSecSuccess else{throw Failure.closed}}else if found != errSecSuccess{throw Failure.closed}
    if self.completeCourse{try FileManager.default.removeItem(at:url)}
    finish(.success(values))
   }catch{finish(.failure(error))}}

  }catch{finish(.failure(error))}
 }
 #endif
 private var discovered=Set<String>()
 private func readyPolicies(member:String,finish:@escaping(Result<[[String:Any]],Error>)->Void){
  #if (DEBUG || SOULGOLF_OWNER_FIELD_TEST) && canImport(UIKit)
  policies(member:member,finish:finish)
  #else
  finish(.failure(Failure.closed))
  #endif
 }
 func discover(member:String,token:String,query:[String:Any],finish:@escaping(Result<[String:Any],Error>)->Void){
  if completeCourse{finish(.failure(Failure.closed));return}
  readyPolicies(member:member){[weak self] result in guard let self else{return};switch result{case .failure(let error):finish(.failure(error));case .success(let values):self.lock.lock();defer{self.lock.unlock()};self.policy=values[0];self.policyHash=values[0]["nativePolicySHA256"] as! String;self.start(mode:"discovery",token:token,body:query,finish:finish)}}
 }
 func prepare(member:String,token:String,course:[String:Any],finish:@escaping(Result<[String:Any],Error>)->Void){
  readyPolicies(member:member){[weak self] result in guard let self else{return};switch result{case .failure:finish(.success(["ready":false,"reason":"Course-map authorization could not be verified. No course request was made by this check."]));case .success(let values):
   self.lock.lock();defer{self.lock.unlock()};guard let p=values.first(where:{candidate in if self.completeCourse{return SoulGolfCompleteCoursePolicy.matches(course,policy:candidate)};guard let id=course["providerId"] as? String else{return false};return self.discovered.contains(id)&&candidate["publicId"] as? String==id}),let id=p["publicId"] as? String,let h=p["nativePolicySHA256"] as? String else{finish(.success(["ready":false,"reason":"This search result has no matching verified course-map authorization."]));return};guard !self.attempted.contains(h) else{finish(.success(["ready":false,"requestUsed":true,"reason":"This course request was already attempted. It will not be downloaded again. The previous display outcome requires review."]));return};self.policy=p;self.policyHash=h;self.ticket=h
   self.start(mode:"status",token:token,body:["publicId":id,"coursePolicySHA256":h]){result in switch result{case .failure(let e):finish(.failure(e));case .success(let status):guard status["deliveryReady"] as? Bool==true else{finish(.success(["ready":false,"requestUsed":true,"reason":"The server reports that this course allowance is already used. No additional download was made."]));return};let identity=p["identityReview"] as? [String:Any];finish(.success(["ready":true,"ticket":h,"publicId":id,"courseName":identity?["displayName"] ?? "Reviewed course","policySHA256":h]))}}
  }}
 }
 func receive(member:String,token:String,ticket:String,finish:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock();defer{lock.unlock()};guard let p=policy,let b=p["binding"] as? [String:Any],b["memberScope"] as? String==member,ticket==self.ticket,!attempted.contains(ticket),statusUntil>now,let id=p["publicId"] as? String else{finish(.failure(Failure.closed));return};attempted.insert(ticket)
  // Session 5's mobile contract derives policy and Hole 1 from the protected
  // server review. The app sends only the exact mobile request shape.
  start(mode:"course",token:token,body:["publicId":id,"requestId":"owner-course-"+UUID().uuidString],finish:finish)
 }
 func status(member:String,token:String,ticket:String,finish:@escaping(Result<[String:Any],Error>)->Void){lock.lock();defer{lock.unlock()};guard let p=policy,(p["binding"] as? [String:Any])?["memberScope"] as? String==member,ticket==self.ticket else{finish(.failure(Failure.closed));return};start(mode:"status",token:token,body:["publicId":p["publicId"]!,"coursePolicySHA256":policyHash],finish:finish)}
 private func start(mode:String,token:String,body:[String:Any],finish:@escaping(Result<[String:Any],Error>)->Void){
  #if (DEBUG || SOULGOLF_OWNER_FIELD_TEST) && canImport(UIKit)
  guard foreground,completion==nil,let p=policy,let until=p["displayUntil"] as? Double,until>now,let origin=base?["origin"] as? String,let data=try? JSONSerialization.data(withJSONObject:body),data.count<=2048,!token.isEmpty,token.utf8.count<=16384,!token.contains("\r"),!token.contains("\n"),let url=URL(string:origin.trimmingCharacters(in:CharacterSet(charactersIn:"/"))+(completeCourse ? (mode=="status" ? "/session5/course-detail-status":"/course-once"):(mode=="discovery" ? "/session5/course-discovery":mode=="status" ? "/session5/course-enrollment-status":"/session5/course-gps-once"))) else{finish(.failure(Failure.closed));return}
  self.mode=mode;requestToken=token;completion=finish;peer=false;client=false;peerLeafDER=nil;deviceCacheAcquisition=nil;bytes.removeAll();envelope=nil;sentAt=now;sentUptime=ProcessInfo.processInfo.systemUptime
  let config=URLSessionConfiguration.ephemeral;config.urlCache=nil;config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData;config.httpCookieStorage=nil;config.httpShouldSetCookies=false;config.urlCredentialStorage=nil;config.timeoutIntervalForRequest=min(30,(until-now)/1000);config.timeoutIntervalForResource=config.timeoutIntervalForRequest
  var request=URLRequest(url:url);request.httpMethod="POST";request.httpBody=data;request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization");request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("no-store",forHTTPHeaderField:"Cache-Control");let s=URLSession(configuration:config,delegate:self,delegateQueue:nil);session=s;task=s.dataTask(with:request);task?.resume()
  #else
  finish(.failure(Failure.closed))
  #endif
 }
 func recordDiagnostic(member:String,ticket:String,summary:[String:Any])throws{
  #if DEBUG && canImport(UIKit)
  lock.lock();defer{lock.unlock()}
  guard completeCourse,let p=policy,ticket==self.ticket,policyHash==ticket,(p["binding"] as? [String:Any])?["memberScope"] as? String==member,foreground,statusUntil>now,(p["displayUntil"] as? Double ?? 0)>now,let directory=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first else{throw Failure.closed}
  let counts=try SoulGolfCompleteCoursePolicy.diagnostic(summary)
  let receipt:[String:Any]=["schemaVersion":"soulgolf.complete-course-diagnostic.v2","recordedAt":now,"publicId":p["publicId"] as? String ?? "","nativeIntegrationCommit":Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeIntegrationCommit") as? String ?? "","counts":counts,"rawPayloadStored":false]
  guard policyHash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{throw Failure.closed}
  var file=directory.appendingPathComponent("complete-course-diagnostic-"+policyHash+".json")
  guard !FileManager.default.fileExists(atPath:file.path) else{throw Failure.closed}
  try JSONSerialization.data(withJSONObject:receipt).write(to:file,options:[.atomic,.completeFileProtection])
  var resources=URLResourceValues();resources.isExcludedFromBackup=true;try file.setResourceValues(resources)
  #else
  throw Failure.closed
  #endif
 }
 func recordEvent(member:String,ticket:String,event:[String:Any])throws{
  #if DEBUG && canImport(UIKit)
  lock.lock();defer{lock.unlock()}
  guard completeCourse,let p=policy,ticket==self.ticket,policyHash==ticket,(p["binding"] as? [String:Any])?["memberScope"] as? String==member,policyHash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil,let directory=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first else{throw Failure.closed}
  let row=try SoulGolfCompleteCoursePolicy.event(event,at:now)
  if eventPolicyHash != policyHash{eventPolicyHash=policyHash;eventRows=[]}
  eventRows.append(row);if eventRows.count>128{eventRows.removeFirst(eventRows.count-128)}
  let receipt:[String:Any]=["schemaVersion":"soulgolf.complete-course-events.v1","nativeIntegrationCommit":Bundle.main.object(forInfoDictionaryKey:"SoulGolfNativeIntegrationCommit") as? String ?? "","events":eventRows,"rawPayloadStored":false]
  let data=try JSONSerialization.data(withJSONObject:receipt);guard data.count<=32768 else{throw Failure.closed}
  var file=directory.appendingPathComponent("complete-course-events-"+policyHash+".json");try data.write(to:file,options:[.atomic,.completeFileProtection]);try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
  var resources=URLResourceValues();resources.isExcludedFromBackup=true;try file.setResourceValues(resources)
  #else
  throw Failure.closed
  #endif
 }
 func clear(reason:String="native-clear"){lock.lock();defer{lock.unlock()};if let member=(policy?["binding"] as? [String:Any])?["memberScope"] as? String{try? recordEvent(member:member,ticket:ticket,event:["stage":"clear","reason":reason])};let finish=completion;completion=nil;task?.cancel();task=nil;session?.invalidateAndCancel();session=nil;bytes.removeAll(keepingCapacity:false);envelope=nil;policy=nil;policyHash="";ticket="";statusUntil=0;requestToken="";peer=false;client=false;peerLeafDER=nil;deviceCacheAcquisition=nil;finish?(.failure(Failure.closed))}
 func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){completionHandler(nil)}
 func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
  lock.lock();defer{lock.unlock()};guard session===self.session,let p=base,let url=URL(string:p["origin"] as? String ?? ""),challenge.protectionSpace.host==url.host else{completionHandler(.cancelAuthenticationChallenge,nil);return}
  if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust,let trust=challenge.protectionSpace.serverTrust,
    let mode=Self.serverTrustMode(profile:p,origin:url,completeCourse:completeCourse) {
   SecTrustSetPolicies(trust,SecPolicyCreateSSL(true,url.host! as CFString))
   if mode == .enrollmentCAOnly || mode == .enrollmentCAWithSignedLeafPin {
    guard let anchor,SecTrustSetAnchorCertificates(trust,[anchor] as CFArray)==errSecSuccess,
          SecTrustSetAnchorCertificatesOnly(trust,true)==errSecSuccess else{completionHandler(.cancelAuthenticationChallenge,nil);return}
   }
   // System-PKI modes use normal platform chain and hostname validation. The
   // legacy migrated-profile mode additionally checks its signed leaf pin;
   // complete-course uses the source-controlled exact Development hostname.
   guard SecTrustEvaluateWithError(trust,nil) else{completionHandler(.cancelAuthenticationChallenge,nil);return}
   if mode == .systemPKIWithSignedLeafPin || mode == .developmentSystemPKI {
    guard let cert=(SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first,
          hash(SecCertificateCopyData(cert) as Data)==p["serverCertificateSHA256"] as? String else{completionHandler(.cancelAuthenticationChallenge,nil);return}
    if mode == .developmentSystemPKI { peerLeafDER = SecCertificateCopyData(cert) as Data }
   }
   peer=true;completionHandler(.useCredential,URLCredential(trust:trust));return
  }
  if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodClientCertificate,let identity{client=true;completionHandler(.useCredential,URLCredential(identity:identity,certificates:nil,persistence:.none));return};completionHandler(.cancelAuthenticationChallenge,nil)
 }
 private func clockCurrent()->Bool{now>=sentAt&&abs((now-sentAt)-(ProcessInfo.processInfo.systemUptime-sentUptime)*1000)<=2000}
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive response:URLResponse,completionHandler:@escaping(URLSession.ResponseDisposition)->Void){
  lock.lock();defer{lock.unlock()};guard session===self.session,foreground,clockCurrent(),peer,client,let http=response as? HTTPURLResponse,http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=(mode=="course" ? 8388608:32768),http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().split(separator:",").map({$0.trimmingCharacters(in:.whitespaces)}).contains("no-store")==true else{completionHandler(.cancel);clear(reason:"native-response-rejected");return}
  if mode=="course"&&completeCourse {
   deviceCacheAcquisition=nil
   guard let text=http.value(forHTTPHeaderField:"X-SoulGolf-Device-Cache-Acquisition"),text.count<=65536,
         let data=Data(base64Encoded:text),data.count<=49152,
         let object=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
         Set(object.keys)==Set(["algorithm","signerCertificateChainDERBase64","payloadBase64","signatureBase64"]),
         let signed=try? JSONDecoder().decode(SoulGolfDeviceCourseCache.Signed.self,from:data),
         let pin=base?["serverCertificateSHA256"] as? String,
         (try? SoulGolfDeviceCourseCache.verifyTLSLeafAcquisition(signed,host:"golf-dev.soulanova.com",expectedLeafSHA256:pin,expectedPeerLeafDER:peerLeafDER,now:Int64(now))) != nil else{completionHandler(.cancel);clear(reason:"native-acquisition-receipt-rejected");return}
   deviceCacheAcquisition=object
   guard let text=http.value(forHTTPHeaderField:"X-SoulGolf-Complete-Course-Envelope"),text.count<=8192,let data=Data(base64Encoded:text),data.count<=6144,let e=try? JSONSerialization.jsonObject(with:data) as? [String:Any],let p=policy,SoulGolfCompleteCoursePolicy.envelope(e,policy:p,policyHash:policyHash,now:now,sentAt:sentAt) else{completionHandler(.cancel);clear(reason:"native-response-rejected");return};envelope=e}else if mode=="course" {guard let text=http.value(forHTTPHeaderField:"X-SoulGolf-Course-Envelope"),text.count<=8192,let data=Data(base64Encoded:text),data.count<=6144,let e=try? JSONSerialization.jsonObject(with:data) as? [String:Any],let p=policy,e["schemaVersion"] as? String=="soulgolf.gps-course-delivery.v2",e["selection"]==nil,e["sourceClass"] as? String=="STRACKA_INTERNAL",SoulGolfGPSV2.same(e["publicId"],p["publicId"]),e["endpoint"] as? String=="/courses/getCourseGroupGPS",e["coursePolicySHA256"] as? String==policyHash,SoulGolfGPSV2.same(e["binding"],p["binding"]),e["initialHoleNumber"] as? Int==1,e["contractCommit"] as? String=="19ffb90f05d983eac16194dc87e494bcfdfe38ce",e["parserCommit"] as? String=="cbe43755dbffd68a60da860b4db34f17d78e4e88",e["devicePersistence"] as? Bool==false,e["serverPersistence"] as? Bool==false,let fetched=e["fetchedAt"] as? Double,fetched>=sentAt-5000,fetched>=(p["approvedAt"] as? Double ?? now),fetched<=now,let end=e["displayUntil"] as? Double,end>now,end<=(p["displayUntil"] as? Double ?? 0) else{completionHandler(.cancel);clear(reason:"native-response-rejected");return};envelope=e};completionHandler(.allow)
 }
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive data:Data){lock.lock();defer{lock.unlock()};let limit=mode=="course" ? 8388608:32768;guard session===self.session,foreground,clockCurrent(),data.count<=limit,bytes.count<=limit-data.count else{clear(reason:"native-response-rejected");return};bytes.append(data)}
 func urlSession(_ session:URLSession,task:URLSessionTask,didCompleteWithError error:Error?){
  lock.lock();defer{lock.unlock()};guard session===self.session,let finish=completion else{return}
  do{guard error==nil,foreground,clockCurrent(),peer,client,let p=policy else{throw Failure.closed};var result:[String:Any]
   if mode=="course"{
    guard let e=envelope,let end=e["displayUntil"] as? Double,end>now else{throw Failure.closed};let payload=bytes,token=requestToken,expectedHash=policyHash,cacheReceipt=deviceCacheAcquisition;deviceCacheAcquisition=nil
    completion=nil;bytes.removeAll(keepingCapacity:false);envelope=nil;self.task=nil;session.finishTasksAndInvalidate();self.session=nil
    // Recheck metadata authorization after transfer without fetching the course again.
    start(mode:"status",token:token,body:["publicId":p["publicId"]!,"coursePolicySHA256":expectedHash]){[weak self] status in
     guard let self else{return};do{_ = try status.get();guard self.policyHash==expectedHash,self.foreground,self.statusUntil>self.now else{throw Failure.closed};var resolved=self.completeCourse ? try SoulGolfCompleteCoursePolicy.frame(body:payload,policy:p,envelope:e,statusUntil:self.statusUntil):try SoulGolfCourseGeometry.resolve(body:payload,policy:p,envelope:e,now:self.now,statusUntil:self.statusUntil);resolved["envelope"]=e;resolved["peerVerified"]=true;resolved["identityVerified"]=true;resolved["statusUntil"]=self.statusUntil;resolved["temporaryInactiveAllowed"]=true;if let cacheReceipt{resolved["deviceCacheAcquisition"]=cacheReceipt};finish(.success(resolved))}catch{if let member=(p["binding"] as? [String:Any])?["memberScope"] as? String{try? self.recordEvent(member:member,ticket:expectedHash,event:["stage":"clear","reason":"native-frame-rejected"])};finish(.failure(error))}
    };return
   }
   else{guard let o=try JSONSerialization.jsonObject(with:bytes) as? [String:Any] else{throw Failure.closed}
    if mode=="discovery" {guard o["schemaVersion"] as? String=="soulgolf.course-discovery.v1",o["credits"] as? Int==0,o["identitySource"] as? String=="STRACKA-free-discovery",let rows=o["courses"] as? [[String:Any]],rows.count<=10 else{throw Failure.closed};discovered=Set(rows.compactMap{$0["publicId"] as? String});result=o}
    else{guard o["schemaVersion"] as? String==(completeCourse ? "soulgolf.complete-course-enrollment-status.v1":"soulgolf.gps.course-enrollment-status.v1"),o["active"] as? Bool==true,SoulGolfGPSV2.same(o["publicId"],p["publicId"]),o["coursePolicySHA256"] as? String==policyHash,SoulGolfGPSV2.same(o["binding"],p["binding"]),SoulGolfGPSV2.same(o["enrollmentId"],p["enrollmentId"]),SoulGolfGPSV2.same(o["sessionId"],p["sessionId"]),SoulGolfGPSV2.same(o["clientCertificateSHA256"],p["clientCertificateSHA256"]),let checked=o["checkedAt"] as? Double,checked>=sentAt-5000,checked<=now,let until=o["validUntil"] as? Double,until>now,until<=checked+30000,until<=(p["displayUntil"] as? Double ?? 0) else{throw Failure.closed};statusUntil=until;result=["active":true,"deliveryReady":o["deliveryReady"] as? Bool ?? false,"publicId":p["publicId"]!,"policySHA256":policyHash,"validUntil":until]}
   }
   completion=nil;bytes.removeAll(keepingCapacity:false);envelope=nil;self.task=nil;session.finishTasksAndInvalidate();self.session=nil;requestToken="";finish(.success(result))
  }catch{clear(reason:mode=="status" ? "native-status-rejected":"native-transport-rejected")}
 }
}

/// Authenticated member acquisition for the normal course-selection flow.
/// Unlike the legacy owner-field transport, it uses only the current Supabase
/// bearer session and the server's TLS-leaf-signed source receipt. Licensed
/// bytes are kept in RAM during transfer and encrypted locally before cache
/// retention; no URL cache, cookie jar, client certificate, profile, or server
/// course store is used.
final class SoulGolfMemberCourseAcquisitionV2:NSObject, URLSessionDataDelegate, @unchecked Sendable {
 enum Failure:Error { case unavailable, http(Int), sourceReceipt, storage }
 static let origin="https://golf-dev.soulanova.com"
 static let route="/v2/course-once"
 static let retention:Int64=365*24*60*60*1000
 private let lock=NSRecursiveLock()
 private var session:URLSession?
 private var task:URLSessionDataTask?
 private var completion:((Result<[String:Any],Error>)->Void)?
 private var responseBody=Data()
 private var responseHeaders:[String:String]=[:]
 private var peerCertificateDER:Data?
 private var failedHTTPStatus:Int?
 private var expectedMember:String?
 private var expectedPublicId:String?
 private var expectedRequestId:String?
 private var expectedDiscoverySHA256:String?
 private let now:()->Int64
 private let keychainService="com.soulanova.golf.member-course-v2"
 private let directoryName="SoulGolfMemberCourseV2"

 init(now:@escaping()->Int64={Int64(Date().timeIntervalSince1970*1000)}){self.now=now;super.init()}

 func acquire(member:String,accessToken:String,publicId:String,requestId:String,discoveryReceipt:NSDictionary?=nil,finish:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock();defer{lock.unlock()}
  guard completion==nil,task==nil,UUID(uuidString:member) != nil,
        publicId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
        requestId.range(of:"^[A-Za-z0-9._:-]{1,160}$",options:.regularExpression) != nil,
        !accessToken.isEmpty,accessToken.utf8.count<=16384,!accessToken.contains("\r"),!accessToken.contains("\n"),
        let url=URL(string:Self.origin+Self.route) else{finish(.failure(Failure.unavailable));return}
  var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalAndRemoteCacheData,timeoutInterval:25)
  request.httpMethod="POST";request.setValue("Bearer "+accessToken,forHTTPHeaderField:"Authorization")
  request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("application/json",forHTTPHeaderField:"Accept")
  request.setValue("no-store",forHTTPHeaderField:"Cache-Control")
  var body:[String:Any] = ["publicId":publicId,"requestId":requestId]
  var discoverySHA256:String?
  if let discoveryReceipt {
   guard Set(discoveryReceipt.allKeys.compactMap{$0 as? String})==Set(["algorithm","payloadBase64","signatureBase64"]),discoveryReceipt["algorithm"] as? String=="ECDSA-SHA256",let payload=discoveryReceipt["payloadBase64"] as? String,payload.utf8.count<=32768,let signature=discoveryReceipt["signatureBase64"] as? String,signature.utf8.count<=2048 else{finish(.failure(Failure.unavailable));return}
   body["discoveryReceipt"]=discoveryReceipt
   discoverySHA256=Self.sha256(Data((payload+"."+signature).utf8))
  }
  request.httpBody=try? JSONSerialization.data(withJSONObject:body,options:[.sortedKeys])
  guard (request.httpBody?.count ?? 50000)<=50000 else{finish(.failure(Failure.unavailable));return}
  let config=URLSessionConfiguration.ephemeral;config.urlCache=nil;config.httpCookieStorage=nil;config.httpShouldSetCookies=false;config.urlCredentialStorage=nil
  config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData;config.timeoutIntervalForRequest=25;config.timeoutIntervalForResource=30
  responseBody.removeAll(keepingCapacity:false);responseHeaders=[:];peerCertificateDER=nil;failedHTTPStatus=nil
  expectedMember=member;expectedPublicId=publicId;expectedRequestId=requestId;expectedDiscoverySHA256=discoverySHA256;completion=finish
  let queue=OperationQueue();queue.maxConcurrentOperationCount=1
  session=URLSession(configuration:config,delegate:self,delegateQueue:queue);task=session!.dataTask(with:request);task!.resume()
 }

 func store(member:String,publicId:String,requestId:String,rawBody:String,sourceReceipt:String,peerCertificateDERBase64:String)throws->[String:Any]{
  guard UUID(uuidString:member) != nil,let body=rawBody.data(using:.utf8),!body.isEmpty,body.count<=8*1024*1024,
        let peer=Data(base64Encoded:peerCertificateDERBase64),peer.base64EncodedString()==peerCertificateDERBase64 else{throw Failure.storage}
  let verified=try Self.verifyReceipt(sourceReceipt,peerDER:peer,body:body,member:member,publicId:publicId,requestId:requestId,now:now())
  let record:[String:Any]=["schemaVersion":"soulgolf.member-course-cache.v2","memberId":member,"publicId":publicId,
   "rawBody":rawBody,"sourceReceipt":sourceReceipt,"peerCertificateDERBase64":peerCertificateDERBase64,"requestId":requestId,
   "acquiredAt":verified.acquiredAt,"courseExpiresAt":verified.expiresAt]
  let bytes=try JSONSerialization.data(withJSONObject:record,options:[.sortedKeys]),aad=Data((member+"\n"+publicId).utf8)
  guard let sealed=try AES.GCM.seal(bytes,using:Self.cacheKey(service:keychainService,account:Self.cacheAccount(member,publicId)),authenticating:aad).combined else{throw Failure.storage}
  let folder=try cacheDirectory(),url=folder.appendingPathComponent(Self.cacheFile(member,publicId))
  #if os(iOS)
  try sealed.write(to:url,options:[.atomic,.completeFileProtection])
  #else
  try sealed.write(to:url,options:[.atomic])
  #endif
  try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
  var values=URLResourceValues();values.isExcludedFromBackup=true;var cacheURL=url;try cacheURL.setResourceValues(values)
  return ["stored":true,"publicId":publicId,"memberId":member,"installationScope":try Self.installationScope(service:keychainService),"acquiredAt":verified.acquiredAt,"expiresAt":verified.expiresAt,"encrypted":true]
 }

 func open(member:String,publicId:String)throws->[String:Any]{
  guard UUID(uuidString:member) != nil,let folder=try? cacheDirectory() else{return ["status":"miss"]}
  let url=folder.appendingPathComponent(Self.cacheFile(member,publicId))
  guard let attributes=try? FileManager.default.attributesOfItem(atPath:url.path),
        attributes[.type] as? FileAttributeType == .typeRegular,
        let size=attributes[.size] as? NSNumber, size.intValue > 0, size.intValue <= 12*1024*1024,
        let sealed=try? Data(contentsOf:url,options:.mappedIfSafe), !sealed.isEmpty else{return ["status":"miss"]}
  do{
   let aad=Data((member+"\n"+publicId).utf8),key=try Self.cacheKey(service:keychainService,account:Self.cacheAccount(member,publicId))
   let clear=try AES.GCM.open(AES.GCM.SealedBox(combined:sealed),using:key,authenticating:aad)
   guard let record=try JSONSerialization.jsonObject(with:clear) as? [String:Any],record["schemaVersion"] as? String=="soulgolf.member-course-cache.v2",
         record["memberId"] as? String==member,record["publicId"] as? String==publicId,
         let bodyText=record["rawBody"] as? String,let body=bodyText.data(using:.utf8),
         let receipt=record["sourceReceipt"] as? String,let peerText=record["peerCertificateDERBase64"] as? String,
         let peer=Data(base64Encoded:peerText),peer.base64EncodedString()==peerText else{throw Failure.storage}
   guard let requestId=record["requestId"] as? String,
         requestId.range(of:"^[A-Za-z0-9._:-]{1,160}$",options:.regularExpression) != nil else{throw Failure.storage}
   let verified=try Self.verifyReceipt(receipt,peerDER:peer,body:body,member:member,publicId:publicId,requestId:requestId,now:now())
   return ["status":"hit","memberId":member,"publicId":publicId,"installationScope":try Self.installationScope(service:keychainService),"rawBody":bodyText,"sourceReceipt":receipt,
    "peerCertificateDERBase64":peerText,"requestId":requestId ?? "","acquiredAt":verified.acquiredAt,"expiresAt":verified.expiresAt,"encrypted":true]
  }catch{throw Failure.storage}
 }

 private struct VerifiedReceipt { let acquiredAt:Int64;let expiresAt:Int64 }
 private static func verifyReceipt(_ encoded:String,peerDER:Data,body:Data,member:String,publicId:String,requestId:String?,now:Int64,submittedDiscoverySHA256:String?=nil)throws->VerifiedReceipt{
  guard encoded.utf8.count<=8192,let envelopeBytes=Data(base64Encoded:encoded),envelopeBytes.base64EncodedString()==encoded,
        let envelope=try JSONSerialization.jsonObject(with:envelopeBytes) as? [String:Any],Set(envelope.keys)==Set(["algorithm","payloadBase64","signatureBase64","signerCertificateDERBase64"]),
        envelope["algorithm"] as? String=="ECDSA-SHA256",let payloadText=envelope["payloadBase64"] as? String,
        let payloadBytes=Data(base64Encoded:payloadText),payloadBytes.base64EncodedString()==payloadText,payloadBytes.count<=32768,
        let signatureText=envelope["signatureBase64"] as? String,let signature=Data(base64Encoded:signatureText),signature.base64EncodedString()==signatureText,
        let signerText=envelope["signerCertificateDERBase64"] as? String,let signerDER=Data(base64Encoded:signerText),signerDER==peerDER,
        let certificate=SecCertificateCreateWithData(nil,signerDER as CFData),let key=SecCertificateCopyKey(certificate),
        let attrs=SecKeyCopyAttributes(key) as? [String:Any],(attrs[kSecAttrKeyType as String] as? String)==(kSecAttrKeyTypeECSECPrimeRandom as String),
        SecKeyVerifySignature(key,.ecdsaSignatureMessageX962SHA256,payloadBytes as CFData,signature as CFData,nil),
        let payload=try JSONSerialization.jsonObject(with:payloadBytes) as? [String:Any],
        payload["schemaVersion"] as? String=="soulgolf.course-source-receipt.v1",payload["environment"] as? String=="development",
        payload["providerId"] as? String=="STRACKA_GI",payload["sourceClass"] as? String=="STRACKA_INTERNAL",
        payload["licenseEvidence"] as? String=="ryan-powell-written-2026-11-25",payload["publicId"] as? String==publicId,
        payload["memberId"] as? String==member,let requestId, payload["requestId"] as? String==requestId,
        let acquired=payload["acquiredAt"] as? NSNumber,CFGetTypeID(acquired) != CFBooleanGetTypeID(),acquired.doubleValue.isFinite,acquired.doubleValue.rounded()==acquired.doubleValue,
        let expires=payload["courseExpiresAt"] as? NSNumber,CFGetTypeID(expires) != CFBooleanGetTypeID(),expires.doubleValue.isFinite,expires.doubleValue.rounded()==expires.doubleValue,
        let retention=payload["deviceRetentionMs"] as? NSNumber,CFGetTypeID(retention) != CFBooleanGetTypeID(),retention.int64Value==Self.retention,
        let revision=payload["membershipRevision"] as? NSNumber,CFGetTypeID(revision) != CFBooleanGetTypeID(),revision.intValue>0,
        let hash=payload["sourceDataSHA256"] as? String,hash==Self.sha256(body),
        let persistence=payload["phoneCache"] as? [String:Any],Set(persistence.keys)==Set(["allowed","encrypted","expiresAt"]),persistence["allowed"] as? Bool==true,persistence["encrypted"] as? Bool==true,
        (persistence["expiresAt"] as? NSNumber)?.int64Value==expires.int64Value,
        payload["watchDelivery"] as? String=="paired-device-direct-volatile",payload["watchPersistence"] as? Bool==false,
        payload["serverPersistence"] as? Bool==false,payload["noAITransfer"] as? Bool==true,
        payload["providerAuthorization"] as? String=="active-api-token-accepted-at-acquisition",
        SoulGolfCourseSourceReceiptFields.accepts(payload,publicId:publicId,submittedDiscoverySHA256:submittedDiscoverySHA256),
        acquired.int64Value>0,acquired.int64Value<=now,expires.int64Value==acquired.int64Value+Self.retention,expires.int64Value>now else{throw Failure.sourceReceipt}
  return VerifiedReceipt(acquiredAt:acquired.int64Value,expiresAt:expires.int64Value)
 }
 private static func sha256(_ data:Data)->String{SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()}
 private static func cacheAccount(_ member:String,_ publicId:String)->String{sha256(Data((member+"\n"+publicId).utf8))}
 private static func cacheFile(_ member:String,_ publicId:String)->String{cacheAccount(member,publicId)+".sealed"}
 private static func installationScope(service:String)throws->String{
  let account="installation-scope-v1",query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account,kSecAttrSynchronizable as String:false]
  var result:CFTypeRef?;let status=SecItemCopyMatching(query.merging([kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]){a,_ in a} as CFDictionary,&result)
  if status==errSecSuccess,let data=result as? Data,let value=String(data:data,encoding:.utf8),UUID(uuidString:value) != nil{return value.lowercased()}
  guard status==errSecItemNotFound else{throw Failure.storage}
  let value=UUID().uuidString.lowercased(),data=Data(value.utf8),item=query.merging([kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]){a,_ in a}
  let added=SecItemAdd(item as CFDictionary,nil);if added==errSecDuplicateItem{return try installationScope(service:service)}
  guard added==errSecSuccess else{throw Failure.storage};return value
 }
 private func cacheDirectory()throws->URL{
  guard let base=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first else{throw Failure.storage}
  let directory=base.appendingPathComponent(directoryName,isDirectory:true)
  try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
  try FileManager.default.setAttributes([.posixPermissions:0o700],ofItemAtPath:directory.path)
  var values=URLResourceValues();values.isExcludedFromBackup=true;var mutable=directory;try mutable.setResourceValues(values)
  return directory
 }
 private static func cacheKey(service:String,account:String)throws->SymmetricKey{
  let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account,kSecAttrSynchronizable as String:false]
  var result:CFTypeRef?;let status=SecItemCopyMatching(query.merging([kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]){a,_ in a} as CFDictionary,&result)
  if status==errSecSuccess,let bytes=result as? Data,bytes.count==32{return SymmetricKey(data:bytes)}
  guard status==errSecItemNotFound else{throw Failure.storage}
  var bytes=Data(count:32);guard bytes.withUnsafeMutableBytes({SecRandomCopyBytes(kSecRandomDefault,$0.count,$0.baseAddress!)})==errSecSuccess else{throw Failure.storage}
  let item=query.merging([kSecValueData as String:bytes,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]){a,_ in a}
  let add=SecItemAdd(item as CFDictionary,nil)
  if add==errSecDuplicateItem{return try cacheKey(service:service,account:account)}
  guard add==errSecSuccess else{bytes.resetBytes(in:0..<bytes.count);throw Failure.storage}
  let key=SymmetricKey(data:bytes);bytes.resetBytes(in:0..<bytes.count);return key
 }

 private func header(_ name:String,_ response:HTTPURLResponse)->String?{response.value(forHTTPHeaderField:name)}
 func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){completionHandler(nil)}
 func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
  let space=challenge.protectionSpace
  guard space.host=="golf-dev.soulanova.com" else{completionHandler(.cancelAuthenticationChallenge,nil);return}
  if space.authenticationMethod==NSURLAuthenticationMethodClientCertificate{completionHandler(.rejectProtectionSpace,nil);return}
  guard space.authenticationMethod==NSURLAuthenticationMethodServerTrust,let trust=space.serverTrust else{completionHandler(.cancelAuthenticationChallenge,nil);return}
  SecTrustSetPolicies(trust,SecPolicyCreateSSL(true,space.host as CFString));var trustError:CFError?
  guard SecTrustEvaluateWithError(trust,&trustError),let leaf=SecTrustGetCertificateAtIndex(trust,0) else{completionHandler(.cancelAuthenticationChallenge,nil);return}
  let der=SecCertificateCopyData(leaf) as Data;lock.lock();peerCertificateDER=der;lock.unlock();completionHandler(.useCredential,URLCredential(trust:trust))
 }
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive response:URLResponse,completionHandler:@escaping(URLSession.ResponseDisposition)->Void){
  guard let http=response as? HTTPURLResponse else{completionHandler(.cancel);return}
  lock.lock();defer{lock.unlock()}
  guard task===dataTask else{completionHandler(.cancel);return}
  guard http.statusCode==200 else{failedHTTPStatus=http.statusCode;completionHandler(.cancel);return}
  let cache=(header("Cache-Control",http) ?? "").lowercased().split(separator:",").map{$0.trimmingCharacters(in:.whitespaces)}
  guard http.mimeType?.lowercased()=="application/json",http.expectedContentLength<0 || http.expectedContentLength<=8*1024*1024,
        cache.contains("private"),cache.contains("no-store"),cache.contains("max-age=0"),
        (header("Pragma",http) ?? "").lowercased()=="no-cache",
        (header("X-Content-Type-Options",http) ?? "").lowercased()=="nosniff",
        header("X-SoulGolf-Provider",http)=="STRACKA_GI",
        header("X-SoulGolf-Device-Persistence",http)=="encrypted-phone-only",
        header("X-SoulGolf-Watch-Delivery",http)=="paired-device-direct-volatile",
        let fetched=Int64(header("X-SoulGolf-Fetched-At",http) ?? ""),let expires=Int64(header("X-SoulGolf-Course-Expires-At",http) ?? ""),
        fetched>0,expires==fetched+Self.retention,expires>now(),header("X-SoulGolf-Course-Source",http) != nil else{completionHandler(.cancel);return}
  for (key,value) in http.allHeaderFields{if let k=key as? String,let v=value as? String{responseHeaders[k.lowercased()]=v}}
  completionHandler(.allow)
 }
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive data:Data){
  lock.lock();defer{lock.unlock()};guard task===dataTask,responseBody.count+data.count<=8*1024*1024 else{dataTask.cancel();return};responseBody.append(data)
 }
 func urlSession(_ session:URLSession,task completedTask:URLSessionTask,didCompleteWithError error:Error?){
  lock.lock();defer{lock.unlock()};guard task===completedTask else{return};let callback=completion;completion=nil
  let result:Result<[String:Any],Error>
  if let status=failedHTTPStatus{result = .failure(Failure.http(status))}
  else if error==nil,let peer=peerCertificateDER,let source=responseHeaders["x-soulgolf-course-source"],let fetched=Int64(responseHeaders["x-soulgolf-fetched-at"] ?? ""),let expires=Int64(responseHeaders["x-soulgolf-course-expires-at"] ?? ""),let body=String(data:responseBody,encoding:.utf8),let bytes=body.data(using:.utf8),let member=expectedMember,let publicId=expectedPublicId,let requestId=expectedRequestId{
   do{let verified=try Self.verifyReceipt(source,peerDER:peer,body:bytes,member:member,publicId:publicId,requestId:requestId,now:now(),submittedDiscoverySHA256:expectedDiscoverySHA256);guard verified.acquiredAt==fetched,verified.expiresAt==expires else{throw Failure.sourceReceipt};result = .success(["body":body,"sourceReceipt":source,"peerCertificateDERBase64":peer.base64EncodedString(),"requestId":requestId,"acquiredAt":fetched,"expiresAt":expires])}
   catch{result = .failure(Failure.sourceReceipt)}
  }else{result = .failure(Failure.unavailable)}
  task=nil;session.invalidateAndCancel();self.session=nil;responseBody.removeAll(keepingCapacity:false);responseHeaders=[:];peerCertificateDER=nil;failedHTTPStatus=nil;expectedMember=nil;expectedPublicId=nil;expectedRequestId=nil;expectedDiscoverySHA256=nil;callback?(result)
 }
}
