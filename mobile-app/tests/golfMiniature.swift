import Foundation
@main struct GolfMiniatureTests {
 static func main(){
  let now=Date(timeIntervalSince1970:100), observed=Date(timeIntervalSince1970:99),expiry=Date(timeIntervalSince1970:129)
  let ring=[GolfMiniature.Point(x:0,y:0),.init(x:10,y:0),.init(x:5,y:10),.init(x:0,y:0)]
  func miniature(_ kind:String="fairway",_ points:[GolfMiniature.Point]?=nil,_ hole:Int=7,_ timestamp:Date?=nil,_ deadline:Date?=nil,_ id:String="DEMO:test")->GolfMiniature{GolfMiniature(fixtureID:id,hole:hole,width:10,height:10,features:[.init(kind:kind,rings:[points ?? ring])],observedAt:timestamp ?? observed,expiresAt:deadline ?? expiry)}
  func display(_ source:String="SYNTHETIC",_ reachable:Bool=true,_ date:Date?=nil)->GolfWatchPresentation{GolfWatchPresentation(hole:7,distance:100,source:source,reachable:reachable,observedAt:observed,expiresAt:expiry,now:date ?? now)}
  precondition(miniature().usable(for:display()))
  precondition(!miniature().usable(for:display("OSM_PREVIEW")))
  precondition(!miniature().usable(for:display("STRACKA")))
  precondition(!miniature().usable(for:display("SYNTHETIC",false)))
  precondition(!miniature().usable(for:display("SYNTHETIC",true,expiry)))
  precondition(!miniature("fairway",nil,8).usable(for:display()))
  precondition(!miniature("fairway",nil,7,now).usable(for:display()))
  precondition(!miniature("fairway",nil,7,nil,expiry.addingTimeInterval(1)).usable(for:display()))
  precondition(!miniature("fairway",nil,7,nil,nil,"REAL:unapproved").usable(for:display()))
  precondition(!miniature("invented").usable(for:display()))
  precondition(!miniature("fairway",Array(ring.dropLast())).usable(for:display()))
  precondition(!miniature("fairway",[.init(x:0,y:0),.init(x:Double.nan,y:0),.init(x:0,y:10),.init(x:0,y:0)]).usable(for:display()))
  print("Watch miniature: 12 source, identity, geometry, time and disconnect checks PASS")
 }
}
