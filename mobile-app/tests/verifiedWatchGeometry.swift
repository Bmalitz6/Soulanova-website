import Foundation
@main struct VerifiedGeometryTests {
 static func main(){
  let now=Date(timeIntervalSince1970:100),scope="DEV-synthetic-scope-123456"
  let packet:[String:Any] = ["schema":2,"type":"golf-verified-geometry-v2","sourceClass":"STRACKA_INTERNAL","scopeId":scope,"courseId":"1","teeId":"2","hole":7,"par":4,"distanceYards":NSNull(),"attribution":"SYNTHETIC SCHEMA TEST ONLY","observedAt":99000.0,"expiresAt":129000.0,"geometry":[["kind":"fairway","rings":[[[-80.0,35.0],[-79.999,35.0],[-79.999,35.001],[-80.0,35.0]]]]]]
  func decode(_ p:[String:Any],_ active:Bool=false,_ reachable:Bool=true,_ expected:String?=scope)->VerifiedGolfGeometry?{VerifiedGolfGeometry.decode(p,approvedScope:expected,courseId:"1",teeId:"2",reachable:reachable,activeWalk:active,now:now)}
  precondition(decode(packet)?.features.count==1)
  precondition(decode(packet,true)==nil);precondition(decode(packet,false,false)==nil);precondition(decode(packet,false,true,nil)==nil)
  for (key,value) in [("sourceClass","OSM_PREVIEW" as Any),("hole",19),("distanceYards",100.0),("expiresAt",99000.0),("observedAt",100001.0),("courseId","wrong"),("teeId","wrong"),("scopeId","wrong")] { var bad=packet;bad[key]=value;precondition(decode(bad)==nil) }
  var bad=packet;bad["geometry"]=[["kind":"invented","rings":[[[-80.0,35.0],[-79.0,35.0],[-79.0,36.0],[-80.0,35.0]]]]];precondition(decode(bad)==nil)
  print("Prepared verified Watch geometry: 13 scope/source/freshness/active-walk/missing-distance checks PASS; synthetic fixtures only")
 }
}
