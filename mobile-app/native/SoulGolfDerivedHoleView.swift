import Foundation
import CoreFoundation

// Native selected-hole projection. There is no imagery, provider request, JavaScript
// geometry input or deadline reset. Only a verified cache Read can create this body.
enum SoulGolfDerivedHoleView {
    typealias Core = SoulGolfDerivedWatchPermission
    enum Failure: Error { case invalid }
    struct Point: Codable, Equatable { let latitude, longitude: Double }
    struct Chain: Codable { let key, kind: String; let points: [Point] }
    struct View: Codable {
        let schemaVersion, publicId, roundId, sourceNormalizedSHA256, courseName: String
        let holeNumber, holeId, sourceRootHoleIndex: Int
        let sequence, originalFetchedAt, cacheExpiresAt: Int64
        let par, handicap: Int?
        let publishedDistance: Double?
        let publishedUnit: String
        let unitEvidence: String?
        let references: [String: Point]
        let chains: [Chain]
    }
    static let kinds: Set<String> = ["HoleBoundry","GreenTrace","FairwayTrace","BunkerTrace","WaterTrace","TeeboxTrace","CartpathTrace","WaterPath"]
    private static func number(_ v: Any?) -> Double? { guard let n = v as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), n.doubleValue.isFinite else { return nil }; return n.doubleValue }
    private static func integer(_ v: Any?) -> Int? { guard let n = number(v), n.rounded() == n, n >= 0, n <= 9_007_199_254_740_991 else { return nil }; return Int(n) }
    private static func point(_ value: Any?) -> Point? { guard let p = value as? [String:Any], Set(p.keys) == ["latitude","longitude"], let lat=number(p["latitude"]),let lon=number(p["longitude"]),abs(lat)<85,abs(lon)<=180 else{return nil};return Point(latitude:lat,longitude:lon) }
    private static func idJSON(_ v:Any?) -> String? { guard let v, !(v is NSNull), JSONSerialization.isValidJSONObject([v]),let b=try? JSONSerialization.data(withJSONObject:v,options:[.fragmentsAllowed,.sortedKeys]) else{return nil};return String(data:b,encoding:.utf8) }
    private static func fact(_ o:[String:Any],_ key:String)->Double?{number((o["facts"] as? [String:Any])?[key].flatMap{($0 as? [String:Any])?["value"]})}
    #if !os(watchOS)
    private static func ownerReviewedYards(read:SoulGolfDeviceCourseCache.Read,root:[String:Any])->Bool{
        guard read.record.publicId=="2XS4FGGP",read.record.fetchedAt==1795130336364,let selected=read.selection,let front=selected.frontTeeIdJSON,let back=selected.backTeeIdJSON,let cards=root["teeCards"] as? [[String:Any]] else{return false}
        let f=cards.filter{idJSON($0["courseId"])==selected.courseIdJSON&&idJSON($0["teeId"])==front},b=cards.filter{idJSON($0["courseId"])==selected.courseIdJSON&&idJSON($0["teeId"])==back}
        guard f.count==1,b.count==1,let color=f[0]["teeColorType"] as? String,b[0]["teeColorType"] as? String==color,let expected=["Blue":6548.0,"White":6148.0,"Red":5504.0][color],let fr=f[0]["holes"] as? [[String:Any]],let br=b[0]["holes"] as? [[String:Any]],fr.count==9,br.count==9 else{return false}
        let rows=fr+br,values=rows.compactMap{fact($0,"publishedDistance")},total=(number((f[0]["publishedDistance"] as? [String:Any])?["value"]) ?? .nan)+(number((b[0]["publishedDistance"] as? [String:Any])?["value"]) ?? .nan)
        return values.count==18&&values.allSatisfy{$0>0}&&values.reduce(0,+)==expected&&total==expected
    }
    static func make(read:SoulGolfDeviceCourseCache.Read,holeNumber:Int,roundId:String,sequence:Int64)throws->Data{
        guard (1...18).contains(holeNumber), sequence>0,roundId.range(of:"^[-A-Za-z0-9_:]{1,150}$",options:.regularExpression) != nil,
              let root=try JSONSerialization.jsonObject(with:read.normalized) as? [String:Any],root["publicId"] as? String==read.record.publicId,
              let holes=root["holes"] as? [[String:Any]],holes.count<=500 else{throw Failure.invalid}
        let candidates=holes.filter{integer($0["holeNumber"])==holeNumber};guard candidates.count==1,let hole=candidates.first,let holeId=integer(hole["holeId"]),holeId>0,let index=integer(hole["sourceRootHoleIndex"]) else{throw Failure.invalid}
        var chosen=hole
        if let cards=root["teeCards"] as? [[String:Any]],let selection=read.selection {
            let wanted=holeNumber<=9 ? selection.frontTeeIdJSON ?? selection.teeIdJSON : selection.backTeeIdJSON ?? selection.teeIdJSON
            let matched=cards.filter{idJSON($0["courseId"])==selection.courseIdJSON && idJSON($0["teeId"])==wanted}
            if matched.count==1,let rows=matched[0]["holes"] as? [[String:Any]] {
                let row=rows.filter{integer($0["holeId"])==holeId&&integer($0["canonicalHoleNumber"])==holeNumber};if row.count==1{chosen=row[0]}
            }
        }
        let rawPar=fact(chosen,"par") ?? fact(hole,"par"),rawHandicap=fact(chosen,"handicapAllocation") ?? fact(hole,"handicapAllocation"),rawDistance=fact(chosen,"publishedDistance") ?? fact(hole,"publishedDistance")
        let par=rawPar.flatMap{$0.rounded()==$0&&(1...10).contains($0) ? Int($0):nil},handicap=rawHandicap.flatMap{$0.rounded()==$0&&(1...18).contains($0) ? Int($0):nil}
        var references:[String:Point]=[:]
        for (field,role) in [("tee","tee-reference"),("green","green-reference"),("approach","approach-reference")] {
            if let p=point(((chosen["references"] as? [String:Any])?[field] as? [String:Any])?["point"]) ?? point(((hole["references"] as? [String:Any])?[field] as? [String:Any])?["point"]){references[role]=p}
        }
        for m in hole["markers"] as? [[String:Any]] ?? [] {guard let role=m["role"] as? String,["green-front","green-center","green-back","tee","approach"].contains(role),let p=point(m["point"]) else{continue};guard references[role]==nil else{throw Failure.invalid};references[role]=p}
        guard let source=hole["geometry"] as? [[String:Any]],source.count<=256 else{throw Failure.invalid};var chains:[Chain]=[],total=0
        for g in source {guard let key=g["key"] as? String,key.utf8.count<=200,let kind=g["sourceType"] as? String,kinds.contains(kind),let values=g["points"] as? [Any],(2...4096).contains(values.count) else{throw Failure.invalid};let points=values.compactMap(point);total+=points.count;guard points.count==values.count,total<=16384 else{throw Failure.invalid};chains.append(Chain(key:key,kind:kind,points:points))}
        guard Set(chains.map(\.key)).count==chains.count else{throw Failure.invalid}
        let name=(root["name"] as? String).flatMap{$0.utf8.count<=300 ? $0:nil} ?? "Course"
        let view=View(schemaVersion:"soulgolf.derived-watch-hole-view.v1",publicId:read.record.publicId,roundId:roundId,sourceNormalizedSHA256:read.record.normalizedSHA256,courseName:name,holeNumber:holeNumber,holeId:holeId,sourceRootHoleIndex:index,sequence:sequence,originalFetchedAt:read.record.fetchedAt,cacheExpiresAt:read.record.expiresAt,par:par,handicap:handicap,publishedDistance:rawDistance.flatMap{(0.0...2000.0).contains($0) ? $0:nil},publishedUnit:ownerReviewedYards(read:read,root:root) ? "yards-owner-reviewed":"provider-unconfirmed",unitEvidence:ownerReviewedYards(read:read,root:root) ? "OWNER-STONY-TEE-YARDS-20261119-2028":nil,references:references,chains:chains)
        let data=try JSONEncoder().encode(view);guard data.count<=1_048_576 else{throw Failure.invalid};return data
    }
    #endif
    static func decode(_ data:Data,context:Core.Context,permission:Core.Permission)throws->View{
        guard data.count<=1_048_576,let o=try JSONSerialization.jsonObject(with:data) as? [String:Any],Set(o.keys).isSubset(of:["schemaVersion","publicId","roundId","sourceNormalizedSHA256","courseName","holeNumber","holeId","sourceRootHoleIndex","sequence","originalFetchedAt","cacheExpiresAt","par","handicap","publishedDistance","publishedUnit","unitEvidence","references","chains"]) else{throw Failure.invalid}
        let v=try JSONDecoder().decode(View.self,from:data)
        guard context.now>=context.lastTrustedTime,context.now<permission.validUntil,context.now<context.accessValidUntil,context.now<context.pairAuthorizationUntil,context.now<context.cacheExpiresAt,context.pairingActive,!context.revoked,!context.terminated,v.schemaVersion=="soulgolf.derived-watch-hole-view.v1",v.publicId==context.publicId,v.roundId==context.roundId,v.sourceNormalizedSHA256==context.sourceNormalizedSHA256,v.holeNumber==context.selection.holeNumber,v.holeId==context.selection.holeId,v.sourceRootHoleIndex==context.selection.sourceRootHoleIndex,v.sequence==permission.sequence,v.originalFetchedAt==context.originalFetchedAt,v.cacheExpiresAt==context.cacheExpiresAt,v.courseName.utf8.count<=300,v.par.map({(1...10).contains($0)}) ?? true,v.handicap.map({(1...18).contains($0)}) ?? true,v.publishedDistance.map({$0.isFinite&&(0...2000).contains($0)}) ?? true,(v.publishedUnit=="provider-unconfirmed"&&v.unitEvidence==nil || v.publishedUnit=="yards-owner-reviewed"&&v.unitEvidence=="OWNER-STONY-TEE-YARDS-20261119-2028"&&context.publicId=="2XS4FGGP"&&context.originalFetchedAt==1795130336364),
              Set(v.references.keys).isSubset(of:["tee-reference","green-reference","approach-reference","green-front","green-center","green-back","tee","approach"]),v.references.values.allSatisfy({$0.latitude.isFinite&&$0.longitude.isFinite&&abs($0.latitude)<85&&abs($0.longitude)<=180}),Set(v.chains.map(\.key)).count==v.chains.count else{throw Failure.invalid}
        for c in v.chains{guard kinds.contains(c.kind),c.key.utf8.count<=200,c.points.count>=2,c.points.allSatisfy({$0.latitude.isFinite&&$0.longitude.isFinite&&abs($0.latitude)<85&&abs($0.longitude)<=180}) else{throw Failure.invalid}}
        // Reject unknown nested keys before accepting a permitted view; raster/URL payloads have no path.
        for raw in o["chains"] as? [[String:Any]] ?? [] {guard Set(raw.keys)==["key","kind","points"] else{throw Failure.invalid};for p in raw["points"] as? [[String:Any]] ?? [] {guard Set(p.keys)==["latitude","longitude"] else{throw Failure.invalid}}}
        for p in (o["references"] as? [String:[String:Any]] ?? [:]).values {guard Set(p.keys)==["latitude","longitude"] else{throw Failure.invalid}}
        try Core.validatePayloadBounds(data,chainPointCounts:v.chains.map{$0.points.count},permission:permission);return v
    }
}
