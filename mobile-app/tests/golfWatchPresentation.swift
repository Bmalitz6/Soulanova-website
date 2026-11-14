import Foundation
@main struct GolfWatchPresentationTests {
 static func main() {
  let now=Date(timeIntervalSince1970:100)
  func display(_ hole:Int?=7,_ distance:Double?=100,_ source:String="SYNTHETIC",_ reachable:Bool=true,_ observed:Date?=Date(timeIntervalSince1970:99),_ expires:Date?=Date(timeIntervalSince1970:129))->GolfWatchPresentation {
   GolfWatchPresentation(hole:hole,distance:distance,source:source,reachable:reachable,observedAt:observed,expiresAt:expires,now:now)
  }
  let fresh=display();precondition(fresh.fresh && fresh.hole==7 && fresh.distance==100 && fresh.sourceLabel=="SIMULATED")
  precondition(display(1,0).distance==0)
  precondition(display(1,nil).distance==nil && display(1,nil).hole==1)
  precondition(display(1,100,"OSM_PREVIEW").distanceContext=="Target · virtual start")
  for value in [Double.nan,Double.infinity,-1,2501] { precondition(display(1,value).distance==nil) }
  for value in [0,19] { precondition(display(value).hole==nil && display(value).distance==nil) }
  let offline=display(7,100,"SYNTHETIC",false);precondition(!offline.fresh && offline.hole==nil && offline.distance==nil && offline.statusLabel=="iPhone disconnected")
  let stale=display(7,100,"SYNTHETIC",true,Date(timeIntervalSince1970:69));precondition(stale.hole==nil && stale.distance==nil && stale.statusLabel=="Refresh on iPhone")
  precondition(display(7,100,"SYNTHETIC",true,Date(timeIntervalSince1970:101)).distance==nil)
  precondition(display(7,100,"SYNTHETIC",true,Date(timeIntervalSince1970:99),now).distance==nil)
  precondition(display(7,100,"STRACKA").distance==nil)
  let empty=display(nil,nil,"",true,nil,nil);precondition(!empty.fresh && !empty.hasObservation && empty.hole==nil && empty.distance==nil)
  print("Watch presentation: 16 freshness, source, missing-data and invalid-input scenarios PASS")
 }
}
