import Foundation

func fail(_ value: String) -> Never { fputs("FAIL: \(value)\n", stderr); exit(1) }
func expect(_ value: Bool, _ label: String) { if !value { fail(label) } }

expect(SoulGolfSourceID.canonicalText(fromJSON: "123") == "123", "numeric-json-id")
expect(SoulGolfSourceID.canonicalText(fromJSON: "\"123\"") == "123", "string-json-id")
expect(SoulGolfSourceID.encodedJSON(Int64(123)) == "123", "numeric-source-encoding")
expect(SoulGolfSourceID.encodedJSON("123") == "\"123\"", "string-source-encoding")
expect(SoulGolfSourceID.encodedJSON(Int64(123)) != SoulGolfSourceID.encodedJSON("123"), "typed-selection-remains-distinct")
expect(SoulGolfSourceID.canonicalText(fromJSON: "true") == nil, "boolean-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "1.5") == nil, "fraction-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "9007199254740992") == nil, "unsafe-integer-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "\"bad/id\"") == nil, "unsafe-string-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "01") == nil, "noncanonical-json-rejected")
print("PASS: 10 source-ID canonicalization cases")
