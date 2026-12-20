import Foundation
import Security

enum Keychain {
  private static func key(_ id: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: Bundle.main.bundleIdentifier ?? "CardArena",
      kSecAttrAccount as String: id,
    ]
  }
  static func load<T: Decodable>(_ type: T.Type, _ id: String) -> T? {
    var query = key(id)
    query[kSecReturnData as String] = true
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
      let data = item as? Data
    else { return nil }
    return try? JSONDecoder().decode(type, from: data)
  }
  static func save<T: Encodable>(_ value: T, _ id: String) throws {
    let data = try JSONEncoder().encode(value)
    let query = key(id)
    let attrs: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
    ]
    var status = SecItemUpdate(query as CFDictionary, attrs as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(query.merging(attrs) { _, new in new } as CFDictionary, nil)
    }
    if status != errSecSuccess { throw Problem("Unlock your phone to save your sign-in.") }
  }
  static func remove(_ id: String) { SecItemDelete(key(id) as CFDictionary) }
}
