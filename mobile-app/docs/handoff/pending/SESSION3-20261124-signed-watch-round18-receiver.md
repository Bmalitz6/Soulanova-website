# Session 3 pending update — signed Watch round-18 receiver

Date: 2026-11-24

## Implementation

- `a7091cb` adds the Session 5 `upsertRound18` receiver. The Watch validates the pinned ECDSA signature, exact schema, recipient/member/pair/round/course/tee bindings, revisions, ordered 18-hole digest, source hashes, attribution, empty asset references and all applicable expiry deadlines before displaying facts.
- `c0aa153` adds the matching default-off JavaScript transport adapter. It rechecks the current member, active round, selection and verified paired-Watch recipient before sending through the existing reachable-only native `sendMessage` bridge.
- `7f3be95` keeps the legacy one-hole 120-second pairing-challenge rule, while allowing a signed round-18 permission to use its own pair validity deadline and recipient/revision binding.
- Accepted facts populate the existing 18-hole Watch card; Watch scoring continues through the existing independent encrypted event journal and phone-sync path. Licensed course facts remain in volatile Watch memory and are cleared at expiry or invalidation. The synthetic route remains separate.
- The receiver rejects any asset references. It does not claim or display licensed illustrations.
- Also corrected round-history putt projections so played holes contribute recorded putts, unknown remains distinct from zero, and duplicate/count mismatches in cloud readback are explicit while local records remain intact.

## Validation

- Focused receiver/history tests: 17/17 (signed receiver cases, sender adapter, history and readback projections).
- Full mobile test suite: 995/995 passed.
- TypeScript: `npx tsc --noEmit` passed.
- Expo lint: passed.
- Swift frontend parse and the Swift signature-fixture receiver harness: passed.
- `git diff --check`: passed.
- Native Xcode archive was not produced. The attempted simulator build stops at the Watch asset catalog with `Assets.xcassets: error: The stickers icon set, app icon set, or app icon stack named "AppIcon" did not have any applicable content.`

## Readiness and limitations

- No physical Watch test, real Stony Ford transfer, provider call, device mutation, deployment or Production change occurred.
- Licensed Watch transfer remains default-off. Session 5's contract notes that real issuance is still blocked by missing verified attribution and Session 4's trusted `roundValidUntil`; the route flags are disabled. This implementation does not bypass those gates.
- Current replay high-water and digest tracking are in Watch process memory. The scorecard facts themselves remain volatile as required. Cross-process replay protection is not claimed; a durable non-course anti-replay checkpoint or a server-backed receiver freshness check needs an explicit contract decision before claiming replay rejection across Watch process restarts.
- An end-to-end issuer client that obtains the challenge and signed permission is not included here. The adapter accepts only an already signed permission and forwards it to the native verifier. Existing issuer contract still requires mobile challenge retrieval and enrolled-phone proof generation before this adapter can be called.
- No signed Development candidate exists because the native archive build is blocked by the Watch `AppIcon` catalog error.

## Handoff reconciliation

The shared master lock was acquired read-only. Canonical handoff SHA-256 is `7053d52da444af12824f3fa312d3c3bd5c5b9a6faf8918df39514cc5cdb05543`, while the latest Session 3 receipt records `df371efe5c4ef5568743c5b39456eaf4defad0aeaa1f7cadc922626d0fc5037a`. Because the canonical file hash/mtime do not match the receipt, this append-only pending update is preserved instead of editing the master.
