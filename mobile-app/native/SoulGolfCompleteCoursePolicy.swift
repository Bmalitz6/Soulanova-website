import Foundation
import Security
import CryptoKit
import CoreFoundation
// Additive complete-course metadata validator. No network, signing, provider credentials or allowance issuance.
enum SoulGolfCompleteCoursePolicy {
 enum Failure:Error {case closed}
 static func boolean(_ x:Any?,_ expected:Bool)->Bool{guard let n=x as? NSNumber,CFGetTypeID(n)==CFBooleanGetTypeID() else{return false};return n.boolValue==expected}
 static func integer(_ x:Any?,_ expected:Int)->Bool{guard let n=x as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID() else{return false};return n.doubleValue==Double(expected)}
 // Paired with the reviewed on-device association/RAM parser. Updated only with explicit source review.
 static let associationSourceSHA256="e72dcbc4b5cf4ddc2a793cb71788cdfe8f2019b4c1f1280898b5ef5cd22d49a6"
 static let multiCourseRule="reviewed-course-root-partial-scorecards-v3"
 // Exact identity/bounds projection from Session5 448c53a; metadata only.
 static let reviewedCourses = try! JSONSerialization.jsonObject(with:Data(#"{"2FYFPX7Z":{"identityReview":{"displayName":"Otterkill Golf & Country Club","approvedNames":["Otterkill Golf & Country Club","Otterkill Country Club","The Country Club at Otterkill"],"approvedLocalities":["Campbell Hall"],"regionCode":"NY","countryCode":"US","approvedAddresses":["100 Otter Road","100 Otter Rd"]},"bounds":{"west":-74.26,"east":-74.19,"south":41.43,"north":41.49},"boundsEvidenceRef":"OSM-WAY-296970960-V7-COARSE-REGION-20261118"},"2XS4FGGP":{"identityReview":{"displayName":"Stony Ford Golf Course","approvedNames":["Stony Ford Golf Course"],"approvedLocalities":["Campbell Hall","Montgomery"],"regionCode":"NY","countryCode":"US","approvedAddresses":["211 Route 416","211 State Route 416","211 State Highway 416"]},"bounds":{"west":-74.31,"east":-74.24,"south":41.44,"north":41.51},"boundsEvidenceRef":"OSM-WAY-382389545-V5-COARSE-REGION-20261118"}}"#.utf8)) as! [String:[String:Any]]
 static let directoryBindings = try! JSONSerialization.jsonObject(with:Data(#"{"2FYFPX7Z":{"sourceProvider":"SoulanovaVerifiedDirectory","sourceCourseId":"directory:otterkill","publicId":"2FYFPX7Z","evidenceRef":"SESSION5-OWNER-DIRECTORY-COURSE-IDENTITY-20261119","reviewed":true},"2XS4FGGP":{"sourceProvider":"SoulanovaVerifiedDirectory","sourceCourseId":"directory:stony-ford","publicId":"2XS4FGGP","evidenceRef":"SESSION5-OWNER-DIRECTORY-COURSE-IDENTITY-20261119","reviewed":true}}"#.utf8)) as! [String:[String:Any]]
 static let directoryUnsupportedNativeCommits=["1c61256e1a7017d334d60d651712d0054278c05e","932e9faa0c010b333ddca80506efcc57ad047bd7","6f270a8bdcf176b78bb401079e28f8bca794ebfd","416725757dda2eed8e7a773fd928275a2585aaf2"]
 static func discoveryAllowed(_ publicId:String,_ association:[String:Any],_ rule:String)->Bool{
  if association["sourceProvider"] as? String=="OpenGolf"{return true}
  guard rule==multiCourseRule,let expected=directoryBindings[publicId],boolean(association["reviewed"],true) else{return false}
  return expected.keys.allSatisfy{SoulGolfGPSV2.same(association[$0],expected[$0])}
 }
 // Shared profile/CA validation precedes this. One rejected course cannot authorize itself or block another.
 static func isolatedPolicies(_ read:(String)throws->[String:Any]?)throws->[[String:Any]]{
  var out:[[String:Any]]=[];for id in reviewedCourses.keys.sorted(){do{if let p=try read(id),p["publicId"] as? String==id{out.append(p)}}catch{continue}}
  guard !out.isEmpty,out.count<=2 else{throw Failure.closed};return out
 }
 static func pricing(_ price:[String:Any],now:Double,publicId:String="2XS4FGGP")->Bool{
  guard let confirmed=price["confirmedAt"] as? Double,confirmed.isFinite,confirmed.rounded()==confirmed,confirmed<=now,now-confirmed<=1800000 else{return false}
  if price["priceSource"] as? String=="owner-current-account-specific-confirmation"{return (1...3).contains(where:{integer(price["accountPriceCredits"],$0)})}
  return publicId=="2XS4FGGP"&&price["priceSource"] as? String=="provider-account-specific-written-confirmation"&&integer(price["accountPriceCredits"],3)&&price["evidenceRef"] as? String=="RYAN-STONY-DETAIL-3CREDITS-20261117"&&(price["quotedAt"] as? Double)==1794951729000&&1794951729000<=confirmed
 }
 static let distanceReview = try! JSONSerialization.jsonObject(with:Data(#"{"providerEvidenceRef":"RYAN-WRITTEN-COORDINATES-20261118","inputUnit":"decimal-degrees","method":"haversine-mean-earth-radius-6371008.8m","outputUnit":"meters","yardsConversion":"meters-divided-by-0.9144","referenceCoordinateRoles":{"teeGPSCoordinate":"tee-reference","approachGPSCoordinate":"approach-reference","greenGPSCoordinate":"green-reference"},"markerRoles":{"FrontMarker":"green-front","CenterMarker":"green-center","BackMarker":"green-back","TeeboxMarker":"tee","ApproachMarker":"approach"},"markerCoordinateField":"gpsCoordinate","association":"exact-selected-hole-id","ambiguousMarkers":"withhold-role","outlineDerivedTargets":false,"greenReferenceIsNotCenterOrPin":true,"maximumFixAgeMs":15000,"maximumFutureFixMs":2000,"maximumHorizontalAccuracyMeters":20,"maximumDisplayedDistanceMeters":2000,"mockedFixAllowed":false,"providerAccuracyMeters":null}"#.utf8))
 static let trueCaps=["scorecardDisplay","referenceCoordinateDisplay","sourceGeometry","includedImageReferences","cameraOrientation","targetMarkers","liveDistances","frontCenterBackYardages"]
 static let falseCaps=["extraImageRequests","polygonFill","devicePersistence","serverPersistence","watchTransfer"]
 // Metadata-only receipt: fixed keys/codes and bounded counts, never licensed source values.
 // Local lifecycle evidence only: no licensed source fields or free-form strings.
 static func event(_ input:[String:Any],at:Double)throws->[String:Any]{
  let stages:Set<String>=["receive-start","received","accepted","attached","display","render-ready","render-layout","render-failed","hole-selected","inactive","resumed","clear"]
  let reasons:Set<String>=["none","course-change","background","logout","host-exit","end-round","expiry","status-expired","status-unavailable","host-changed","clock","source-rejected","disposed","hole-camera-unavailable","native-background","native-clear","native-response-rejected","native-transport-rejected","native-frame-rejected","native-status-rejected"]
  guard Set(input.keys)==Set(["stage","reason"]),let stage=input["stage"] as? String,stages.contains(stage),let reason=input["reason"] as? String,reasons.contains(reason),at.isFinite,at>=0 else{throw Failure.closed}
  return ["at":at,"stage":stage,"reason":reason]
 }
 static func diagnostic(_ input:[String:Any])throws->[String:Any]{
  let fields:[String:Int]=["rootHoleRows":500,"declaredCourseRows":64,"declaredTeeRows":6400,"acceptedCourses":64,"acceptedTees":6400,"gpsRecords":5000,"quarantined":1000000,"rootNumberedHoles":18,"rootIdentities":500]
  let issues:Set<String>=["NO_COMPLETE_SCORECARD","GEOMETRY_DECODE_UNAVAILABLE","COMPLETE_ARRAY_BOUND","COMPLETE_ROOT_HOLE_CONFLICT","COMPLETE_COURSE_ID_CONFLICT","COMPLETE_SHARED_NUMBER_CONFLICT","COMPLETE_PARSE_ERROR","COMPLETE_GEOMETRY_LIMIT","ROOT_NUMBERING_UNAVAILABLE","SCORECARD_UNAVAILABLE","COMPLETE_SCHEMA_INVALID"]
  let rejections:Set<String>=["COURSE_ID_INVALID","TEE_INACTIVE","TEE_COURSE_CONFLICT","TEE_ID_INVALID","TEE_CARD_NOT_18","TEE_SCHEMA_INVALID","COMPLETE_TEE_ID_CONFLICT","COMPLETE_HOLE_ID_INVALID","COMPLETE_HOLE_NUMBER_INVALID","COMPLETE_HOLE_ID_DUPLICATE","COMPLETE_HOLE_NUMBER_DUPLICATE","COMPLETE_ROOT_HOLE_MISSING","COMPLETE_HOLE_INACTIVE","COMPLETE_ROOT_NUMBER_CONFLICT","ROOT_ID_INVALID","ROOT_ID_DUPLICATE","GPS_ROOT_MEMBERSHIP","COURSE_ID_AMBIGUOUS","TEE_ID_AMBIGUOUS","TEE_ACTIVITY_TYPE","TEE_PARENT_CONFLICT","SCORECARD_ROOT_MEMBERSHIP_OR_ACTIVITY","SCORECARD_NUMBER_TYPE","SCORECARD_SCHEMA_INVALID","GPS_TYPE_UNSUPPORTED","GEOMETRY_POINTS_INVALID","GEOMETRY_SCHEMA_INVALID","COURSE_ROWS","TEE_ROWS","TOTAL_TEE_ROWS","TEE_HOLE_ROWS","TOTAL_SCORING_ROWS","GPS_ITEMS_UNAVAILABLE","AMBIGUOUS_MARKER_ROLE","GPS_MARKER_COORDINATE_INVALID","GPS_SHAPES_UNAVAILABLE","GPS_SHAPE_GROUP_LIMIT","GPS_SHAPE_POINTS_INVALID","GPS_TOTAL_POINTS_LIMIT","GPS_SHAPE_COORDINATE_INVALID"]
  guard Set(input.keys)==Set(fields.keys).union(["teeHoleRowCounts","rejectionCounts","parseIssue","overflowFields"]).union(input["normalizedCoverage"] == nil ? []:["normalizedCoverage"]) else{throw Failure.closed}
  func count(_ value:Any?,max:Int)throws->Int{guard let n=value as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),n.doubleValue.isFinite,n.doubleValue.rounded()==n.doubleValue,n.doubleValue>=0,n.doubleValue<=Double(max) else{throw Failure.closed};return n.intValue}
  guard let overflow=input["overflowFields"] as? [String],overflow.count<=fields.count,Set(overflow).count==overflow.count,overflow.allSatisfy({fields[$0] != nil}) else{throw Failure.closed}
  var out:[String:Any]=["overflowFields":overflow];for(key,max)in fields{out[key]=try count(input[key],max:max)}
  guard let sizes=input["teeHoleRowCounts"] as? [String:Any],sizes.count<=73,let rejected=input["rejectionCounts"] as? [String:Any],rejected.count<=rejections.count else{throw Failure.closed}
  var safeSizes:[String:Int]=[:],safeRejected:[String:Int]=[:]
  for(key,value)in sizes{guard let n=Int(key),String(n)==key,(0...72).contains(n) else{throw Failure.closed};safeSizes[key]=try count(value,max:6400)}
  for(key,value)in rejected{guard rejections.contains(key) else{throw Failure.closed};safeRejected[key]=try count(value,max:1000000)}
  if input["parseIssue"] is NSNull{out["parseIssue"]=NSNull()}else{guard let issue=input["parseIssue"] as? String,issues.contains(issue) else{throw Failure.closed};out["parseIssue"]=issue}
  if let raw=input["normalizedCoverage"]{
   guard let c=raw as? [String:Any] else{throw Failure.closed}
   let maxima=["rootIdentities":500,"numberedHoles":18,"sourceGPSRecords":5000,"associatedGPSRecords":5000,"holesWithGeometry":18]
   guard Set(c.keys)==Set(maxima.keys).union(["featureChainCounts","featureHoleCounts","markerCounts","rootReferenceCounts"]) else{throw Failure.closed}
   var safe:[String:Any]=[:];for(key,max)in maxima{safe[key]=try count(c[key],max:max)}
   let features:Set<String>=["HoleBoundry","TeeboxTrace","GreenTrace","FairwayTrace","BunkerTrace","WaterTrace","GenericTrace","ContourTrace","CartpathTrace","VegetationTrace","TreesTrace","WaterPath","CartpathPath","DistancePath","ElevationPath","HazardPath","WidthPath"]
   let markers:Set<String>=["FrontMarker","CenterMarker","BackMarker","TeeboxMarker","ApproachMarker","SprinklerMarker","DistanceMarker","SLAnchorMarker"]
   func counters(_ key:String,allowed:Set<String>,maximum:Int)throws->[String:Int]{guard let values=c[key] as? [String:Any],values.count<=allowed.count else{throw Failure.closed};var result:[String:Int]=[:];for(k,v)in values{guard allowed.contains(k) else{throw Failure.closed};result[k]=try count(v,max:maximum)};return result}
   safe["featureChainCounts"]=try counters("featureChainCounts",allowed:features,maximum:50000);safe["featureHoleCounts"]=try counters("featureHoleCounts",allowed:features,maximum:18);safe["markerCounts"]=try counters("markerCounts",allowed:markers,maximum:18);safe["rootReferenceCounts"]=try counters("rootReferenceCounts",allowed:Set(["tee","approach","green"]),maximum:18)
   out["normalizedCoverage"]=safe
  }
  out["teeHoleRowCounts"]=safeSizes;out["rejectionCounts"]=safeRejected;return out
 }
 static func verify(_ packet:[String:Any],base:[String:Any],ca:SecCertificate,now:Double,expectedNativeCommit:String?)throws->[String:Any]{
  guard let expectedNativeCommit,expectedNativeCommit.range(of:"^[a-f0-9]{40}$",options:.regularExpression) != nil,packet["schemaVersion"] as? String=="soulgolf.complete-course-review.v1",packet["activationState"] as? String=="pending-native-owner-review",let made=packet["createdAt"] as? Double,let importBy=packet["importBy"] as? Double,made<=now,importBy>now,importBy-made<=1800000,var p=packet["policy"] as? [String:Any],let c=packet["capability"] as? [String:Any],let signed=packet["signedPolicy"] as? [String:Any],let rawText=signed["payloadBase64"] as? String,let raw=Data(base64Encoded:rawText) else{throw Failure.closed}
  try SoulGolfGPSV2.signed(signed,expected:p,ca:ca,limit:32768);try SoulGolfGPSV2.signed(packet["signedCapability"],expected:c,ca:ca,limit:16384)
  let hash=SHA256.hash(data:raw).map{String(format:"%02x",$0)}.joined()
  guard p["schemaVersion"] as? String=="soulgolf.complete-course-policy.v1",p["sourceClass"] as? String=="STRACKA_INTERNAL",let publicId=p["publicId"] as? String,let reviewed=reviewedCourses[publicId],p["endpoint"] as? String=="/courses/getCourseGroupDetail",integer(p["initialHoleNumber"],1),integer(p["maximumRequests"],1),integer(p["maximumCredits"],3),
   let binding=p["binding"] as? [String:Any],SoulGolfGPSV2.same(binding["memberScope"],base["memberScope"]),SoulGolfGPSV2.same(binding["installationScope"],base["installationScope"]),SoulGolfGPSV2.same(binding["grantScope"],p["sessionId"]),let session=p["sessionId"] as? String,!session.isEmpty,
   ["enrollmentId","clientCertificateSHA256","enrollmentExpiresAt"].allSatisfy({SoulGolfGPSV2.same(p[$0],base[$0])}),SoulGolfGPSV2.same(p["stableProfileSHA256"],base["protectedProfileSHA256"]),
   let approved=p["approvedAt"] as? Double,let end=p["expiresAt"] as? Double,let display=p["displayUntil"] as? Double,approved<=now,end>now,end>approved,end-approved<=1800000,display>now,display<=end,["licenseUntil","hostUntil","enrollmentExpiresAt"].allSatisfy({(p[$0] as? Double ?? 0)>=display}),
   let approval=p["ownerSpendingApproval"] as? [String:Any],boolean(approval["approved"],true),integer(approval["maximumRequests"],1),integer(approval["maximumCredits"],3),let approvalRef=approval["evidenceRef"] as? String,!approvalRef.isEmpty,
   let price=p["pricing"] as? [String:Any],pricing(price,now:now,publicId:publicId),
   let review=p["review"] as? [String:Any],review["nativeIntegrationCommit"] as? String==expectedNativeCommit,review["associationSourceSHA256"] as? String==associationSourceSHA256,let rule=review["membershipRule"] as? String,((publicId=="2XS4FGGP"&&rule=="root-holes-geometry-partial-tee-scorecards-v2")||(rule==multiCourseRule && !["1a915c6fa0ec004c4e5374191ebdfc0c7c9d6ab2","1cbf36785fb88c3c7be87892d6dbdb030e7a0f3a"].contains(expectedNativeCommit))),boolean(review["referenceCoordinatesAreNotTargets"],true),boolean(review["holeImagesRequireExplicitAssociation"],true),review["yardageUnit"] as? String=="provider-unconfirmed",let cameraRef=review["cameraEvidenceRef"] as? String,!cameraRef.isEmpty,
   let association=p["discoveryAssociation"] as? [String:Any],(association["sourceProvider"] as? String != "SoulanovaVerifiedDirectory" || !directoryUnsupportedNativeCommits.contains(expectedNativeCommit)),discoveryAllowed(publicId,association,rule),association["publicId"] as? String==publicId,boolean(association["reviewed"],true),let sourceID=association["sourceCourseId"] as? String,!sourceID.isEmpty,sourceID.count<=256,let associationRef=association["evidenceRef"] as? String,!associationRef.isEmpty,
   let coordinate=p["coordinateReview"] as? [String:Any],coordinate["fieldOrder"] as? String=="named-latitude-longitude",coordinate["crs"] as? String=="provider-geographic-decimal-degrees",coordinate["providerEvidenceRef"] as? String=="RYAN-WRITTEN-COORDINATES-20261118",SoulGolfGPSV2.same(p["distanceReview"],distanceReview),SoulGolfGPSV2.same(coordinate["bounds"],reviewed["bounds"]),SoulGolfGPSV2.same(coordinate["boundsEvidenceRef"],reviewed["boundsEvidenceRef"]),
   let identity=p["identityReview"] as? [String:Any],SoulGolfGPSV2.same(identity,reviewed["identityReview"]),let names=identity["approvedNames"] as? [String],!names.isEmpty,names.count<=20,let cities=identity["approvedLocalities"] as? [String],!cities.isEmpty,cities.count<=20,
   let life=p["lifecycle"] as? [String:Any],life["temporaryInactive"] as? String=="hide-within-existing-lease",life["background"] as? String=="clear",life["expiry"] as? String=="original-deadline",let caps=p["capabilities"] as? [String:Any],trueCaps.allSatisfy({boolean(caps[$0],true)}),falseCaps.allSatisfy({boolean(caps[$0],false)}),boolean(p["noAITransfer"],true),boolean(p["serverPersistence"],false),boolean(p["devicePersistence"],false),let license=p["licenseEvidenceRef"] as? String,!license.isEmpty else{throw Failure.closed}
  guard c["schemaVersion"] as? String=="soulgolf.complete-course-source-capability.v1",c["allowedSourceClass"] as? String=="STRACKA_INTERNAL",c["publicId"] as? String==publicId,c["endpoint"] as? String=="/courses/getCourseGroupDetail",c["coursePolicySHA256"] as? String==hash,["enrollmentId","clientCertificateSHA256","stableProfileSHA256","expiresAt"].allSatisfy({SoulGolfGPSV2.same(c[$0],p[$0])}),SoulGolfGPSV2.same(c["memberScope"],binding["memberScope"]),SoulGolfGPSV2.same(c["installationScope"],binding["installationScope"]),let issued=c["issuedAt"] as? Double,issued>=approved,issued<=now else{throw Failure.closed}
  p["nativePolicySHA256"]=hash;return p
 }
 static func matches(_ course:[String:Any],policy:[String:Any])->Bool{
  guard let a=policy["discoveryAssociation"] as? [String:Any],let id=policy["publicId"] as? String,let rule=(policy["review"] as? [String:Any])?["membershipRule"] as? String,discoveryAllowed(id,a,rule),SoulGolfGPSV2.same(course["sourceProvider"],a["sourceProvider"]),SoulGolfGPSV2.same(course["providerId"],a["sourceCourseId"]),let review=policy["identityReview"] as? [String:Any],let name=course["name"] as? String,let names=review["approvedNames"] as? [String],names.contains(where:{$0.caseInsensitiveCompare(name.trimmingCharacters(in:.whitespacesAndNewlines)) == .orderedSame}),course["state"] as? String==(review["regionCode"] as? String) else{return false}
  if (policy["review"] as? [String:Any])?["membershipRule"] as? String==multiCourseRule{
   guard let id=policy["publicId"] as? String,reviewedCourses[id] != nil,a["publicId"] as? String==id else{return false}
   if let city=course["city"] as? String,!city.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty{guard let localities=review["approvedLocalities"] as? [String],localities.contains(where:{$0.caseInsensitiveCompare(city.trimmingCharacters(in:.whitespacesAndNewlines)) == .orderedSame}) else{return false}}
   if let raw=course["location"],!(raw is NSNull){guard let location=raw as? [String:Any],let lat=location["latitude"] as? Double,let lon=location["longitude"] as? Double,lat.isFinite,lon.isFinite,let bounds=reviewedCourses[id]?["bounds"] as? [String:Double],lat>=bounds["south"]!,lat<=bounds["north"]!,lon>=bounds["west"]!,lon<=bounds["east"]! else{return false}}
  };return true
 }
 static func envelope(_ e:[String:Any],policy p:[String:Any],policyHash:String,now:Double,sentAt:Double)->Bool{
  guard let r=p["review"] as? [String:Any],e["schemaVersion"] as? String=="soulgolf.complete-course-delivery.v1",e["sourceClass"] as? String=="STRACKA_INTERNAL",SoulGolfGPSV2.same(e["publicId"],p["publicId"]),e["endpoint"] as? String=="/courses/getCourseGroupDetail",e["coursePolicySHA256"] as? String==policyHash,SoulGolfGPSV2.same(e["binding"],p["binding"]),integer(e["initialHoleNumber"],1),e["contractVersion"] as? String=="soulgolf.complete-course-contract.v1",SoulGolfGPSV2.same(e["associationSourceSHA256"],r["associationSourceSHA256"]),SoulGolfGPSV2.same(e["nativeIntegrationCommit"],r["nativeIntegrationCommit"]),boolean(e["devicePersistence"],false),boolean(e["serverPersistence"],false),let fetched=e["fetchedAt"] as? Double,fetched>=sentAt-5000,fetched>=(p["approvedAt"] as? Double ?? now),fetched<=now,let end=e["displayUntil"] as? Double,end>now,end<=(p["displayUntil"] as? Double ?? 0) else{return false};return true
 }
 static func frame(body:Data,policy p:[String:Any],envelope:[String:Any],statusUntil:Double)throws->[String:Any]{
  guard body.count<=8388608,let text=String(data:body,encoding:.utf8),let root=try JSONSerialization.jsonObject(with:body) as? [String:Any],SoulGolfGPSV2.same(root["publicId"],p["publicId"]),let hash=p["nativePolicySHA256"] as? String else{throw Failure.closed}
  var clean=p;clean.removeValue(forKey:"nativePolicySHA256")
  return["schemaVersion":"soulgolf.complete-course-native-frame.v1","body":text,"policy":clean,"policySHA256":hash,"envelope":envelope,"peerVerified":true,"identityVerified":true,"statusUntil":statusUntil,"temporaryInactiveAllowed":true]
 }
}
