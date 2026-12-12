import Foundation
@main struct PermittedRoundTests {
 static func main(){
  let now=Date(timeIntervalSince1970:100)
  let packet:[String:Any] = ["type":"golf-permitted-round-v1","schema":1,"action":"upsert","sourceClass":"STRACKA_INTERNAL","roundId":"DEV-round-fixture","revision":1,"sentAt":100000.0,"retainUntil":340000.0,"courseName":"Generated contract fixture","hole":2,"par":4,"referenceYardage":372.0,"referenceUnit":"source","attribution":"Synthetic contract test; not provider data"]
  let round=GolfRoundMessage.decode(packet,now:now,after:0)!.round!
  var checks=0
  for secs in [0.0,31,120] {let d=GolfWatchPresentation(hole:nil,distance:nil,source:"UNAVAILABLE",reachable:false,observedAt:nil,expiresAt:nil,now:now.addingTimeInterval(secs),round:round,roundActive:true);precondition(d.hole==2&&d.source=="STRACKA_INTERNAL"&&d.round?.referenceUnit=="source"&&d.distance==nil);checks+=1}
  let mixed=GolfWatchPresentation(hole:2,distance:999,source:"SYNTHETIC",reachable:true,observedAt:now,expiresAt:now.addingTimeInterval(30),now:now,round:round,roundActive:true)
  precondition(mixed.distance==nil && !mixed.fresh);checks+=1
  let expired=GolfWatchPresentation(hole:nil,distance:nil,source:"UNAVAILABLE",reachable:false,observedAt:nil,expiresAt:nil,now:now.addingTimeInterval(241),round:round,roundActive:true)
  precondition(expired.hole==nil&&expired.roundActive&&expired.round==nil);checks+=1
  precondition(GolfRoundMetadata.restored(try! JSONEncoder().encode(round))==nil);checks+=1
  for patch in [["sourceClass":"UNKNOWN"],["retainUntil":99999.0],["retainUntil":99999999.0],["par":99],["sentAt":99999999.0]] as [[String:Any]]{precondition(GolfRoundMessage.decode(packet.merging(patch){_,v in v},now:now,after:0)==nil);checks+=1}
  print("Permitted round: \(checks) source/retention/expiry/no-disk assertions PASS; generated contracts only")
 }
}
