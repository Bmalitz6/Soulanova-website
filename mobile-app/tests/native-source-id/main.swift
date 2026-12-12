import Foundation

func fail(_ value: String) -> Never { fputs("FAIL: \(value)\n", stderr); exit(1) }
func expect(_ value: Bool, _ label: String) { if !value { fail(label) } }

expect(SoulGolfSourceID.canonicalText(fromJSON: "123") == "123", "numeric-json-id")
expect(SoulGolfSourceID.canonicalText(fromJSON: "\"123\"") == "123", "string-json-id")
expect(SoulGolfSourceID.encodedJSON(Int64(123)) == "123", "numeric-source-encoding")
expect(SoulGolfSourceID.encodedJSON("123") == "\"123\"", "string-source-encoding")
expect(SoulGolfSourceID.encodedJSON(Int64(123)) != SoulGolfSourceID.encodedJSON("123"), "typed-selection-remains-distinct")
expect(SoulGolfSourceID.canonicalText(Int64(901)) == "901", "numeric-provider-hole-id-canonicalizes-for-v3")
expect(SoulGolfSourceID.canonicalText("901") == "901", "text-provider-hole-id-remains-stable")
expect(SoulGolfSourceID.canonicalText(Int64(9_007_199_254_740_992)) == nil, "unsafe-numeric-hole-id-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "true") == nil, "boolean-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "1.5") == nil, "fraction-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "9007199254740992") == nil, "unsafe-integer-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "\"bad/id\"") == nil, "unsafe-string-rejected")
expect(SoulGolfSourceID.canonicalText(fromJSON: "01") == nil, "noncanonical-json-rejected")
let selectedCourse = SoulGolfSourceID.encodedJSON("501")!
let selectedTee = SoulGolfSourceID.encodedJSON(Int64(4))!
let courseRows: [Any?] = [Int64(501), Int64(501), Int64(501), Int64(501), Int64(501), Int64(501)]
let teeRows: [Any?] = ["1", "2", "3", "4", "5", "6"]
expect(SoulGolfSourceID.uniqueSelectionIndex(courseValues: courseRows, teeValues: teeRows,
      selectedCourseJSON: selectedCourse, selectedTeeJSON: selectedTee,
      courseID: "501", teeID: "4") == 3, "mixed-typed-six-tee-cache-selection")
expect(SoulGolfSourceID.uniqueSelectionIndex(courseValues: courseRows, teeValues: teeRows,
      selectedCourseJSON: selectedCourse, selectedTeeJSON: selectedTee,
      courseID: "501", teeID: "7") == nil, "unknown-tee-rejected")
expect(SoulGolfSourceID.uniqueSelectionIndex(courseValues: [Int64(501), "501"], teeValues: [4, "4"],
      selectedCourseJSON: selectedCourse, selectedTeeJSON: selectedTee,
      courseID: "501", teeID: "4") == nil, "ambiguous-typed-alias-rejected")
expect(SoulGolfSourceID.uniqueSelectionIndex(courseValues: [Int64(501)], teeValues: [4],
      selectedCourseJSON: selectedCourse, selectedTeeJSON: selectedTee,
      courseID: "502", teeID: "4") == nil, "requested-course-mismatch-rejected")
expect(SoulGolfSourceID.encodedJSON(Int64(501)) != SoulGolfSourceID.encodedJSON("501"), "source-json-types-remain-distinct")
print("PASS: 18 source-ID and V3 selection cases")
