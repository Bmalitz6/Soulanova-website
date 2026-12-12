import Foundation
@main struct GolfActiveRoundTests {
 static func main() {
  let now=Date(timeIntervalSince1970:100)
  let start:[String:Any]=["type":"golf-round-v1","schema":1,"simulated":true,"action":"upsert","roundId":"DEMO-round-test","revision":1,"sentAt":100000.0,"courseName":"DEMO North","hole":2,"par":4,"referenceYardage":372.0]
  let state=GolfRoundMessage.decode(start,now:now,after:0)!.round!
  var count=0
  let encoded=try! JSONEncoder().encode(state)
  precondition(GolfRoundMetadata.restored(encoded)?.hole==2);count+=1
  precondition(GolfRoundMetadata.restored(Data("{\"courseName\":\"STRACKA\"}".utf8))==nil);count+=1
  precondition(GolfRoundMetadata.restored(Data(repeating:0,count:1025))==nil);count+=1
  for seconds in [0.0,29,30,125,3600] {
   for reachable in [true,false] {
    let display=GolfWatchPresentation(hole:2,distance:125,source:"SYNTHETIC",reachable:reachable,observedAt:now,expiresAt:now.addingTimeInterval(30),now:now.addingTimeInterval(seconds),round:state)
    precondition(display.hole==2 && display.round?.courseName=="DEMO North" && display.round?.par==4 && display.round?.referenceYardage==372)
    if !reachable || seconds>=30 {precondition(!display.fresh && display.distance==nil)}
    count+=1
   }
  }
  let cleared=GolfWatchPresentation(hole:nil,distance:nil,source:"UNAVAILABLE",reachable:false,observedAt:nil,expiresAt:nil,now:now.addingTimeInterval(31),round:state)
  precondition(cleared.hole==2 && cleared.round?.referenceYardage==372 && cleared.source=="SYNTHETIC");count+=1
  for patch in [["simulated":false],["courseName":"STRACKA Otterkill"],["par":99],["sentAt":60000.0]] as [[String:Any]] {precondition(GolfRoundMessage.decode(start.merging(patch){_,new in new},now:now,after:0)==nil);count+=1}
  let end:[String:Any]=["type":"golf-round-v1","schema":1,"simulated":true,"action":"end","revision":2]
  precondition(GolfRoundMessage.decode(end,now:now.addingTimeInterval(9999),after:1)!.ended);precondition(GolfRoundMessage.decode(end,now:now,after:3)==nil);count+=2
  print("Active round: \(count) stale/disconnected/static-reference/end/replay/source assertions PASS")
 }
}
