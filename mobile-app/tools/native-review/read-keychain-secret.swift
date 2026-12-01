import Foundation
import LocalAuthentication
import Security

let context = LAContext()
context.interactionNotAllowed = true
let query: [String: Any] = [
  kSecClass as String: kSecClassGenericPassword,
  kSecAttrService as String: "com.soulanova.development-native-review.v1",
  kSecAttrAccount as String: "development-review-signing-key-passphrase",
  kSecReturnData as String: true,
  kSecUseAuthenticationContext as String: context,
]
var result: CFTypeRef?
let status = SecItemCopyMatching(query as CFDictionary, &result)
guard status == errSecSuccess, let data = result as? Data, !data.isEmpty else {
  fputs("REVIEW_SIGNING_KEYCHAIN_UNAVAILABLE_\(status)\n", stderr)
  exit(2)
}
FileHandle.standardOutput.write(data)
