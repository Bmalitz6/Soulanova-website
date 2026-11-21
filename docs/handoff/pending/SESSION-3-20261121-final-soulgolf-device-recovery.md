# Session 3 — Final SoulGolf device recovery

**Recorded:** 2026-11-21 21:57 UTC
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
**Branch:** `codex/session3-outline-interruption-review-2026-11-18`
**Current documentation HEAD:** `7c14519e5ef7964df82eb460e00ea8ad3e4ed774`
**App source commit embedded in candidate:** `ec9068575523ae61dfa30b39a9713ed07ce7cc74`

## iPhone owner-only diagnostics

Added sanitized V2/cache stage diagnostics to the existing SoulGolf Development Tools path. The native diagnostic call uses the existing V2 authorization and encrypted-cache open path; it does not bypass authorization or use V1. Diagnostic output is restricted to local/session state, request stage labels, HTTP status codes, authorization/cache stage results, field counts, and the first failure stage. It does not expose tokens, signatures, keys, receipts, raw provider data, or decrypted course records. The UI renders aggregate counts only. The diagnostic bridge is gated to the owner-field iOS Release compile condition and verifies the signed bundle's owner UUID against the authenticated member.

Commits:
- `cd46750` — owner-only V2 diagnostics and visible panel.
- `ec90685` — diagnostic candidate build number 17.
- `7c14519` — align owner-field navigation assertion with build 17.

## Validation

- Focused owner/export/source-pin/build-configuration suite: **17/17 passed**.
- Full mobile JavaScript suite: **870/870 passed**.
- Native encrypted-cache/cryptographic harness: **passed in both owner Development and commercial Release modes**.
- TypeScript: `npx tsc --noEmit` **passed**.
- Expo lint: `npx expo lint .` **passed**, no errors (one pre-existing unused-variable warning was removed).
- `git diff --check`: **passed**.
- Signed Release archive: **Build 17**, `/private/tmp/Soulanova-OwnerField-Diagnostics-Build17.xcarchive`.
- Archive verification: app and included Watch bundle signatures pass; app bundle ID matches Build 16; Development project, approved pin environment, owner binding, native diagnostic bridge, visible JS panel, and embedded source commit verified. App signing team and entitlements match the existing Build 16 archive.
- The archive was built from a clean snapshot of committed app and `watchos/` sources. Concurrent uncommitted Daily Inspiration work was excluded.

No iPhone installation or live authenticated diagnostic run occurred. Therefore, the first actual failing V2 stage and real Stony Ford tee/par/distance rendering remain **unverified**. Owner must install Build 17 in place, sign in to the authorized owner account, remain online, open **SoulGolf → Development Tools → Check Stony Ford authorization**, and share only the sanitized stage/status/count output. Do not share screenshots containing account details or course payloads.

## Apple Watch installation attempt

The existing signed Build 16 companion was verified at `/private/tmp/Soulanova-OwnerField-Recovery-2026-11-21-build16-final.xcarchive/Products/Applications/mobileapp.app/Watch/SoulwalkWatch Watch App.app` (bundle `com.soulanova.wellness.watchkitapp`, build 16, valid signature). An in-place `devicectl` install was attempted using the verified physical Ultra 3 UDID `00008310-0001029E3A60E01E`. CoreDevice failed before installation because it could not mount/retrieve the developer disk image metadata (`CoreDeviceError 12040/12044`; mounted-device metadata unavailable). A subsequent read-only app inventory timed out establishing the device tunnel. No Watch data was changed. Installed Watch build and SoulGolf visibility after the attempt are **not verified**; last confirmed installed build was 14.

Owner-side installation: keep the paired iPhone and Ultra 3 unlocked, nearby, and on Wi-Fi. On iPhone open **Watch → My Watch → Available Apps → Soulanova → Install** (if listed under Installed, open its app page and use the available update/install control). Wait for installation to finish, then launch Soulanova on Watch and check for SoulGolf. If Soulanova is absent from Available Apps, use Xcode **Window → Devices and Simulators** with the paired iPhone/Watch connected and retry after Xcode can prepare the Watch developer support image. Do not erase/unpair either device.

Build 16 has `SoulGolfDerivedWatchEnabled=NO` and intentionally excludes Stony Ford V2 Watch delivery. Installing it may expose the owner-field navigation but does not make Stony Ford available on Watch. No V1 fallback, new STRACKA request, cache modification, data clear, backend change, or Production action occurred.

## Canonical handoff reconciliation

Canonical path: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/SOULANOVA_MASTER_HANDOFF.md`. The shared nonblocking lock was acquired, but the canonical's current SHA-256 (`c4eb2bbf7d12a08f61f8f6f59bf22256bb361ddde89c1f0ba3d03a77b655ff2f`) and mtime do not match the latest Session 3 receipt/ledger (`671c6bfc216799a90ea12f273a04e8f2da0c0069420a6caaa13ae77e28e77b75`). To avoid overwriting concurrent records, this is an append-only pending update; reconcile it under the shared lock before applying to the canonical handoff.

## Remaining actions

1. Owner installs the Build 17 iPhone candidate in place and runs the sanitized diagnostic while authenticated and online.
2. Fix only the first demonstrated failed stage; then physically confirm actual Stony Ford fields on iPhone.
3. Owner installs/updates the existing Build 16 Watch companion through the paired-device workflow; verify installed build and SoulGolf visibility physically.
4. Keep Stony Ford V2 Watch delivery blocked until a separately verified V2 Watch authorization/transfer flow exists.
