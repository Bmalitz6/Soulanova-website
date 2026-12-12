# Session 3 — Build 71 Readiness Predicate Correction

Date: 2026-11-29

## Finding

Watch recovery and V3 intent eligibility use the member-owned round ID, Stony Ford provider ID `2XS4FGGP`, active/incomplete status, and `isPhoneRoundServerReady` (including account revision and queued-event requirements). The owner readiness diagnostic applied an extra `courseName`/`teeName` regex filter before matching the selected round ID. Consequently, it could report NOT READY/Unavailable even after recovery had restored and armed the exact eligible round. This was a selected-course/tee identity-vs-display-label mismatch; the label strings are presentation fields and are not the provider identity.

When the host has a selected Stony Ford identity, readiness now selects by exact member-scoped round ID and exact course/tee IDs (normalizing numeric IDs only with `String` at comparison). It then reports the same active/incomplete, server revision, pending score-event, and shared readiness predicate. A mismatched identity still fails closed. The unselected fallback retains its existing Stony Ford White display-name selection.

## V3 snapshot relationship

The readiness panel does not gate snapshot preparation. `setIntent` immediately invokes the coordinator's preparation handler; the host handler checks app foreground, current member/round/course/tee/revision, server readiness, Development gate and authenticated session, then calls the native encrypted-cache snapshot. `cache_snapshot_verified` is emitted only after the native snapshot returns its digest. Thus fixing the panel discrepancy does not itself establish that the native snapshot passed.

The supplied physical evidence contains no `cache_snapshot_verified` or V3 request event. It therefore does not establish native snapshot success or a specific native rejection. No latest device diagnostic was available in this change to distinguish an earlier preflight gate from native snapshot rejection. The physical V3 gate remains a successful native cache snapshot using the existing authorized evidence; only after that can signed authorization/network delivery proceed.

## Change and validation

- Updated `ownerRoundReadiness` to match a selected round by exact round/course/tee identity before any display-label fallback.
- Passed the current same-member Stony Ford identity IDs into the owner-only Development readiness diagnostic.
- Added a regression using provider display labels `STONY FORD · OWNER CACHE` and `WHT`; confirms Watch recovery and V3 intent are eligible, readiness reports READY with zero pending events and valid revision, and course/tee ID mismatches remain NOT READY.
- Focused readiness, recovery, intent, scoring, native snapshot, and V3 tests: **42/42 passed**.
- `npx tsc --noEmit`: passed.
- `git diff --check`: passed.
- No gateway activation, provider request, data mutation, archive, or installation was performed.

## Remaining physical gate

The owner need not repeat the course-navigation cycle. The source correction resolves the diagnostic selector mismatch. The next acceptance evidence is a fresh sanitized Build 71 readiness result and V3 diagnostic stage from an already-open Development diagnostic: READY followed by `cache_snapshot_verified`, or the current exact preflight/native failure category. Do not activate the gateway until local snapshot verification succeeds.
