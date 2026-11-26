# Session 3 — Stable V3 renewal integration checkpoint

Date: 2026-11-25
Worktree: `Soulanova-Session3-Outline-Interruption-Review-2026-11-18/mobile-app`

## Contract reviewed

Read Session 5 commit `d58577d786f4c38b25467465bd6611bae8b46b80` contract `SESSION5_PROFILE_RENEWAL_AND_STABLE_V3_HANDOFF_2026-11-25.md` from the Session 5 checkout. It requires authenticated bearer requests to `https://golf-dev.soulanova.com/device/profile-renewal-v3` and `/session5/scorecard-watch-direct-v3`, system PKI hostname validation, exact signed source-envelope requests, existing Secure Enclave proof, one-use durable challenges, and protected storage of the verified signed profile/session. Course rows remain phone-to-Watch only.

## Session 3 source findings

- Start Round already creates/reads the authenticated `soulgolf-round-sync` revision before it publishes a round identity; the Watch V3 sender rejects `serverReady == false`.
- Direct Watch delivery already reads the encrypted phone cache and sends rows only through reachable `WCSession.sendMessage`; no backend course rows or persistent Watch queue are used.
- Native V3 transport in `native/SoulGolfDirectCacheWatchV3.swift` still requires port 8449, a custom CA leaf pin, and mTLS. It is incompatible with the new stable-host contract.
- `native/SoulGolfDeviceCacheAccess.swift` has no profile-renewal challenge/proof/response-verification flow, no protected V3 profile/session store, and no requirement that such a signed session exist before V3 authorization. Thus Start Round does not yet perform the requested existing-identity renewal.
- The V3 direct sender remains gated to the owner-field Development configuration. No real transfer was attempted.

## Validation and blockers

- Existing focused tests: `node --test tests/soulgolfDirectCacheWatchV3.test.mjs tests/soulgolfWatchDirectCacheV3.test.mjs` — 7/7 pass. These validate the existing V3 transport-independent protocol and do not validate the missing renewal client.
- Xcode Release simulator build was attempted. It stops in the embedded Watch asset catalog: `SoulwalkWatch Watch App/Assets.xcassets: The stickers icon set, app icon set, or icon stack named "AppIcon" did not have any applicable content.` No signed archive was produced and no new Swift integration was compiled.
- Session 5 contract says its stable-host renewal and V3 routes are not deployed/configured with runtime adapters and return `423 PROFILE_RENEWAL_UNAVAILABLE` when adapters are absent. No request was made and no backend was activated.
- No source files were changed or committed in this checkpoint; the partial transport experiment was reverted. Existing unrelated worktree changes were left untouched.

## Next steps

1. Implement the exact native renewal challenge/proof/response verifier and member/install-scoped protected storage, preserving the existing key, certificate, V2 signed source evidence, and original source expiry.
2. Gate V3 challenge/authorization on a fresh valid signed renewal session and use the fixed stable HTTPS host with system PKI; keep Watch rows direct and ephemeral.
3. Add tests for every signed binding, expiry, replay/no-retry, key/certificate continuity, and prohibition on course rows in HTTP bodies.
4. Restore the approved Watch AppIcon asset/build configuration, then run native compile and Development archive verification.
5. Session 4/5 must supply/activate their already-authorized Development runtime adapters before a physical authorization attempt; that activation/deployment is not performed here.

Physical Stony Ford Watch delivery remains unverified.

## Build 57 implementation completion — 2026-11-25

Implementation commits:

- `a88b580b2d4152ae27f594ed00388e09101104aa` — stable-host native renewal, signed profile/session validation and protected member/install-scoped storage; existing Secure Enclave identity retained; valid signed session required before V3 authorization; direct course-row delivery remains reachable-only `WCSession.sendMessage`.
- `570d05e03c3c50f50c71ecde7f43a0bc6b4c8385` — corrected the Hermes gate postflight to account for Hermes retaining the opposite-state validator literal. The selected marker is checked in Hermes and the effective gate is independently checked in the signed target Info.plist.

The later Session 5 runtime handoff at `SESSION5_BUILD57_STABLE_WATCH_V3_RUNTIME_HANDOFF_2026-11-25.md` (implementation `54d1d576980a0953b10f5f25a438a4c36700104a`) confirms the HTTP schema and native contract match. The stable Development gateway's handlers remain default-off: the protected runtime descriptor is not activated, so both endpoints are expected to return HTTP 423. No listener was started, deployment performed, HTTP request sent, STRACKA provider contacted, or credit used.

### Validation

- Focused V3, native Watch, cache, round and host tests: **25/25 passed**.
- Full mobile Node test suite: **1062/1062 passed**.
- Owner-field archive verifier tests: **17/17 passed**.
- `npx tsc --noEmit`: passed.
- `npx expo lint`: passed.
- iOS Release compile of the `mobileapp` workspace with embedded watchOS target: **BUILD SUCCEEDED**.
- Signed Development archive/postflight: **ARCHIVE SUCCEEDED**; source commit `570d05e03c3c50f50c71ecde7f43a0bc6b4c8385`; archive `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build57-570d05e.xcarchive`.
- Feature manifest SHA-256: `7d23329570bcd2c2d65548e823db5b682836c953eabbc12741ed88ef919c5eff`.
- iPhone and Watch bundle identifiers and build 57 verified. Code signatures are deep/strict valid for team `3TYC2X852W`; entitlements retain HealthKit and Development `get-task-allow`. Hermes is embedded and Expo Updates is disabled. V3 owner-field gate is enabled in both targets; licensed Watch V2 and real SoulFuel photo recognition are disabled.
- Watch AppIcon compilation succeeded using the existing `Soulanova-AppIcon-1024.png` asset. The earlier missing-AppIcon error came from a simulator-target build invocation, not a missing/incorrect brand asset.

### Remaining blocker and next steps

- This archive has not been installed and no physical Stony Ford Watch transfer has been performed.
- Session 5 runtime adapter code exists and is contract-compatible, but its gateway runtime descriptor remains default-off and the new package is not deployed. A separate owner authorization is required for the Development gateway package update and temporary route activation; then a separately approved device installation/field test is required.
- Until route activation and independently verified source-envelope acceptance, the stable service returns 423 and Build 57 cannot deliver real course rows. The phone cache, course rows and signed V2 source envelopes were not read by this build process.
- The archive process emitted existing Xcode dependency/run-script warnings; no signing, entitlement, native compile or postflight warning blocked verification.
