# Session 3 — Build 34 Development archive verification

**Timestamp:** 2026-11-23 (UTC)
**Worktree/branch:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`, `codex/session3-outline-interruption-review-2026-11-18`
**Approved source:** `014786159f30d7be338d5a49489392c6f88a3299`
**Implementation commit:** `014786159f30d7be338d5a49489392c6f88a3299`
**Prior source-provenance/documentation commit:** `07f9ae1beb1d085bc0f5ee1e5267b5b908757772`

## Archive result

- **Archive:** `/private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build34.xcarchive`
- **Result:** archive succeeded; post-archive owner-field checks passed.
- **Source hygiene:** archive built from a clean `git archive` snapshot of exactly the approved implementation commit. Existing uncommitted Daily Inspiration and other unrelated files were excluded; the active Session 3 worktree was not changed by the archive build.
- **Build numbers:** iPhone 34; embedded Apple Watch companion 34; short version `1.0.0`.
- **Bundle IDs:** iPhone `com.soulanova.wellness`; Watch `com.soulanova.wellness.watchkitapp`.
- **Native integration provenance:** both iPhone and Watch archive plist values identify the approved source commit above.
- **JS bundle SHA-256:** `7eceac3d5dc7b413739cdf5a4cd71ab5799a3d5074acdae0ec67c0b7550ba8df`.
- **JS/config validation:** wrapper postflight confirmed that the archived JS bundle contains the required Development Supabase URL and publishable key; values were not printed in the report. Development project ref is `rhkaerduobytsmezllpe`.
- **Synthetic preview:** archived JS bundle contains the fictional 18-hole preview markers. The Watch companion binary contains the fixed fictional receiver markers and protocol.
- **Licensed transfer:** `SoulGolfLicensedScorecardWatchV2Enabled` resolves to `NO` in both archived app plists; the public Expo licensed-Watch flag was absent from the Development env file (default off). No licensed scorecard transfer was enabled.

## Signing and entitlement verification

`codesign --verify --deep --strict` passed on both app bundles. Both were signed by the existing Apple Development identity, Team ID `3TYC2X852W`. The extracted signing certificate chain SHA-256 matched Build 33 for both iPhone and Watch; leaf certificate fingerprint: `0e34dda2eb64061324551093304a41f18377567d951bf420e415df1516e81eba`.

The iPhone and Watch entitlements exactly match their respective Build 33 archive entitlements. Both retain the Development `get-task-allow` and HealthKit entitlement; bundle IDs and signing team match Build 33. No Production signing or provisioning changes occurred.

## Validation and warnings

- Full mobile suite: **919/919 PASS** (including the native Swift synthetic 18-hole receiver harness).
- TypeScript: **PASS**.
- Expo lint: **PASS**.
- Owner Development environment preflight: **PASS**; values withheld.
- Archive postflight for embedded Development Supabase configuration: **PASS**.
- Watch receiver commit postflight: **PASS**.
- iPhone/Watch bundle identity, version, signature and entitlement comparisons: **PASS**.
- Watch target inclusion and fixed synthetic receiver markers: **PASS**.
- Xcode reported non-blocking existing third-party/pod warnings (deprecated API/concurrency and script phases without declared outputs). No warning prevented archive creation or signing.

## Installation and physical acceptance

**Not installed.** iPhone and Watch Build 33 remain untouched. Build 33's previously verified pairing behavior and app data were not changed. No physical Build 34 launch, pairing regression, or synthetic Watch display is claimed. No Production, Supabase, provider, or STRACKA action occurred.

## Owner-operated in-place installation procedure

Use the existing paired-device workflow only after separate installation approval:

1. Connect and unlock the iPhone 18 Pro Max. Identify its actual device UDID using `xcrun devicectl list devices`; do not guess the identifier.
2. Install the iPhone app in place, without uninstalling:

   ```sh
   xcrun devicectl device install app --device <IPHONE-UDID> /private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build34.xcarchive/Products/Applications/mobileapp.app
   ```

3. Confirm iPhone Build 34, existing sign-in, paired Watch status, pairing record, and Stony Ford course data. The iOS app carries the signed Watch companion; confirm Watch Build 34 appears/launches in the paired Watch app. If it does not auto-install, use the iPhone Watch app → My Watch → Available Apps → Soulanova → Install. Do not erase/reinstall either application.
4. With Soulanova open on both devices and SoulGolf foregrounded on Watch, open iPhone SoulGolf → Development tools → **Watch V2 · synthetic test** → **Send 18-hole synthetic scorecard**. Accept only the plainly labeled **Fictional Test Course** scorecard, not licensed data or live GPS.

Licensed Watch delivery stays disabled and requires its separate permission/issuer gates. This archive does not activate that path.
