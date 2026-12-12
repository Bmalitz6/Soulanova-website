# Session 3 — Final SoulGolf device recovery, Build 18 follow-up

**Recorded:** 2026-11-21 22:08 UTC
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
**Branch:** `codex/session3-outline-interruption-review-2026-11-18`
**App source commit:** `57a1914b7880bc3242570d4709ff6b35ad709443`
**Documentation HEAD before this update:** `0506adc6fffc0da203c605149ba4555e40813901`

This append-only follow-up supersedes the Build 17 candidate details in `SESSION-3-20261121-final-soulgolf-device-recovery.md`. Build 17 is not the diagnostic candidate to install.

## Diagnostic correction and validation

Refined `SoulGolfDeviceCacheAccess.swift` so a failed challenge/authorization transport is not falsely reported as Development-pin rejection. A pin is marked rejected only after a signed decision is received and signature verification fails. Device/course binding and encrypted-cache failures remain separate stages. The owner panel reports session, device profile, challenge/authorization statuses, Secure Enclave signing, signed-decision receipt, pin verification, course binding, cache open, course-field counts, and first failing stage. It remains gated to the signed owner-field iOS Release build and owner UUID. The native diagnostic returns only sanitized labels, HTTP status values, and aggregate field counts.

- Focused owner/export/source-pin/build/navigation tests: **18/18 passed**.
- Full mobile JS suite: **870/870 passed**.
- Native encrypted-cache and cryptographic harness: **passed in owner Development and commercial Release modes**.
- `npx tsc --noEmit`: **passed**.
- `npx expo lint .`: **passed**, no errors.
- `git diff --check`: **passed**.

Code commits: `cd46750`, `ec90685`, `7c14519`, `57a1914`.

## Build 18 artifact

Signed Release archive: `/private/tmp/Soulanova-OwnerField-Diagnostics-Build18.xcarchive`.

Verification passed for app/companion signatures; `com.soulanova.wellness` Build 18 identity; Dev project binding; approved Development signer pin environment; owner UUID binding; native diagnostic bridge; visible diagnostic panel in `main.jsbundle`; source commit `57a1914b7880bc3242570d4709ff6b35ad709443`; matching signing team and app entitlements versus Build 16. The archive includes a signed companion bundle, but this task did not install a new Watch build. `Info.plist` SHA-256: `999fa3ffe892098d1f3c3cb441e3991d64823102295af28e9ca2d6eb25f1cf51`.

Build 18 has **not** been installed on the iPhone. Thus there is still no real authenticated V2 stage report or physical confirmation of Stony Ford tee, par, or distance fields. Next iPhone action: install this archive in place over Build 16, sign in to the owner Development account, remain online, and tap **SoulGolf → Development Tools → Check Stony Ford authorization** once. Share only the sanitized stage/status/count output; do not share tokens, proof, receipt, or course payload.

## Apple Watch retry

A direct in-place install of the previously verified signed Build 16 Watch companion was attempted against the confirmed Ultra 3 UDID `00008310-0001029E3A60E01E`. CoreDevice could not mount/read developer disk image metadata (12040/12044); the subsequent read-only app inventory timed out establishing its device tunnel. The install did not complete. Watch build/SoulGolf visibility remain unverified after the attempt; last confirmed installed version was Build 14. No Watch data was modified.

Owner action: on the paired iPhone open **Watch → My Watch → Available Apps → Soulanova → Install** (or the Soulanova app page's available install/update control). Keep both devices unlocked, nearby, and on Wi-Fi; wait for completion, then launch the Watch app and confirm SoulGolf is listed. If it is not offered, reconnect through Xcode Devices and Simulators and retry after Watch developer support is available. Do not erase/unpair.

Stony Ford V2 Watch authorization remains unavailable; do not fall back to V1. No provider request, cache change, data clear, backend deployment, or Production action occurred.

## Canonical update status

Canonical handoff path: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/SOULANOVA_MASTER_HANDOFF.md`. Current canonical hash at preflight was `c4eb2bbf7d12a08f61f8f6f59bf22256bb361ddde89c1f0ba3d03a77b655ff2f`, which does not match the latest Session 3 reconciliation receipt/ledger hash `671c6bfc216799a90ea12f273a04e8f2da0c0069420a6caaa13ae77e28e77b75`. The shared lock was acquired for the read-only comparison; because baseline hash and mtime differ, this update remains pending rather than overwriting later/concurrent canonical records. Reconcile both pending notes under the shared lock.
