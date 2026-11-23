# Session 3 — Synthetic Watch V2 physical-test preparation

**Timestamp:** 2026-11-23 22:20 UTC
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
**Branch:** `codex/session3-outline-interruption-review-2026-11-18`
**Base before this work:** `bb3ad2f2f1615f2aeda0c6ed40fd8c1e1680fcab`
**Canonical handoff:** append-only update requested; recheck canonical hash/ledger and acquire the shared lock before incorporation.

## Result

**Synthetic Development sender isolation: PASS at source/test level. Immediate physical-test readiness on the installed Build 33: NO.** Build 33 predates the receiver and synthetic UI in commit `397517bba1e830a034f0c0bece8463d833ec4961`; physical testing requires a new owner-field Development iPhone + Watch archive and in-place installation. No build or installation was performed here.

The synthetic path uses the separate `soulgolf.watch.scorecard.v2` message, `SYNTHETIC_FIXTURE` source class and `SYNTHETIC_TEST_ONLY` permission. Development-only sender and Watch navigation are gated by `__DEV__ || ownerFieldTestEnabled`. The licensed issuer uses a separate message type and native method (`soulgolf.scorecard-watch.v2` / `sendLicensedGolfScorecardV2`), requires the owner-field flag plus `SoulGolfLicensedScorecardWatchV2Enabled == true`, and remains default-off. The synthetic preview does not call Session 5's issuer, consume its monotonic sequence, access a course cache, or request provider data.

To prevent synthetic data from being used as a carrier for licensed facts, this change allow-lists one exact fictional course, tee, and 18-hole par/distance fixture at the JS sender, iPhone native send gate, and Watch in-memory receiver. Modified caller-supplied course labels/values (including Stony Ford), identities, permission scope, par or yardage are rejected before transport/receiver acceptance. The Watch stores the synthetic snapshot in volatile receiver state only; no durable queue or licensed vault path was added. Build 33's pairing enrollment implementation and source path were not modified. Existing physical Build 33 pairing remains the previously owner-confirmed baseline; pairing was not re-run.

## Changes and commits

This pending entry accompanies the implementation commit to be created from the following targeted files only:

- `mobile-app/soulgolf/watchScorecardV2Native.tsx`
- `mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift`
- `watchos/WorkoutTimeline.swift`
- `mobile-app/tests/watchScorecardV2.test.mjs`
- `mobile-app/tests/native-scorecard-watch-v2/main.swift`
- `mobile-app/tests/licensedWatchScorecardV2.test.mjs`
- `mobile-app/tests/soulgolfWatchDemo.test.mjs`
- `mobile-app/tests/soulgolfWatchFieldNavigation.test.mjs`
- `mobile-app/tests/ownerFieldTestBuildEnv.test.mjs`
- `mobile-app/tests/soulgolfTouchTarget.test.mjs`
- `mobile-app/tools/owner-field-test-build-env.mjs`

The synthetic sender now rejects non-fixture values before reading Watch identity or sending. Native iPhone and Watch validators enforce the fixed fictional values. A Swift harness decodes all 18 ordered synthetic packets, rejects a Stony Ford label and wrong Watch identity, and checks reset/replay behavior. Two stale test assumptions were corrected: a CWD-relative source path now resolves relative to the test module, and the screen test expects the current geographic renderer instead of the retired `NativeGoogleMap` node. The hard-coded historical owner build number assertion now accepts a positive current build number; the owner-field build tool is prepared for Build 34.

## Validation

- Focused Watch/issuer/build/navigation tests: **31/31 PASS**. The native Swift test compiles and validates the licensed signed-envelope fixtures plus the synthetic 18-hole Watch decoder.
- Touch Target + source-pin tests before commit: **9/10 PASS**. The source-pin test is expected to pass once the intentional reviewed `watchos/WorkoutTimeline.swift` change is committed; the manifest itself was not changed to waive or hide the pin check.
- Full mobile JS suite before commit: **917/919 PASS**. The two failures were the expected uncommitted Watch source pin and a stale actual-screen test referencing a removed `NativeGoogleMap`; the latter test was updated to assert the current verified geographic renderer and opt-in target state. Full suite must be rerun after commit.
- `npx tsc --noEmit`: PASS.
- `npx expo lint .`: PASS.
- `git diff --check`: PASS.
- Owner Development environment preflight (`node tools/owner-field-test-build-env.mjs --check`): PASS; Development project ref confirmed and values withheld.
- `xcodebuild -list -workspace ios/mobileapp.xcworkspace`: PASS; workspace contains `mobileapp` and `SoulwalkWatch` schemes.
- No iPhone/Watch archive, physical installation, or physical synthetic transfer was performed.

## Build/install procedure prepared (not executed)

After a clean reviewed commit and owner approval for building/installing, from the Session 3 `mobile-app` directory:

```sh
export NODE_BINARY=/usr/local/bin/node
SOULGOLF_NATIVE_INTEGRATION_COMMIT=<exact-40-character-reviewed-commit> \
  node tools/owner-field-test-build-env.mjs -- \
  xcodebuild -workspace ios/mobileapp.xcworkspace \
    -scheme mobileapp -configuration Release \
    -destination 'generic/platform=iOS' \
    -archivePath /private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build34.xcarchive \
    archive
```

The wrapper reads the existing local Development-only env and approved public signer pin without printing values, requires the exact reviewed commit, injects owner-field-only Release settings and build number 34, and postflights the embedded Development Supabase URL/publishable key and Watch receiver commit. Archive verification must also check iPhone/Watch signatures, bundle IDs and entitlements before any installation. Installation must be an in-place paired-device update using the existing Xcode/CoreDevice workflow; preserve Build 33 app data, authenticated session, pairing and Stony Ford cache. The owner then opens the authenticated iPhone app → SoulGolf → Development tools → **Watch V2 · synthetic test** → **Send 18-hole synthetic scorecard** while the Watch app is foregrounded. Accept only a visibly labeled “Fictional Test Course” 18-hole preview; confirm no Stony Ford/STRACKA content or live GPS is shown.

## Approvals and blockers

Owner approval exists for Development pairing and prior in-place updates, but this instruction explicitly does not authorize a new install, licensed transfer, deployment or issuer activation. No archive was created and no device was changed. Session 5's issuer remains disabled; trusted monotonic licensed-data authorization is not part of this synthetic test. A physical synthetic display result remains unverified until a future approved Build 34 installation and owner-operated test.

**Next authorized action:** owner-operated build/install of the exact Development candidate using the procedure above, after review of the implementation commit and archive postflight. Do not enable licensed transfer or access STRACKA data.
