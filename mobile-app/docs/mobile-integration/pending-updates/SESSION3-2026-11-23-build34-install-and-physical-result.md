# Session 3 — Build 34 installation and physical-test result

**Timestamp:** 2026-11-23
**Worktree/branch:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`, `codex/session3-outline-interruption-review-2026-11-18`
**Source/implementation commit:** `014786159f30d7be338d5a49489392c6f88a3299`
**Archive docs commit:** `21ea158735714ece8b4590a07c9445db533478ab`
**Build:** 34, archive `/private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build34.xcarchive`

## Installation results

- Re-verified the archive's iPhone and embedded Watch signatures before installation; both passed. App bundle IDs and archive build numbers were the approved Build 34 identities. The embedded Watch app and JS synthetic fixture remained present.
- Identified the connected physical iPhone 18 Pro Max and paired Apple Watch Ultra 3 through `xcrun devicectl list devices`. Pre-install app inventory showed Build 33 on both.
- Installed the iPhone app in place with `xcrun devicectl device install app`; CoreDevice returned success. No uninstall, erase, reset, or app-data clearing command was issued.
- The Watch companion did not auto-update with the iPhone app. Installed the signed embedded Watch app in place on the identified paired Ultra 3; CoreDevice returned success.
- Post-install app inventory reports iPhone `com.soulanova.wellness` Build 34 and Watch `com.soulanova.wellness.watchkitapp` Build 34.
- `devicectl` successfully launched the Watch companion.
- iPhone launch attempt was refused by SpringBoard with `Locked` / device not unlocked. No app UI interaction could proceed from the locked device.

## Acceptance status

**Installation: PASS on both devices.**
**Watch process launch: PASS.**
**iPhone app launch: BLOCKED until owner unlocks the iPhone.**
**Existing authenticated account, pairing and Stony Ford access after update: NOT YET PHYSICALLY RECONFIRMED** because the iPhone could not be opened. No claim of data loss; the app was updated in place and no reset/uninstall was performed.
**Synthetic scorecard send/display: NOT RUN.** No synthetic message was sent and no licensed transfer occurred. Licensed flag remains `NO`.

## Exact next owner action

Unlock the iPhone 18 Pro Max with its passcode and open Soulanova. Confirm the existing Development account remains signed in and the existing paired Watch and Stony Ford information are still present. Then open **SoulGolf → Development tools → Watch V2 · synthetic test**, keep SoulGolf foregrounded on the Watch, tap **Send 18-hole synthetic scorecard** once, and report whether the Watch displays **Fictional Test Course**, holes 1–18 and the synthetic / not-live-GPS label. Do not initiate any licensed/provider transfer.

No Production, backend, provider, credit, or licensed-issuer changes occurred. Build 33 was not uninstalled; app updates were in-place.
