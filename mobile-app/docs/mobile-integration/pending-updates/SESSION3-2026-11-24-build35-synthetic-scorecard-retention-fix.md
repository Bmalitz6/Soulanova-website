# Session 3 — Build 35 synthetic Watch scorecard retention fix

**Timestamp:** 2026-11-24 13:24 UTC  
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`  
**Branch:** `codex/session3-outline-interruption-review-2026-11-18`  
**Baseline:** Build 35 installed on owner iPhone 18 Pro Max and Apple Watch Ultra 3. Stony Ford foreground restoration source fix remains separate at `fa7d19c5eedd59f2d377f651c19e4f54fab30b82`.

## Owner-observed failure

The owner sent the Development-only fixed synthetic 18-hole scorecard. “Fictional Test Course” and hole 1 (par 4, 325 yards) appeared briefly, then the Watch returned to the SoulGolf menu before all 18 holes could be viewed. No imagery appeared.

## Root cause

The receiver correctly accepts each fictional hole using the stable paired-Watch identity binding and accumulates the 18 ordered rows in volatile memory. The UI selects the full synthetic scorecard view when all 18 rows are present. However, both `sessionReachabilityDidChange` and `activationDidCompleteWith` compared the stored stable pairing binding against `pendingChallenge()?.sha`, which is a short-lived nonce/challenge hash. Those are different values by design. A normal WatchConnectivity lifecycle callback therefore treated the valid pairing as changed and cleared the scorecard. This explains the transient display followed by the main menu.

The fixed synthetic contract contains only course name, tee name, hole number, par, and scorecard distance for the fictional fixture. It contains no course imagery or map geometry, so no imagery is expected in this test.

## Correction

- Added `GolfScorecardV2PairingBinding.changed`, a small helper that compares the stored recipient binding only with the current stable pairing binding; missing or changed current identity still invalidates the snapshot.
- Updated both WatchConnectivity reachability and activation callbacks to read and compare the stable binding. Challenge nonce freshness remains checked by the receiver and is not substituted for identity.
- Added native and source-level regression coverage for all 18 ordered rows remaining present across normal lifecycle callbacks, invalidation on a changed/missing binding, and explicit dismissal.
- No changes to the phone sender, synthetic fixture, authorization checks, licensed transfer gates, or Stony Ford cache restore fix.

## Validation

- `node --test tests/watchScorecardV2.test.mjs tests/licensedWatchScorecardV2.test.mjs`: **17/17 passed** (includes the Swift native fixture compiled and executed by the licensed V2 test).
- `npx tsc --noEmit`: **PASS**.
- `npx expo lint .`: **PASS**.
- `git diff --check`: **PASS**.
- No build, install, pairing reset, provider request, licensed transfer, deployment, or Production change.

## Status / next action

The fix is source-validated only. Build 35 remains the installed baseline and does not contain this correction. Physical acceptance requires a separately authorized Development build and in-place iPhone/Watch update; then send the fictional scorecard once and verify holes 1–18 remain displayed until the owner leaves the scorecard via the Watch mode control. The independent Stony Ford foreground-resume fix in `fa7d19c5eedd59f2d377f651c19e4f54fab30b82` remains separate and also awaits a future approved build for physical verification.
