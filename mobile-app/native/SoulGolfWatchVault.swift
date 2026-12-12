import Foundation
import Security
import CryptoKit

// Separate from user-owned score records. Protected, encrypted, excluded from backup.
// Caller uses only authenticated native subject hashes; no incoming storage paths.
final class SoulGolfWatchVault {
 enum Failure:Error{case closed}
 private let directory:URL,service:String
 private let lock=NSRecursiveLock()
 init(directory:URL,service:String,prepareStorage:Bool=true)throws{guard directory.isFileURL,!service.isEmpty else{throw Failure.closed};self.directory=directory;self.service=service;if prepareStorage{try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.protectionKey:FileProtectionType.complete,.posixPermissions:0o700]);var d=directory,v=URLResourceValues();v.isExcludedFromBackup=true;try d.setResourceValues(v)}else{let values=try directory.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey]);guard values.isDirectory==true,values.isSymbolicLink != true else{throw Failure.closed}}}
 private func key(createIfMissing:Bool)throws->SymmetricKey{let q:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"local-key",kSecAttrSynchronizable as String:false];var read=q;read[kSecReturnData as String]=true;read[kSecMatchLimit as String]=kSecMatchLimitOne;var item:CFTypeRef?;let status=SecItemCopyMatching(read as CFDictionary,&item);if status==errSecSuccess,let b=item as? Data,b.count==32{return SymmetricKey(data:b)};guard status==errSecItemNotFound,createIfMissing else{throw Failure.closed};let k=SymmetricKey(size:.bits256);var add=q;add[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly;add[kSecValueData as String]=k.withUnsafeBytes{Data($0)};guard SecItemAdd(add as CFDictionary,nil)==errSecSuccess else{throw Failure.closed};return k}
 private func url(_ id:String)throws->URL{guard id.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{throw Failure.closed};return directory.appendingPathComponent(id).appendingPathExtension("sealed")}
 static func subject(_ parts:[String])->String{SHA256.hash(data:Data(parts.joined(separator:"\n").utf8)).map{String(format:"%02x",$0)}.joined()}
 func put(_ bytes:Data,id:String)throws{lock.lock();defer{lock.unlock()};guard bytes.count<=2_000_000,let sealed=try AES.GCM.seal(bytes,using:key(createIfMissing:true),authenticating:Data(id.utf8)).combined else{throw Failure.closed};var file=try url(id);try sealed.write(to:file,options:[.atomic,.completeFileProtection]);try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path);var values=URLResourceValues();values.isExcludedFromBackup=true;try file.setResourceValues(values)}
 func get(_ id:String)throws->Data?{lock.lock();defer{lock.unlock()};let file=try url(id);guard FileManager.default.fileExists(atPath:file.path) else{return nil};let values=try file.resourceValues(forKeys:[.fileSizeKey,.isSymbolicLinkKey]);guard values.isSymbolicLink != true,(values.fileSize ?? Int.max)<=2_100_000 else{throw Failure.closed};let box=try AES.GCM.SealedBox(combined:Data(contentsOf:file));return try AES.GCM.open(box,using:key(createIfMissing:false),authenticating:Data(id.utf8))}
 func remove(_ id:String)throws{lock.lock();defer{lock.unlock()};let file=try url(id);if FileManager.default.fileExists(atPath:file.path){try FileManager.default.removeItem(at:file)}}
}
