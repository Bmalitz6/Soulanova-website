# Session 3 — Build 36 Development iPhone + Watch archive

**Status:** Archive created and cryptographically verified. **Not installed**, per owner direction. Build 35 remains the installed device baseline; no device command was run.

## Source and scope

- Worktree: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`, branch `codex/session3-outline-interruption-review-2026-11-18`.
- Build source HEAD: `1d5bc019f42fe3647581d79492a773705df170fa`.
- Approved changes included: synthetic scorecard callback-retention correction `7641344f00479d25d57f303e1154be7276df4373`; Stony Ford foreground cache restoration `fa7d19c5eedd59f2d377f651c19e4f54fab30b82`; Build 36 metadata commit `1d5bc019f42fe3647581d79492a773705df170fa`.
- Build 36 metadata changes only set owner-field build number 36 and its corresponding test expectation. An archive was made from a clean `git archive` snapshot at HEAD; unrelated uncommitted Daily Inspiration/notification work was excluded.
- Normalized archive-tree manifest SHA-256: `2463d983316b38e487fdf1a48dc94adbd8676e2f1c10d4fe43144a0c4f64e801`.
- Clean source tar SHA-256: `ccdbc92465b4f56d6f1fde5ee1acaf6a07e394e21a31029aea241fbd691cf26e`.

## Build and verification

- Archive: `/private/tmp/Soulanova-OwnerField-WatchScorecard-Build36-1d5bc01.xcarchive` (588 MB).
- Xcode log: `/private/tmp/Soulanova-OwnerField-WatchScorecard-Build36-xcodebuild.log`.
- iPhone: `com.soulanova.wellness`, version `1.0.0`, build `36`.
- Embedded Watch: `com.soulanova.wellness.watchkitapp`, version `1.0.0`, build `36`; Watch source provenance metadata matches Build 36 source commit.
- Both targets are signed with Apple Development identity `Robert Malitz (67VN533435)`, Team `3TYC2X852W`; `codesign --verify --deep --strict` passed for each.
- iPhone and Watch entitlements match their respective Build 35 archives. Embedded Watch app is present.
- Development preflight and archive postflight passed for project `rhkaerduobytsmezllpe`; exact Supabase URL and publishable-key values were checked in the bundle and withheld from output. No service-role credential marker is present in the JS bundle.
- `SoulGolfDerivedWatchEnabled=NO`; `SoulGolfLicensedScorecardWatchV2Enabled=NO` on the iPhone and absent/default-off on Watch. No licensed course data transfer is enabled.
- Tests/checks: full mobile JS suite **923/923 PASS**; focused Watch scorecard, licensed-path separation, cache integration/course and build configuration tests **85/85 PASS**; TypeScript PASS; Expo lint PASS; Swift parse PASS; Development preflight PASS; native iPhone + Watch archive **ARCHIVE SUCCEEDED**.
- Checksums:
  - iPhone JS bundle: `ee5879b1381c2037ef5f1506c6fdf75f0511ecac38bb7f9244e4c8cb922493be`
  - iPhone executable: `97d4e493cf97e35a4fba33f4d72d278c14c78fb38e1e98d57bb84b0c89293835`
  - Watch executable: `43495c90d22a2fe81fc15386dd6405dc6d8e4126b2b7b05142462661258e3df7`
  - iPhone Info.plist: `639dbebe5043384cc44a81785f92aa75670acf6e66ec21eb63c67d6045696d6b`
  - Watch Info.plist: `4895ed6dbdf051b64df6bbb53f31b116c9a688b213039f152e225763a41f543b`
- Non-blocking Xcode warnings: React Native maps and Expo Dev Launcher script phases have no declared outputs and run each build; bundled JS reports runtime globals; Xcode notes the signed Watch binary is not stripped. Archive and signatures succeeded.

## Pairing continuity caveat

The existing pairing-binding digest incorporates `SoulGolfNativeReceiverIntegrationCommit`. Build 35's Watch metadata contains `535996f2df0021c75658c6e0d6e0bc7844e67028`; Build 36 contains `1d5bc019f42fe3647581d79492a773705df170fa`. Therefore the digest computed by the current binding algorithm changes across these builds. The iPhone/Watch signing identity, bundle identifiers, entitlements, device keys and app containers were not changed by archive creation, but compatibility with the already-created Development server active-pair record is **not verified and must not be claimed**. No pairing reset or enrollment was attempted. Do not install until this binding continuity is reconciled; do not weaken the binding or regenerate identity to force a match.

## Installation boundary and next action

- **Installation: NOT RUN.** Build 35 remains installed on iPhone and Watch; app data, enrollment, pairing and Stony Ford cache were untouched.
- After resolving the pairing-binding continuity caveat and obtaining separate installation approval, install the iPhone app in place:

  ```sh
  xcrun devicectl device install app --device 00008160-00127D3E3690000A /private/tmp/Soulanova-OwnerField-WatchScorecard-Build36-1d5bc01.xcarchive/Products/Applications/mobileapp.app
  ```

- Then update the embedded Watch companion through the paired iPhone's Watch app (My Watch → Soulanova → Install/Update) or Xcode's Devices and Simulators workflow. Confirm Build 36 on each device. Do not uninstall, reset pairing, clear app data or initiate licensed transfer.
- Physical restoration after background/foreground and 18-hole synthetic scorecard retention remain unverified until a separately authorized physical test.

## Handoff reconciliation

This is an append-only pending update for canonical reconciliation under the shared nonblocking `fcntl.flock(LOCK_EX|LOCK_NB)` procedure. Preserve the existing master and receipt history; compare its exact SHA-256 and mtime with the latest ledger row while holding the lock before any append. If either differs, leave this report pending rather than overwriting concurrent records.
