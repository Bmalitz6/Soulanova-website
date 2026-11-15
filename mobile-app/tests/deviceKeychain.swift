// Local synthetic Keychain test only. These keys are never enrolled or sent to any service.
import Foundation
import CryptoKit
import Security
@main struct DeviceKeychainTests {
 static func main() throws {
  let origin="https://golf-dev.soulanova.com",members=[UUID().uuidString,UUID().uuidString]
  func account(_ member:String)->String {SHA256.hash(data:Data(("rhkaerduobytsmezllpe\n"+origin+"\n"+member).utf8)).map{String(format:"%02x",$0)}.joined()}
  defer {for member in members{SecItemDelete([kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.soulanova.golf.development.enrollment.v1",kSecAttrAccount as String:account(member),kSecAttrSynchronizable as String:false] as CFDictionary)}}
  let a=SoulGolfTransientHTTPS();let first=try a.begin(origin:origin,until:Date().addingTimeInterval(240),development:true,scopeClass:"SCHEMA_FIXTURE",memberId:members[0]);a.clear()
  let b=SoulGolfTransientHTTPS();let next=try b.begin(origin:origin,until:Date().addingTimeInterval(240),development:true,scopeClass:"STRACKA_INTERNAL",memberId:members[0]);precondition(first==next);b.clear()
  let other=try b.begin(origin:origin,until:Date().addingTimeInterval(240),development:true,scopeClass:"SCHEMA_FIXTURE",memberId:members[1]);precondition(other != first);b.clear()
  let again=try a.begin(origin:origin,until:Date().addingTimeInterval(240),development:true,scopeClass:"SCHEMA_FIXTURE",memberId:members[0]);precondition(again==first);a.clear()
  do{_ = try a.begin(origin:"https://wrong.invalid",until:Date().addingTimeInterval(240),development:true,scopeClass:"SCHEMA_FIXTURE",memberId:members[0]);preconditionFailure()}catch{}
  print("4 synthetic local Keychain restart/account/source/host assertions PASS; no device/provider enrollment")
 }
}
