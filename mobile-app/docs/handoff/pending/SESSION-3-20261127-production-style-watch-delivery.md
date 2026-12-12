# Session 3 — automatic SoulGolf Watch delivery

Date: 2026-11-27

## Implementation

- Source commit: `da98dbb484512274f97d47447f4bc2dff1272456` (`Add automatic bounded SoulGolf Watch delivery`).
- An eligible, authenticated, account-synced Stony Ford round now starts V3 authorization automatically from the active round identity. Authorization does not wait for Watch reachability or a Development preview receipt.
- A volatile coordinator retains only round selectors and signed authorization/proof metadata. It does not hold course rows, persist a delivery queue, or use `transferUserInfo`, `transferFile`, or `applicationContext`.
- When WatchConnectivity reports the paired Watch reachable, the iPhone rereads the authorized encrypted cache in native code and sends the exact packet through reachable-only `WCSession.sendMessage`.
- Delivery retries are limited to three attempts with bounded backoff and reuse the exact authorization and cache snapshot. Authorization refresh is limited to two cycles and occurs only while the same eligible round and source remain valid. Round, member, course, tee, revision, pairing, entitlement, source, expiry, and ACK mismatches stop delivery.
- A reachability callback or iPhone foreground return resumes a pending direct attempt without requiring Resume again. A revision guard prevents an older asynchronous Watch status read from erasing a newer reachability callback.
- The Watch ACK is metadata-only and binds the signed authorization hash, sequence, course, tee, 18-hole digest, accepted/already-accepted result, and receipt time. The Watch accepts an identical retry idempotently and rejects changed data under the same sequence.
- The Watch reads licensed course data only from volatile memory and checks the hard minimum of all signed deadlines before display. Temporary reachability loss no longer clears still-valid data; expiry or identity/pairing invalidation clears it.
- Native code now reuses an existing valid signed device session and renews it only when verification fails. Member-facing status text reports preparation, waiting, sending, success, and failure in plain language.
- Existing real-data feature gates, owner/Development restrictions, signature checks, pairing/source bindings, and no-provider-call rules remain enabled. No diagnostic controls were added to member-facing Production screens.

## Validation

- Focused direct-cache/retry/native receiver tests: **17/17 PASS**.
- Full mobile suite: **1084/1084 PASS**.
- TypeScript: PASS.
- Expo lint: PASS.
- Swift parser (`swiftc -frontend -parse` on changed iOS/Watch Swift sources): PASS.
- `git diff --check`: PASS.
- Xcode simulator build did **not** complete. It stops at the existing Watch asset catalog error: `ios/SoulwalkWatch Watch App/Assets.xcassets: The stickers icon set, app icon set, or icon stack named "AppIcon" did not have any applicable content.` Xcode also reports Watch `__preview.dylib` link failures in the same build. No archive was produced.

## Service and release status

- Session 5 contract reviewed: `SESSION5_AUTO_WATCH_DELIVERY_BACKEND_CONTRACT_2026-11-27.md` in the Session 5 worktree.
- The contract confirms the metadata-only HTTPS challenge/authorization endpoints and direct-only Watch delivery. It also states the Development endpoints are currently closed (HTTP 423, `enabled=false`, `ownerApproved=false`) and that its handoff does not authorize route activation or deployment.
- Session 5 coordination was sent requesting review of the ACK identifier derivation and confirmation of the service boundary. No route was called, opened, or deployed by Session 3.
- The current native client remains hard-gated to the owner Development project, Development signer pins, and default-off V3 build flag. No Production endpoint, Production signer configuration, or Production authorization activation was established in this change. Therefore this is an automatic-flow implementation, **not Production-enabled delivery**.
- No app build/archive, installation, device operation, provider request, credit use, backend change, Production change, credential reset, pairing change, or member-data mutation was performed.
- Physical delivery is unverified. Latest handoff evidence remains owner-observed iPhone Build 60 readiness `READY`; paired Watch inventory previously reported Build 59 and no signed Stony Ford packet. No new device read was made.

## Remaining gates

1. Fix the existing Watch `AppIcon` catalog/build failure, then complete a signed iPhone + Watch build and archive checks.
2. Session 5 must confirm an always-available authenticated service configuration for the intended environment. Development V3 routes remain closed; the known prior route-attempt blocker is missing verified SSH host identity/access, and no attempt was made here. Production service availability/configuration is also unverified and must not be inferred from Development source code.
3. Establish the correct environment-specific signer pins and native service configuration before any non-owner Production release. Do not relax the current fail-closed gates to simulate this.
4. After a separately authorized Development runtime attempt, verify a physical signed ACK and Stony Ford display. Automated tests are not physical acceptance.
5. The direct-only permission boundary prohibits a durable licensed queue. If the Watch is unreachable until the signed authorization expires, the app can start a bounded new metadata authorization cycle while the same round/source remain eligible; it cannot promise delivery after process termination or retain a licensed packet for later background delivery.

The canonical master handoff was not edited because the shared lock/receipt reconciliation was unavailable in this worktree; this append-only pending report preserves the result.
