# Session 3 — Build 60 owner-only round readiness diagnostic

Date: 2026-11-27

## Implementation

- Source commit: `81832afbdc1ad186eeecbeaa234e8bf0c8712d26` (`Add owner-only round readiness diagnostic`).
- The Development owner-only diagnostic selects the authenticated member's persisted Stony Ford White round through the existing member-scoped native round reader, reads the encrypted pending score-event journal, and applies the existing V3 readiness predicate. It displays only course/tee, active/incomplete status, server revision validity, pending event count, and READY/NOT READY.
- “Refresh Readiness” performs another read only. It does not sync, register, create or change a round, change revisions, alter event IDs, or modify the encrypted journal.
- Readiness is unavailable unless the selected member session is valid and the app is in the owner Development configuration. Production and external TestFlight builds do not expose the diagnostic.
- Native read-only journal access does not create storage directories/files or Keychain material when data is absent. Existing write paths are unchanged.

## Validation and archive

- Focused readiness/native-storage tests: **44/44 PASS**.
- Full mobile suite: **1075/1075 PASS**.
- TypeScript, Expo lint, Development configuration preflight and `git diff --check`: PASS.
- Signed self-contained Development archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-RoundReadiness-Build60-81832af.xcarchive`.
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-RoundReadiness-Build60-81832af-feature-manifest.json`; SHA-256 `cafd05d745837de00930f6a420f594bcd393c12c33e7ad5e1bf4185a51e98155`.
- Embedded Hermes bundle SHA-256: `4c6835f82525157d459ae47ee17196f7c5e8719a390667aed07d73b01148e645`; archive postflight confirmed the diagnostic is embedded.
- iPhone `com.soulanova.wellness` and Watch `com.soulanova.wellness.watchkitapp` are Build 60, signed with existing Development team `3TYC2X852W`; strict signature and entitlement checks passed. Entitlements match Build 59. Development Supabase config and signer pin checks passed without revealing values. Hermes is embedded; Expo Updates/Metro dependency is disabled.
- Nonfatal Xcode SDK/deprecation, Swift concurrency, and always-run script phase warnings remain.

## Device and safety status

- Build 60 is **NOT INSTALLED**. No installation was authorized or attempted. Build 59 remains the last previously reported physical version; this task did not re-query the device.
- No physical readiness value has been read. The Stony Ford server revision validity and pending event count remain UNKNOWN; no readiness is claimed.
- No V3 route was activated or called. No provider request, backend change, Production change, data mutation, credential change, app reset, or pairing change occurred.

## Next step

After separate owner installation approval, install Build 60 in place on the iPhone while preserving its app container. The owner should open SoulGolf → Development tools → Round readiness and tap **Refresh Readiness**. Capture the sanitized result. Keep both V3 routes disabled unless the physical result is READY and the previously approved one-attempt conditions are still valid; no authorization request is part of this diagnostic.

## Owner-approved physical installation follow-up — 2026-11-27

- Reverified feature manifest SHA-256 `cafd05d745837de00930f6a420f594bcd393c12c33e7ad5e1bf4185a51e98155`, source `81832afbdc1ad186eeecbeaa234e8bf0c8712d26`, Build 60 metadata, iPhone/Watch bundle IDs, strict signatures, Development signing identity/team, and entitlements before installation.
- Physical iPhone 18 Pro Max UDID `00008160-00127D3E3690000A` reported Build 59 before installation. One in-place install succeeded. CoreDevice read back `com.soulanova.wellness` version 1.0.0/build 60 with `containerAccessible=true`. App launch succeeded; a physical screenshot showed Soulanova Home. No uninstall, data/container clear, account reset, credential change or pairing reset occurred. Container contents/member data were not inspected.
- Physical paired Apple Watch Ultra 3 UDID `00008310-0001029E3A60E01E` was listed as the paired physical watch. Watch app inventory could not establish a CoreDevice tunnel: `CoreDeviceError 4000` / `RemotePairingError 1001`, tunnel negotiation timeout. No direct Watch installation command was issued. Installed Watch build is therefore **UNKNOWN**; no pairing change or reset was attempted.
- The iPhone screenshot is on Home, not the readiness screen. CoreDevice has no supported touch action in this workflow. Owner must open SoulGolf → Development tools → **Watch Round Readiness · Development** and tap **Refresh Readiness** once, then provide the displayed sanitized result. No value was inferred: course/tee, active/incomplete, server revision validity, pending event count, and physical READY/NOT READY remain unobserved.
- No V3 route was activated or called; no provider call, backend/Production change, score/cache/journal/tombstone mutation, or additional installation occurred. Keep V3 routes disabled until the physical readout is READY and the separately approved one-attempt test is coordinated.

## Physical readiness and Watch compatibility follow-up — 2026-11-27

- Owner-observed physical Build 60 diagnostic screenshot reports: **Stony Ford Golf Course / White; active/incomplete Yes; server revision valid Yes; pending score events 0; READY.** This is the physical state displayed by the diagnostic; no exact revision value or account identifiers were exposed.
- Read-only CoreDevice inventory now connects to the paired physical Apple Watch Ultra 3 and reports `com.soulanova.wellness.watchkitapp` version 1.0.0/**Build 59**, container accessible. A fresh Watch screenshot shows SoulGolf foreground and the message “No signed Stony Ford round packet has been received from iPhone.” iPhone screenshot shows the Build 60 readiness diagnostic and remains awake.
- Build 59 Watch compatibility with Build 60 phone: source comparison from Build 59 commit `01848609ca8d311f723f8f882e156fbdf259706d` to Build 60 commit `81832afbdc1ad186eeecbeaa234e8bf0c8712d26` found no changes to the Watch UI (`ios/SoulwalkWatch Watch App/ContentView.swift`, `ios/SoulWalkWatchView.swift`), V3 transport (`native/SoulGolfDirectCacheWatchV3.swift`), or Watch receiver. Changes are the owner readiness screen plus phone-side read-only journal/vault support; the vault initializer preserves existing default behavior. Thus the installed Build 59 receiver remains wire-compatible with the Build 60 sender for this attempt; no Watch reinstall is indicated.
- Sanitized READY result has been sent to Session 5, with a request to verify routes remain closed, coordinate exactly one previously approved Development authorization attempt, and immediately close/verify both routes afterward even on failure. At handoff update time, no attempt outcome or Watch course receipt is yet reported. No provider/STRACKA call, deployment, Production change, device reset, or new installation occurred.

## Session 5 route-control result — 2026-11-27

- Session 5 read-only recheck reports Development gateway `/health` HTTP 200 and both `/device/profile-renewal-v3` and `/session5/scorecard-watch-direct-v3` HTTP 423. It did not open either route and made no authenticated V3 request/provider call.
- The single attempt is held by Session 5's strict gateway administration gate: it currently lacks an independently verified SSH host fingerprint, a known_hosts pin, and a usable/documented existing admin SSH username/key (and has no authenticated DigitalOcean API/console tool). It will not use an untrusted `ssh-keyscan` result or weaken host checking.
- Minimum owner prerequisite: in the authenticated DigitalOcean console for the Development gateway, obtain/confirm the server ED25519 host public-key fingerprint, and recover/provide access to the existing authorized Linux SSH username/key. Session 5 can then verify/pin the host with strict checking, enable only the two Development route descriptors, perform the one approved attempt, and immediately disable/recheck both routes even if the attempt fails. No new credential generation is requested.
- Physical Build 60 readiness is READY as recorded above; physical Watch remains Build 59 and foregrounded, source-compatible, but still shows no signed Stony Ford packet. No Watch delivery acceptance yet.
