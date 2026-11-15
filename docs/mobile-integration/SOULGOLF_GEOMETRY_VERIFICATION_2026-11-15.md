# Receipt-first geometry verification implementation

Implementation: `455ba9a` plus privacy follow-up `0b720fbafa288dddb334cc41a2bd64d6991accee`. This implements the preparation gates in the transaction reconciliation report. It cannot recover the expired November15 provider payload, establish its feature counts, explain provider billing, or demonstrate physical Otterkill rendering retrospectively.

## Implemented behavior

- `realCourseOutline.ts` validates documented per-hole `gpsItems`/`holeId` membership and coordinate arrays. It records GPS-array presence, source record counts by type, unsupported records and empty/degenerate paths in the same short-lived normalized RAM object. Missing GPS is accepted as scorecard-only, not geometry success. Invalid coordinates still reject; no missing source values or closing vertices are invented.
- `geometryCoverage.ts` counts accepted paths/coordinates and renderable holes, deduplicating source hole IDs across tees. Source records, coordinate paths and physical features are different; the UI explicitly labels counts rather than claiming one ring equals one physical green. Point-limit exclusions and unsupported-only data are distinct from missing GPS.
- `OwnerCourseDelivery` calls the host receipt callback after validation. The host atomically publishes the normalized group, automatically opens real Explore and selects the first supported mapped hole (otherwise the first source scorecard hole). There is no second manual navigation step and no Watch wait before opening the real view. A denied automatic route is reported without deleting otherwise valid RAM.
- `GeometryCoverageSummary` is visible in that real view: all five requested types, source-record and accepted-path counts, mapped/renderable unique holes, coordinates, unsupported records and original expiry. Scorecard-only/unusable data never substitutes OSM/demo graphics. Existing photography and preview/demo route are preserved.
- Watch diagnostics are owned by the host RAM snapshot, surviving Status unmount: verifying, awaiting acknowledgment, accepted, rejection/unavailable, or bounded timeout with receipt uncertainty. Results are tied to the exact selection/request sequence; a late ACK cannot overwrite a newer hole. The existing native wire contract, reference units and source/expiry rules are unchanged. Pure scalar metadata is detached before asynchronous waits so pending Watch/auth operations do not retain coordinate arrays. No Watch GPS or SoulWalk lease change.
- Received geometry/counts still clear on the original deadline, background/inactive, member/auth boundary, host exit or End Round. Ordinary Status-to-Explore navigation preserves them. While the member host remains mounted, a bounded enum/time diagnostic reports clearing instead of silently showing decorative data. These diagnostics retain no group IDs, coordinates, counters or tokens after clearing; no cross-account history is introduced.
- Dedicated Development backend diagnostics now allow only JSON classification, bounded declared byte length, strictly formatted hexadecimal correlation IDs when present and actual streamed byte counts/completion status. No response-body/full-header/token/cookie logging or course caching. The pinned Session4 proxy remains unchanged.

## Validation and limits

- 487/487 JavaScript tests; TypeScript and full Expo lint PASS.
- iOS and Android JavaScript exports PASS. No native build/install, new dependency, entitlement or signing change.
- Complete actual component/host flow uses only existing fictional canonical DTO fixtures: signed readiness is mocked, Receive calls are counted, the real validator runs, normalized receipt publishes, real Explore opens automatically before a deliberately delayed Watch reply, coverage text and SVG paths render, ACK/rejection updates, and background clearing reports its reason. Cases include full geometry, partial geometry with missing hole1, and scorecard-only data.
- Additional tests cover GPS absent/null/empty, unsupported GPS records, malformed/degenerate paths, renderer limits, multi-tee deduplication, 320/390/430 source layouts, original expiry, stale ACKs, bounded uncertain timeout, detached scalar Watch metadata and sanitized backend diagnostics. These fixtures are NOT actual Otterkill coverage or physical-device acceptance.
- The backend package hash manifest was refreshed for intentional committed wrapper changes; local and remote Linux hash/metadata/TLS fixture checks pass. Existing consumed final-attempt seal and private configuration were preserved; startup provider priming stays disabled. No STRACKA request or live grant was created.

## Next separately authorized physical verification

1. Review/reload the updated premium8084 candidate before authorizing a new lookup. The consumed current grant remains closed; this implementation does not authorize another request.
2. Only with a separately approved unused allowance and signed Delivery ready: press Receive once and keep SoulGolf foreground. Real Explore should open automatically; it must show either actual accepted paths/counts or the explicit scorecard-only/unusable-geometry result.
3. Read source-record/path counts and selected hole directly on the phone, verify visible outlines, then inspect the matching hole's Watch result and physical display within the original window. Accepted bridge reply is not proof of visible Watch graphics. Do not switch apps or reload to capture evidence; background still clears geometry under the existing policy.
4. End Round/expiry must clear data with an explicit reason. Do not retry/retrieve to compensate for an expired or unsupported payload. No success claim until these real observations are supplied.

Physical real-course rendering and real-hole Watch display remain open acceptance gates. The software path is instrumented to verify the next authorized outcome, including a legitimate response with no usable GPS geometry.

## Premium8084 integration confirmation

Session2 merged the mobile runtime/test changes in its own premium worktree while preserving initiallyOpen, owner-session resolver and approved artwork. It reports307/307 full tests,10/10 focused realGeometryVerification cases, TypeScript/lint/diff PASS. Those tests cover actual onReceipt-to-presentDelivered publication and real Explore opening before delayed Watch response, with full/scorecard/partial fixture data. Session3 independently verified nine runtime-helper hashes, served8084 module markers and the immediate receipt callback. No phone reload or provider request was performed; physical live-course/Watch acceptance remains unverified.
