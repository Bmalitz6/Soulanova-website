import Foundation

func fail(_ message:String)->Never { fputs("FAIL: \(message)\n",stderr);exit(1) }
struct Case:Decodable {
    let name:String
    let accept:Bool
    let message:[String:AnyCodable]
    let expected:Expected
}
struct Expected:Decodable {
    let now:Int64,afterSequence:Int64,afterPairRevision:Int64,afterRoundRevision:Int64
    let ownerMember,watchScope,pairingBindingSHA256:String
    let seen:[String]
    let allowIdenticalRetry:Bool?
}
struct AnyCodable:Decodable {
    let value:Any
    init(from decoder:Decoder)throws {
        let c=try decoder.singleValueContainer()
        if let v=try? c.decode(String.self){value=v}
        else if let v=try? c.decode(Int64.self){value=v}
        else if let v=try? c.decode(Double.self){value=v}
        else if let v=try? c.decode(Bool.self){value=v}
        else if let v=try? c.decode([String:AnyCodable].self){value=v.mapValues(\.value)}
        else if let v=try? c.decode([AnyCodable].self){value=v.map(\.value)}
        else if c.decodeNil(){value=NSNull()}
        else{throw DecodingError.dataCorruptedError(in:c,debugDescription:"unsupported fixture value")}
    }
}
struct Input:Decodable {let caDERBase64:String;let caSHA256:String;let cases:[Case]}
guard CommandLine.arguments.count==2,let bytes=try? Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[1])),
      let input=try? JSONDecoder().decode(Input.self,from:bytes),let ca=Data(base64Encoded:input.caDERBase64),
      ca.base64EncodedString()==input.caDERBase64 else{fail("fixture-invalid")}
var failures=[String]()
for item in input.cases {
    let message=item.message.mapValues(\.value)
    let value=GolfDirectCacheWatchV3.decode(message,caDER:ca,caSHA256:input.caSHA256,
        ownerMember:item.expected.ownerMember,watchScope:item.expected.watchScope,
        pairingBinding:item.expected.pairingBindingSHA256,now:item.expected.now,
        afterSequence:item.expected.afterSequence,afterPairRevision:item.expected.afterPairRevision,
        afterRoundRevision:item.expected.afterRoundRevision,seen:Set(item.expected.seen),allowIdenticalRetry:item.expected.allowIdenticalRetry ?? false)
    if (value != nil) != item.accept {failures.append(item.name);continue}
    if let value, value.holes.count != 18 || value.holes.map(\.number) != Array(1...18) || value.roundId != "round-fixture" {
        failures.append("accepted-facts-\(item.name)")
    }
}
if failures.isEmpty {print("PASS: \(input.cases.count) V3 Watch verifier cases")}
else {fail(failures.joined(separator:","))}
