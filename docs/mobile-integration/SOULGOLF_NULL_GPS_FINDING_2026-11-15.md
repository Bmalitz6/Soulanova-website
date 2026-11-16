# Verified Otterkill scorecard-only result

Owner physical iPhone8084 evidence at16:52 ET:18 holes,0/18 renderable, GPS array null, GPS records0, accepted paths0, every requested geometry-type counter0, scorecard-only warning. At16:54 the owner observed the explicit background/inactive clearing message. Preserve this as successful honest scorecard display and lifecycle enforcement, NOT successful real polygon integration.

## Provider vs implementation

Existing sanitized server records identify one exact combined detail response: upstream HTTP200, DETAIL_RESPONSE/DETAIL_FORWARDED at21:52:35.712977 UTC, auth1/search0/detail1.542327 bytes completed streaming. Downstream authenticated /course-once HTTP200 GOLF_RECEIVE_FORWARDED at21:52:35.718 UTC. Content type classified JSON; declared length and allowlisted provider request ID not recorded (null). Actual credit debit remains unconfirmed.

The phone diagnostic `gpsItemsState` is computed from the raw received JSON before GPS-type filtering. Explicit `null` is different from missing field or nonempty-but-unsupported array. An unsupported array would have state array and a positive GPS-record count. The native bridge passes the JSON string; the proxy and byte-count wrapper forward chunks without parsing or rewriting JSON. A focused real local TLS test now explicitly verifies a non-null GPS array is forwarded byte-for-byte. This pipeline does not omit polygons or change them to null.

Read-only public Swagger review confirms GET /courses/getCourseGroupDetail returns ScoringCourseGroupDto with root gpsItems array of GPSItemDto; documented GPSItemDto fields are holeId, gpsType, gpsCoordinate and nested shapes coordinate arrays. The only documented request selectors are PublicId, Slug and ScoreId; no IncludeGPS switch is exposed. Reachable child ScoringHoleDto has teeGPSCoordinate/approachGPSCoordinate/greenGPSCoordinate references, which are not polygon arrays or substitutes for measured green ranges. The public guide describes combined detail as scorecard+GPS+metadata. No documentation says every course must have populated shapes.

- Public schema: https://api.golfintelligence.com/swagger/v1/swagger.json
- Public guide: https://golfintelligence.com/docs/

Conclusion: the documented polygon field in this authorized response was null. No mapper-type or stream-transformation defect is supported by this evidence. This does NOT establish that all STRACKA Otterkill GPS coverage is absent, nor that no undocumented response fields contained other data; the raw response has expired and was not retained.

## Exact remaining provider-data blocker

A verified explanation/source for non-null Otterkill polygon GPS data is required: does publicId2FYFPX7Z have tee/fairway/green/bunker/water coverage, and why did the authorized Tester combined-detail response return gpsItems:null? Is coverage/entitlement or a different documented operation relevant? These are unanswered provider-data questions, not permission to probe the separate GPS endpoint or buy anything. No new provider contact, license request, course call or grant was initiated. Any later provider clarification must precede consideration of another paid test.

## Watch and lifecycle

The displayed `Open SoulGolf on your Watch, then send selected hole again` maps only to watch-unreachable (read-only status unreachable or native reachability race), not watch-rejected. No real-hole ACK was established; there is no evidence that the receiver parsed and rejected the data. The current source expired/cleared, so do not resend or download again. Existing basic Watch launch/connectivity/retention passes are preserved independently. A future valid source session would require a reachable Golf companion for its explicit metadata send, with active SoulWalk priority unchanged.

The16:54 clearing event has an owner-observed background reason and is expected RAM-only behavior, not an unexplained renderer loss. Do not extend retention or substitute decorative polygons.

Focused validation:17/17 tests PASS (real receive/display fixtures, explicit18-hole+null-GPS case with reference coordinates, and byte-preserving secure streaming/security tests). No runtime source, server config, app/native binary, enrollment, expiry or Production change was needed.
