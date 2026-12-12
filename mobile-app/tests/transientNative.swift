import Foundation
@main struct TransientNativeTests {
 static func main() throws {
  let now=Date(timeIntervalSince1970:100),t=SoulGolfTransientHTTPS(now:{now})
  var checks=0
  for origin in ["http://fixture.invalid","https://localhost","https://user:pass@fixture.invalid","https://fixture.invalid/path","https://fixture.invalid?query=1","https://fixture.invalid#fragment"] {
   do {_ = try t.begin(origin:origin,until:now.addingTimeInterval(60),development:true);fatalError("Invalid origin accepted") } catch { checks += 1 }
  }
  do {_ = try t.begin(origin:"https://fixture.invalid",until:now.addingTimeInterval(60),development:false);fatalError("Release accepted")}catch{checks += 1}
  let key=try t.begin(origin:"https://fixture.invalid",until:now.addingTimeInterval(60),development:true);precondition(Data(base64Encoded:key)?.count==32);checks += 1
  var rejected=false;t.request(accessToken:"synthetic",body:"{\"memberId\":\"synthetic\"}",grantId:"DEMO-grant"){result in if case .failure = result { rejected=true }};precondition(rejected);checks += 1
  t.clear();rejected=false;t.request(accessToken:"synthetic",body:"{\"publicId\":\"DEMO-group\",\"requestId\":\"DEMO-request\"}",grantId:"DEMO-grant"){result in if case .failure = result { rejected=true }};precondition(rejected);checks += 1
  rejected=false;t.enroll(accessToken:"synthetic",pairingCode:"short"){result in if case .failure = result { rejected=true }};precondition(rejected);checks += 1
  print("Native transient: \(checks) origin, gate, enrollment, malformed input and clearing checks PASS; no network")
 }
}
