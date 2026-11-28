import Foundation
import CoreFoundation

/// Canonical text bridge for course/tee identifiers. The wire contract uses
/// strings, while the encrypted cache selection retains its original JSON type.
enum SoulGolfSourceID {
    private static let maximumSafeInteger: Double = 9_007_199_254_740_991

    static func canonicalText(_ value: Any?) -> String? {
        guard let value else { return nil }
        if let text = value as? String {
            guard !text.isEmpty, text.utf8.count <= 150,
                  text.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil else { return nil }
            return text
        }
        guard let number = value as? NSNumber,
              CFGetTypeID(number) != CFBooleanGetTypeID(),
              number.doubleValue.isFinite,
              number.doubleValue.rounded(.towardZero) == number.doubleValue,
              abs(number.doubleValue) <= maximumSafeInteger else { return nil }
        let text = String(number.int64Value)
        return text.range(of: "^[-A-Za-z0-9_:]{1,150}$", options: .regularExpression) != nil ? text : nil
    }

    static func encodedJSON(_ value: Any?) -> String? {
        guard let value,
              let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .sortedKeys]),
              data.count <= 512 else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func canonicalText(fromJSON json: String?) -> String? {
        guard let json, json.utf8.count <= 512,
              let data = json.data(using: .utf8),
              let value = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]),
              encodedJSON(value) == json else { return nil }
        return canonicalText(value)
    }

    /// Resolve a stored course/tee selection against normalized source rows at
    /// the V3 string-ID boundary. The encrypted source keeps its original JSON
    /// types and hash; only comparison uses the shared canonical ID form.
    /// Ambiguous numeric/string aliases fail closed instead of selecting one.
    static func uniqueSelectionIndex(
        courseValues: [Any?],
        teeValues: [Any?],
        selectedCourseJSON: String,
        selectedTeeJSON: String,
        courseID: String,
        teeID: String
    ) -> Int? {
        guard courseValues.count == teeValues.count,
              canonicalText(fromJSON: selectedCourseJSON) == courseID,
              canonicalText(fromJSON: selectedTeeJSON) == teeID else { return nil }
        var found: Int?
        for index in courseValues.indices {
            guard canonicalText(courseValues[index]) == courseID,
                  canonicalText(teeValues[index]) == teeID else { continue }
            guard found == nil else { return nil }
            found = index
        }
        return found
    }
}
