import {Buffer} from 'node:buffer';import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {createHash,X509Certificate,sign} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('pinned complete-course signer interoperates with native exact commit/source/distance/cert validation (OFFLINE)',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'session3-complete-native-'));try{
 const archive=execFileSync('git',['archive','e85ab4e','developer/session5'],{cwd:path.resolve('../..','SoulGolf-Session5-STRACKA-GPS'),maxBuffer:20*1024*1024});execFileSync('tar',['-x','-C',dir],{input:archive});
 const {prepareCompleteCourseReview}=await import(pathToFileURL(path.join(dir,'developer/session5/complete-course-policy.mjs')));
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,'ca.key')],{stdio:'ignore'});execFileSync('/usr/bin/openssl',['req','-new','-x509','-key',path.join(dir,'ca.key'),'-out',path.join(dir,'ca.crt'),'-days','1','-sha256','-subj','/CN=OFFLINE-TEST-NOT-DEVICE'],{stdio:'ignore'});
 const extensionFile=path.join(dir,'tls.ext');fs.writeFileSync(extensionFile,'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:golf-dev.soulanova.com\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n');
 execFileSync('/usr/bin/openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',path.join(dir,'tls.key')],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['req','-new','-key',path.join(dir,'tls.key'),'-out',path.join(dir,'tls.csr'),'-subj','/CN=golf-dev.soulanova.com'],{stdio:'ignore'});
 execFileSync('/usr/bin/openssl',['x509','-req','-in',path.join(dir,'tls.csr'),'-CA',path.join(dir,'ca.crt'),'-CAkey',path.join(dir,'ca.key'),'-CAcreateserial','-out',path.join(dir,'tls.crt'),'-days','1','-sha256','-extfile',extensionFile],{stdio:'ignore'});
 const tlsDER=new X509Certificate(fs.readFileSync(path.join(dir,'tls.crt'))).raw,tlsPin=sha(tlsDER),now=Date.now(),caPrivateKey=fs.readFileSync(path.join(dir,'ca.key')),caDER=new X509Certificate(fs.readFileSync(path.join(dir,'ca.crt'))).raw,profile={schemaVersion:'soulgolf.gps.enrollment.v2',enrollmentId:'DEV-'+'a'.repeat(64),memberScope:'TEST-MEMBER',installationScope:'TEST-INSTALL',enrollmentExpiresAt:now+86400000,clientCertificateSHA256:'c'.repeat(64),caDERBase64:caDER.toString('base64')},stableProfilePayload=Buffer.from(JSON.stringify(profile));
 const approval={ownerApproved:true,publicId:'2XS4FGGP',endpoint:'/courses/getCourseGroupDetail',sessionId:'LOCAL-SYNTHETIC-ONLY',evidenceRef:'LOCAL-NOT-OWNER-APPROVAL',maximumRequests:1,maximumCredits:3,approvedAt:now,expiresAt:now+600000,displayUntil:now+600000,licenseUntil:now+600000,hostUntil:now+600000,pricing:{accountPriceCredits:3,priceSource:'owner-current-account-specific-confirmation',confirmedAt:now},licenseEvidenceRef:'LOCAL-ONLY',discoveryAssociation:{sourceProvider:'OpenGolf',sourceCourseId:'LOCAL-COURSE-ID',publicId:'2XS4FGGP',evidenceRef:'LOCAL-IDENTITY',reviewed:true}};
 const nativeReview={nativeIntegrationCommit:'b'.repeat(40),associationSourceSHA256:sha(fs.readFileSync('soulgolf/completeCourse/session.ts')),cameraEvidenceRef:'LOCAL-CAMERA',membershipRule:'root-holes-geometry-partial-tee-scorecards-v2',referenceCoordinatesAreNotTargets:true,holeImagesRequireExplicitAssociation:true,yardageUnit:'provider-unconfirmed'},packet=prepareCompleteCourseReview({profile,stableProfilePayload,caPrivateKey,approval,nativeReview,now}),providerPacket=prepareCompleteCourseReview({profile,stableProfilePayload,caPrivateKey,approval:{...approval,pricing:{accountPriceCredits:3,priceSource:'provider-account-specific-written-confirmation',evidenceRef:'RYAN-STONY-DETAIL-3CREDITS-20261117',quotedAt:1794951729000,confirmedAt:now}},nativeReview,now});
 const signed=value=>{const b=Buffer.from(JSON.stringify(value));return{algorithm:'ECDSA-SHA256',payloadBase64:b.toString('base64'),signatureBase64:sign('sha256',b,caPrivateKey).toString('base64')};};
 const cacheNormalized=Buffer.from('{\"schemaVersion\":\"soulgolf.complete-course-normalized.v1\",\"holes\":[]}'),cachePermission=signed({schemaVersion:'soulgolf.device-course-cache-permission.v1',publicId:'2XS4FGGP',memberScope:'TEST-MEMBER',installationScope:'TEST-INSTALL',acquisitionPolicySHA256:'a'.repeat(64),associationSourceSHA256:'b'.repeat(64),nativeIntegrationCommit:'f'.repeat(40),sourceClass:'STRACKA_INTERNAL',endpoint:'/courses/getCourseGroupDetail',issuedAt:now-2000,requestNotBefore:now-1500,requestNotAfter:now+60000,maximumRetentionMs:31536000000,ownerEvidenceRef:'OWNER-DEVICE-CACHE-SECTION1-20261119',termsURL:'https://golfintelligence.com/terms-of-use/',permittedRepresentation:'soulgolf.complete-course-normalized.v1',devicePersistence:true,serverPersistence:false,deviceBackup:false,noAITransfer:true,paidRequestsAuthorized:0}),cacheAccess=signed({schemaVersion:'soulgolf.course-cache-access.v1',publicId:'2XS4FGGP',memberScope:'TEST-MEMBER',installationScope:'TEST-INSTALL',sequence:0,providerUpdateSequence:0,checkedAt:now-10,validUntil:now+5000,subscriptionActive:true,accountActive:true,memberActive:true});
 const cachePermissionSHA=sha(Buffer.from(cachePermission.payloadBase64,'base64')),acquisitionV2={schemaVersion:'soulgolf.course-device-cache-acquisition.v2',publicId:'2XS4FGGP',memberScope:'TEST-MEMBER',installationScope:'TEST-INSTALL',acquisitionPolicySHA256:'a'.repeat(64),associationSourceSHA256:'b'.repeat(64),fetchedAt:now-1000,expiresAt:now-1000+31536000000,normalizedSHA256:sha(cacheNormalized),providerUpdateSequence:0,representation:'soulgolf.complete-course-normalized.v1',issuedAt:now,permissionSHA256:cachePermissionSHA,rawBodySHA256:'e'.repeat(64),normalizedPayloadBytes:cacheNormalized.length,nativeIntegrationCommit:'f'.repeat(40),signerCertificateSHA256:tlsPin};
 const acquisitionBytes=Buffer.from(JSON.stringify(acquisitionV2)),acquisitionSignature=sign('sha256',acquisitionBytes,fs.readFileSync(path.join(dir,'tls.key'))),tlsReceipt={algorithm:'ECDSA-SHA256-TLS-LEAF-V2',signerCertificateChainDERBase64:[tlsDER.toString('base64'),caDER.toString('base64')],payloadBase64:acquisitionBytes.toString('base64'),signatureBase64:acquisitionSignature.toString('base64')};
 const invalid=[p=>p.review.nativeIntegrationCommit='a'.repeat(40),p=>p.coordinateReview.crs='EPSG:4326',p=>p.distanceReview.referenceCoordinateRoles.greenGPSCoordinate='green-center',p=>p.capabilities.watchTransfer=true,p=>p.maximumRequests=true,p=>p.capabilities.liveDistances=1,p=>p.pricing.accountPriceCredits=4,p=>p.coordinateReview.boundsEvidenceRef='OTHER-COURSE'].map(change=>{const a=structuredClone(packet);change(a.policy);a.signedPolicy=signed(a.policy);a.capability.coursePolicySHA256=sha(Buffer.from(a.signedPolicy.payloadBase64,'base64'));a.signedCapability=signed(a.capability);return a;});
 const multiPackets=['2XS4FGGP','2FYFPX7Z'].map(publicId=>prepareCompleteCourseReview({profile,stableProfilePayload,caPrivateKey,approval:{...approval,publicId,sessionId:'LOCAL-'+publicId,discoveryAssociation:{...approval.discoveryAssociation,publicId}},nativeReview:{...nativeReview,membershipRule:'reviewed-course-root-partial-scorecards-v3'},now}));
 const {COMPLETE_DIRECTORY_BINDINGS}=await import(pathToFileURL(path.join(dir,'developer/session5/complete-course-discovery-bindings.mjs')));assert.deepEqual(JSON.parse(fs.readFileSync('soulgolf/completeCourse/contracts/reviewed-directory-bindings.json')),COMPLETE_DIRECTORY_BINDINGS);
 const directoryPackets=Object.values(COMPLETE_DIRECTORY_BINDINGS).map(discoveryAssociation=>prepareCompleteCourseReview({profile,stableProfilePayload,caPrivateKey,approval:{...approval,publicId:discoveryAssociation.publicId,discoveryAssociation},nativeReview:{...nativeReview,membershipRule:'reviewed-course-root-partial-scorecards-v3'},now}));
 fs.writeFileSync(path.join(dir,'fixture.json'),JSON.stringify({packet,providerPacket,multiPackets,directoryPackets,invalid,tlsReceipt,cachePermission,cacheAccess,cacheNormalized:cacheNormalized.toString('base64'),tlsDER:tlsDER.toString('base64'),tlsPin,caDER:caDER.toString('base64'),base:{...profile,protectedProfileSHA256:sha(stableProfilePayload)},now}));
 fs.writeFileSync(path.join(dir,'main.swift'),`import Foundation
import Security
let input=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[1]))) as! [String:Any]
let base=input["base"] as! [String:Any],packet=input["packet"] as! [String:Any],now=input["now"] as! Double
let ca=SecCertificateCreateWithData(nil,Data(base64Encoded:base["caDERBase64"] as! String)! as CFData)!
let tlsReceipt=try JSONDecoder().decode(SoulGolfDeviceCourseCache.Signed.self,from:JSONSerialization.data(withJSONObject:input["tlsReceipt"]!))
let tlsDER=Data(base64Encoded:input["tlsDER"] as! String)!,tlsRoot=SecCertificateCreateWithData(nil,Data(base64Encoded:input["caDER"] as! String)! as CFData)!,tlsPin=input["tlsPin"] as! String
let acquisition=try SoulGolfDeviceCourseCache.verifyTLSLeafAcquisition(tlsReceipt,host:"golf-dev.soulanova.com",expectedLeafSHA256:tlsPin,expectedPeerLeafDER:tlsDER,now:Int64(now),trustedRootForTest:tlsRoot)
precondition(acquisition.schemaVersion=="soulgolf.course-device-cache-acquisition.v2")
let cachePermission=try JSONDecoder().decode(SoulGolfDeviceCourseCache.Signed.self,from:JSONSerialization.data(withJSONObject:input["cachePermission"]!))
let cacheAccess=try JSONDecoder().decode(SoulGolfDeviceCourseCache.Signed.self,from:JSONSerialization.data(withJSONObject:input["cacheAccess"]!))
let normalized=Data(base64Encoded:input["cacheNormalized"] as! String)!,cacheDirectory=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString,isDirectory:true)
let cacheService="com.soulanova.synthetic-v2-cache-"+UUID().uuidString
defer{SecItemDelete([kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:cacheService] as CFDictionary);try? FileManager.default.removeItem(at:cacheDirectory)}
let firstCache=try SoulGolfDeviceCourseCache(ca:ca,member:"TEST-MEMBER",installation:"TEST-INSTALL",directory:cacheDirectory,keychainService:cacheService,sourceOrigin:"https://golf-dev.soulanova.com",sourceLeafSHA256:tlsPin,sourceTrustRootForTest:tlsRoot,now:{Int64(now)})
try firstCache.commit(permission:cachePermission,access:cacheAccess,signedAcquisition:tlsReceipt,normalized:normalized)
let restoredCache=try SoulGolfDeviceCourseCache(ca:ca,member:"TEST-MEMBER",installation:"TEST-INSTALL",directory:cacheDirectory,keychainService:cacheService,sourceOrigin:"https://golf-dev.soulanova.com",sourceLeafSHA256:tlsPin,sourceTrustRootForTest:tlsRoot,now:{Int64(now)})
let restoredAccess=try restoredCache.restoreAccess(publicId:"2XS4FGGP")
let restoredRead=try restoredCache.restore(publicId:"2XS4FGGP",access:restoredAccess!)
precondition(restoredRead?.normalized==normalized)
func rejectsTLS(_ candidate:SoulGolfDeviceCourseCache.Signed,_ pin:String,_ peer:Data?) { do { _ = try SoulGolfDeviceCourseCache.verifyTLSLeafAcquisition(candidate,host:"golf-dev.soulanova.com",expectedLeafSHA256:pin,expectedPeerLeafDER:peer,now:Int64(now),trustedRootForTest:tlsRoot);fatalError("TLS receipt accepted unexpectedly") } catch {} }
rejectsTLS(tlsReceipt,String(repeating:"0",count:64),tlsDER)
rejectsTLS(tlsReceipt,tlsPin,Data([0x00]))
let tamperedTLS=SoulGolfDeviceCourseCache.Signed(algorithm:tlsReceipt.algorithm,payloadBase64:tlsReceipt.payloadBase64,signatureBase64:Data(repeating:0,count:70).base64EncodedString(),signerCertificateChainDERBase64:tlsReceipt.signerCertificateChainDERBase64);rejectsTLS(tamperedTLS,tlsPin,tlsDER)
print("PASS offline signed TLS leaf acquisition pin, peer, chain and signature")
let commit=String(repeating:"b",count:40)
let p=try SoulGolfCompleteCoursePolicy.verify(packet,base:base,ca:ca,now:now,expectedNativeCommit:commit)
precondition(p["nativePolicySHA256"] != nil)
_ = try SoulGolfCompleteCoursePolicy.verify(input["providerPacket"] as! [String:Any],base:base,ca:ca,now:now,expectedNativeCommit:commit)
func rejects(_ run:() throws -> Void){do{try run();fatalError("Invalid accepted")}catch{}}
for packet in input["multiPackets"] as! [[String:Any]] {
 let p=try SoulGolfCompleteCoursePolicy.verify(packet,base:base,ca:ca,now:now,expectedNativeCommit:commit)
 let id=p["publicId"] as! String,review=p["identityReview"] as! [String:Any]
 let course:[String:Any]=["sourceProvider":"OpenGolf","providerId":"LOCAL-COURSE-ID","name":review["displayName"]!,"city":"Campbell Hall","state":"NY"]
 precondition(SoulGolfCompleteCoursePolicy.matches(course,policy:p))
 var missing=course;missing.removeValue(forKey:"city");precondition(SoulGolfCompleteCoursePolicy.matches(missing,policy:p))
 var wrong=course;wrong["city"]="WRONG";precondition(!SoulGolfCompleteCoursePolicy.matches(wrong,policy:p))
 wrong=course;wrong["location"]=["latitude":0.0,"longitude":0.0];precondition(!SoulGolfCompleteCoursePolicy.matches(wrong,policy:p))
 precondition(!SoulGolfCompleteCoursePolicy.pricing(["confirmedAt":now,"accountPriceCredits":3,"priceSource":"provider-account-specific-written-confirmation","evidenceRef":"RYAN-STONY-DETAIL-3CREDITS-20261117","quotedAt":1794951729000.0],now:now,publicId:"2FYFPX7Z"))
 let body=try JSONSerialization.data(withJSONObject:["publicId":id]);_ = try SoulGolfCompleteCoursePolicy.frame(body:body,policy:p,envelope:[:],statusUntil:now+30000)
}
for packet in input["directoryPackets"] as! [[String:Any]] {
 let p=try SoulGolfCompleteCoursePolicy.verify(packet,base:base,ca:ca,now:now,expectedNativeCommit:commit)
 let id=p["publicId"] as! String,a=p["discoveryAssociation"] as! [String:Any],review=p["identityReview"] as! [String:Any]
 precondition(SoulGolfGPSV2.same(a,SoulGolfCompleteCoursePolicy.directoryBindings[id]))
 let course:[String:Any]=["sourceProvider":"SoulanovaVerifiedDirectory","providerId":a["sourceCourseId"]!,"name":review["displayName"]!,"city":"Campbell Hall","state":"NY"]
 precondition(SoulGolfCompleteCoursePolicy.matches(course,policy:p))
 for field in ["sourceProvider","providerId","name","city","state"] {var wrong=course;wrong[field]="WRONG";precondition(!SoulGolfCompleteCoursePolicy.matches(wrong,policy:p))}
 for field in ["sourceProvider","sourceCourseId","publicId","evidenceRef","reviewed"] {var wrong=a;wrong[field]="WRONG";precondition(!SoulGolfCompleteCoursePolicy.discoveryAllowed(id,wrong,SoulGolfCompleteCoursePolicy.multiCourseRule))}
 precondition(!SoulGolfCompleteCoursePolicy.discoveryAllowed(id,a,"root-holes-geometry-partial-tee-scorecards-v2"))
}
for broken in SoulGolfCompleteCoursePolicy.reviewedCourses.keys {
 let values=try SoulGolfCompleteCoursePolicy.isolatedPolicies{id in if id==broken{throw SoulGolfCompleteCoursePolicy.Failure.closed};return ["publicId":id]}
 precondition(values.count==1 && values[0]["publicId"] as? String != broken)
}
rejects{_ = try SoulGolfCompleteCoursePolicy.isolatedPolicies{_ in throw SoulGolfCompleteCoursePolicy.Failure.closed}}
for invalid in input["invalid"] as! [[String:Any]] {rejects{_ = try SoulGolfCompleteCoursePolicy.verify(invalid,base:base,ca:ca,now:now,expectedNativeCommit:commit)}}
rejects{_ = try SoulGolfCompleteCoursePolicy.verify(packet,base:base,ca:ca,now:now,expectedNativeCommit:nil)}
rejects{_ = try SoulGolfCompleteCoursePolicy.verify(packet,base:base,ca:ca,now:now+1800001,expectedNativeCommit:commit)}
var other=base;other["memberScope"]="OTHER"
rejects{_ = try SoulGolfCompleteCoursePolicy.verify(packet,base:other,ca:ca,now:now,expectedNativeCommit:commit)}
let legacyTrustProfile:[String:Any]=["origin":"https://legacy.invalid"]
precondition(SoulGolfMemberCourses.serverTrustMode(profile:legacyTrustProfile,origin:URL(string:"https://legacy.invalid")!) == .enrollmentCAOnly)
let migratedTrustProfile:[String:Any]=["origin":SoulGolfMemberCourses.stableDevelopmentOrigin,"tlsTrust":SoulGolfMemberCourses.systemPKISignedLeafPin]
precondition(SoulGolfMemberCourses.serverTrustMode(profile:migratedTrustProfile,origin:URL(string:SoulGolfMemberCourses.stableDevelopmentOrigin)!) == .systemPKIWithSignedLeafPin)
let caStableProfile:[String:Any]=["origin":SoulGolfMemberCourses.stableDevelopmentMTLSOrigin,"tlsTrust":SoulGolfMemberCourses.enrollmentCASignedLeafPin]
precondition(SoulGolfMemberCourses.serverTrustMode(profile:caStableProfile,origin:URL(string:SoulGolfMemberCourses.stableDevelopmentMTLSOrigin)!) == .enrollmentCAWithSignedLeafPin)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:caStableProfile,origin:URL(string:SoulGolfMemberCourses.stableDevelopmentOrigin)!) == nil)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:migratedTrustProfile,origin:URL(string:"https://golf-dev.soulanova.com:8449")!) == nil)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:migratedTrustProfile,origin:URL(string:"https://other.soulanova.com")!) == nil)
var unknownTrustProfile=migratedTrustProfile;unknownTrustProfile["tlsTrust"]="system-default"
precondition(SoulGolfMemberCourses.serverTrustMode(profile:unknownTrustProfile,origin:URL(string:SoulGolfMemberCourses.stableDevelopmentOrigin)!) == nil)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:migratedTrustProfile,origin:URL(string:"http://golf-dev.soulanova.com")!) == nil)
// Complete-course acquisition is pinned to the fixed Development hostname
// and system PKI, while ordinary course traffic keeps its signed-profile TLS.
let legacyEnrolledProfile:[String:Any]=["developmentProjectRef":"rhkaerduobytsmezllpe","origin":SoulGolfMemberCourses.stableDevelopmentOrigin,"serverCertificateSHA256":String(repeating:"c",count:64)]
precondition(SoulGolfMemberCourses.effectiveOrigin(profile:legacyEnrolledProfile,completeCourse:true)?.absoluteString==SoulGolfMemberCourses.stableDevelopmentOrigin)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:legacyEnrolledProfile,origin:URL(string:SoulGolfMemberCourses.stableDevelopmentOrigin)!,completeCourse:true) == .developmentSystemPKI)
let caOnlyEnrolledProfile:[String:Any]=["developmentProjectRef":"rhkaerduobytsmezllpe","origin":SoulGolfMemberCourses.stableDevelopmentMTLSOrigin,"serverCertificateSHA256":String(repeating:"c",count:64)]
precondition(SoulGolfMemberCourses.effectiveOrigin(profile:caOnlyEnrolledProfile,completeCourse:false)?.absoluteString==SoulGolfMemberCourses.stableDevelopmentMTLSOrigin)
precondition(SoulGolfMemberCourses.effectiveOrigin(profile:caOnlyEnrolledProfile,completeCourse:true)==nil)
var wrongProject=legacyEnrolledProfile;wrongProject["developmentProjectRef"]="other"
precondition(SoulGolfMemberCourses.effectiveOrigin(profile:wrongProject,completeCourse:true)==nil)
var wrongOrigin=legacyEnrolledProfile;wrongOrigin["origin"]="https://192.168.68.67:8449"
precondition(SoulGolfMemberCourses.effectiveOrigin(profile:wrongOrigin,completeCourse:true)==nil)
var retiredPortProfile=legacyEnrolledProfile;retiredPortProfile["origin"]=SoulGolfMemberCourses.stableDevelopmentMTLSOrigin
precondition(SoulGolfMemberCourses.effectiveOrigin(profile:retiredPortProfile,completeCourse:true)==nil)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:legacyEnrolledProfile,origin:URL(string:"https://other.soulanova.com")!,completeCourse:true)==nil)
precondition(SoulGolfMemberCourses.serverTrustMode(profile:legacyEnrolledProfile,origin:URL(string:"https://golf-dev.soulanova.com:8449")!,completeCourse:true)==nil)
precondition(SoulGolfCompleteCoursePolicy.matches(["sourceProvider":"OpenGolf","providerId":"LOCAL-COURSE-ID","name":"Stony Ford Golf Course","state":"NY"],policy:p))
precondition(!SoulGolfCompleteCoursePolicy.matches(["sourceProvider":"OpenGolf","providerId":"WRONG","name":"Stony Ford Golf Course","state":"NY"],policy:p))
var replacement=p;replacement["nativePolicySHA256"]=String(repeating:"d",count:64);replacement["approvedAt"]=now+1;replacement["sessionId"]="NEW-LOCAL-APPROVAL";replacement["ownerSpendingApproval"]=["evidenceRef":"NEW-LOCAL-APPROVAL"]
precondition(SoulGolfMemberCourses.permittedReplacement(replacement,cached:p))
precondition(!SoulGolfMemberCourses.permittedReplacement(p,cached:replacement))
var reused=replacement;reused["sessionId"]=p["sessionId"];precondition(!SoulGolfMemberCourses.permittedReplacement(reused,cached:p))
let body=Data(#"{\"publicId\":\"2XS4FGGP\",\"courses\":[],\"holes\":[]}"#.utf8)
let framed=try SoulGolfCompleteCoursePolicy.frame(body:body,policy:p,envelope:[:],statusUntil:now+30000)
precondition(framed["body"] as! String==String(data:body,encoding:.utf8)!)
let summary:[String:Any]=["rootHoleRows":18,"declaredCourseRows":1,"declaredTeeRows":1,"acceptedCourses":0,"acceptedTees":0,"gpsRecords":10,"quarantined":1,"rootNumberedHoles":0,"rootIdentities":18,"overflowFields":[],"teeHoleRowCounts":["18":1],"rejectionCounts":["TEE_COURSE_CONFLICT":1],"parseIssue":"NO_COMPLETE_SCORECARD"]
_ = try SoulGolfCompleteCoursePolicy.diagnostic(summary)
var detailed=summary;detailed["rejectionCounts"]=["GPS_ITEMS_UNAVAILABLE":1]
let coverage:[String:Any]=["rootIdentities":18,"numberedHoles":18,"sourceGPSRecords":108,"associatedGPSRecords":108,"holesWithGeometry":18,"featureChainCounts":["FairwayTrace":18],"featureHoleCounts":["FairwayTrace":18],"markerCounts":["FrontMarker":18],"rootReferenceCounts":["tee":18,"approach":18,"green":18]]
detailed["normalizedCoverage"]=coverage
_ = try SoulGolfCompleteCoursePolicy.diagnostic(detailed)
var badCoverage=coverage;badCoverage["latitude"]=41.5;detailed["normalizedCoverage"]=badCoverage;rejects{_ = try SoulGolfCompleteCoursePolicy.diagnostic(detailed)}
badCoverage=coverage;badCoverage["markerCounts"]=["FrontMarker":19];detailed["normalizedCoverage"]=badCoverage;rejects{_ = try SoulGolfCompleteCoursePolicy.diagnostic(detailed)}

let event=try SoulGolfCompleteCoursePolicy.event(["stage":"clear","reason":"expiry"],at:now)
precondition(Set(event.keys)==Set(["at","stage","reason"]))
rejects{_ = try SoulGolfCompleteCoursePolicy.event(["stage":"PRIVATE-ERROR","reason":"none"],at:now)}
rejects{_ = try SoulGolfCompleteCoursePolicy.event(["stage":"display","reason":"none","latitude":41.5],at:now)}
rejects{_ = try SoulGolfCompleteCoursePolicy.event(["stage":"display","reason":"PRIVATE"],at:now)}
rejects{_ = try SoulGolfCompleteCoursePolicy.event(["stage":"display","reason":"none"],at:Double.nan)}
var raw=summary;raw["latitude"]=41.5;rejects{_ = try SoulGolfCompleteCoursePolicy.diagnostic(raw)}
var text=summary;text["parseIssue"]="PRIVATE-RAW-PAYLOAD";rejects{_ = try SoulGolfCompleteCoursePolicy.diagnostic(text)}
var booleanCount=summary;booleanCount["rootHoleRows"]=true;rejects{_ = try SoulGolfCompleteCoursePolicy.diagnostic(booleanCount)}
var badKey=summary;badKey["rejectionCounts"]=["PRIVATE-RAW-VALUES":1];rejects{_ = try SoulGolfCompleteCoursePolicy.diagnostic(badKey)}
print("PASS offline native exact source, scope, fixed distance roles, false bools and opaque body")
`);
 const bin=path.join(dir,'verify');execFileSync('xcrun',['swiftc','-D','SOULGOLF_OWNER_FIELD_TEST','native/SoulGolfGPSHTTPS.swift','native/SoulGolfCourseGeometry.swift','native/SoulGolfCompleteCoursePolicy.swift','native/SoulGolfDeviceCourseCache.swift','native/SoulGolfMemberCourses.swift',path.join(dir,'main.swift'),'-o',bin],{maxBuffer:1024*1024});assert.match(execFileSync(bin,[path.join(dir,'fixture.json')],{encoding:'utf8'}),/PASS offline native/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
